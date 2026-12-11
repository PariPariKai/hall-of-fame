// Захват мимики для масок, которые закрывают всё лицо (Томас и будущие). Шаблон: docs/MASKS.md, раздел «Мимика».
//
// Два источника:
//   NVIDIA — трекер NVIDIA Broadcast из VTube Studio, его запускает мост (pain-bridge, /api/face/events),
//            53 выражения + 126 точек ~40 раз в секунду. Точнее в рте, взгляде, бровях.
//   MediaPipe — коэффициенты лица (blend), которые masks.page.js и так считает. Запасной вариант.
//
// connectNvidia(...) — подключение к мосту, один раз на страницу.
// createFaceRig(...) — на каждую маску: update(...) раз в кадр отдаёт сглаженное состояние лица 0..1,
// которое остаётся только нарисовать. Поля состояния (A — левая сторона кадра, B — правая):
//   jaw          раскрытие рта (0 закрыт, 1 широко)
//   smile        улыбка, smileA / smileB — каждый уголок
//   round        «о», pucker — «у» (трубочкой), frown — уголки вниз, stretch — рот растянут,
//   press        губы поджаты, side — рот сдвинут вбок (-1 влево по кадру, 1 вправо)
//   lookX, lookY взгляд (-1..1; X вправо по кадру, Y вниз)
//   blink        моргание (0 открыт, 1 закрыт); blinkA / blinkB — каждый глаз, если blink: 'track'
//   browUpA/B    бровь вверх, browDnA/B — нахмурена (внутренний конец вниз), browInA/B — «домиком»
//   open         сырое раскрытие рта в единицах MediaPipe (зазор губ / ширина лица: 0.05 говорит, 0.13 широко)

export const NV_NAMES = ('browDownLeft browDownRight browInnerUpLeft browInnerUpRight browOuterUpLeft browOuterUpRight cheekPuffLeft cheekPuffRight ' +
  'cheekSquintLeft cheekSquintRight eyeBlinkLeft eyeBlinkRight eyeLookDownLeft eyeLookDownRight eyeLookInLeft eyeLookInRight ' +
  'eyeLookOutLeft eyeLookOutRight eyeLookUpLeft eyeLookUpRight eyeSquintLeft eyeSquintRight eyeWideLeft eyeWideRight ' +
  'jawForward jawLeft jawOpen jawRight mouthClose mouthDimpleLeft mouthDimpleRight mouthFrownLeft mouthFrownRight mouthFunnel ' +
  'mouthLeft mouthLowerDownLeft mouthLowerDownRight mouthPressLeft mouthPressRight mouthPucker mouthRight mouthRollLower ' +
  'mouthRollUpper mouthShrugLower mouthShrugUpper mouthSmileLeft mouthSmileRight mouthStretchLeft mouthStretchRight ' +
  'mouthUpperUpLeft mouthUpperUpRight noseSneerLeft noseSneerRight').split(' ');

const C = (v, a, b) => Math.min(b, Math.max(a, v));
const STATUS = { off: 'выключен', wait: 'жду мост', nobridge: 'нет моста', starting: 'запускается', samecam: 'та же камера',
  busy: 'занят VTube Studio', camerabusy: 'камера занята', nocamera: 'нет камеры', notfound: 'не найден', noface: 'не видит лицо', stopped: 'закрылся' };

// Подключение к мосту. enabled: false — не подключаться (всё от MediaPipe).
// Возвращает объект nv: exp (выражения по имени), gap (зазор губ), chew (жевание 0..1), live(), mouth(), text(), calibrate()
export function connectNvidia({ bridge, cam = '', enabled = true }) {
  const nv = { status: enabled ? 'wait' : 'off', detail: '', exp: {}, t: 0, fps: 0, cnf: 0, gap: 0, chew: 0 };
  nv.live = () => performance.now() - nv.t < 400;
  if (enabled && typeof EventSource !== 'undefined') {
    const es = new EventSource(bridge + '/api/face/events?cam=' + encodeURIComponent(cam));
    es.addEventListener('status', e => { try { Object.assign(nv, JSON.parse(e.data)); } catch (err) {} });
    es.addEventListener('face', e => {
      let d; try { d = JSON.parse(e.data); } catch (err) { return; }
      NV_NAMES.forEach((n, i) => { nv.exp[n] = d.exp[i] || 0; });
      nv.t = performance.now(); nv.fps = d.fps; nv.cnf = d.cnf; nv.status = 'on';
      // зазор между губами по 126 точкам (кадр в пикселях: [W, H, x0, y0, ...]): середина нижней внутренней губы
      // (115–117) минус верхней (111–113), делённое на ширину лица (крайние точки овала 0 и 32).
      // Чувствительнее выражений: на разговоре выражения рта почти нули, а зазор 0.02–0.05 (покой 0.01, широко 0.2)
      const p = d.pts;
      if (p && p.length >= 254) {
        const X = i => p[2 + i * 2], Y = i => p[3 + i * 2];
        const fw = Math.hypot(X(32) - X(0), Y(32) - Y(0));
        if (fw > 1) nv.gap = Math.max(0, (Y(115) + Y(116) + Y(117) - Y(111) - Y(112) - Y(113)) / 3 / fw);
      }
      // жевание: челюсть ходит вбок (jawLeft/Right 0.25–0.55), а вниз не опускается. Трекер при этом
      // «раздвигает» губы, хотя рот закрыт. Держим ~0,2 с после последнего движения вбок
      nv.chew = Math.max(Math.max(nv.exp.jawLeft, nv.exp.jawRight), nv.chew * 0.9);
    });
    es.onerror = () => { if (es.readyState !== EventSource.OPEN) { nv.status = 'nobridge'; nv.detail = 'Мост не отвечает'; } };
  }
  // раскрытие рта в единицах MediaPipe: по точкам губ, а если их нет — по челюсти и нижней губе; жевание гасит
  nv.mouth = () => {
    const e = nv.exp;
    const byExp = 0.2 * Math.max(e.jawOpen, (e.mouthLowerDownLeft + e.mouthLowerDownRight) / 2 * 0.8 + (e.mouthUpperUpLeft + e.mouthUpperUpRight) / 2 * 0.3);
    const chew = C((nv.chew - 0.12) / 0.2, 0, 1) * (1 - C(e.jawOpen / 0.2, 0, 1));
    return Math.max(nv.gap * 1.2, byExp) * (1 - chew);
  };
  nv.text = () => nv.live() ? `мимика NVIDIA ${nv.fps} к/с · зазор губ ${nv.gap.toFixed(3)}${nv.chew > 0.12 ? ' · жуёт' : ''}`
    : `мимика MediaPipe (NVIDIA: ${STATUS[nv.status] || nv.status})`;
  // «Нейтральное лицо»: трекер запоминает текущее лицо как спокойное (смотришь в монитор, рот закрыт); мост сохраняет
  nv.calibrate = async () => {
    const r = await fetch(bridge + '/api/face/calibrate', { method: 'POST', headers: { 'X-Pain-Bridge': '1' } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'не вышло');
  };
  return nv;
}

// Мимика одной маски.
//   nv      — от connectNvidia
//   mirror  — кадр зеркальный (?mirror)
//   flipX   — -1, если у NVIDIA взгляд вышел наоборот (?nvflip=1); flipSide — то же для сторон рта (?nvside=1)
//   blink   — 'auto' (маска моргает сама раз в blinkEvery секунд) или 'track' (повторяет за стримером)
export function createFaceRig({ nv, mirror = false, flipX = 1, flipSide = 1, blink = 'auto', blinkEvery = [7, 12] }) {
  const s = { jaw: 0, smile: 0, smileA: 0, smileB: 0, round: 0, pucker: 0, frown: 0, stretch: 0, press: 0, side: 0,
    lookX: 0, lookY: 0, blink: 0, blinkA: 0, blinkB: 0, browUpA: 0, browUpB: 0, browDnA: 0, browDnB: 0, browInA: 0, browInB: 0, open: 0 };
  let blinkAt = 0, drawn = '';
  const go = (k, v, rate, sd) => { s[k] += (v - s[k]) * (1 - Math.exp(-sd * rate)); };

  // blend — коэффициенты MediaPipe (или null); open — раскрытие рта по MediaPipe (зазор губ / ширина лица);
  // t — время в секундах, dt — шаг кадра; browsUp — поднять обе брови (Томас на гудок);
  // mouth — подставить раскрытие рта вручную (для проверки), иначе null
  function update({ blend = null, open = 0, t, dt, browsUp = 0, mouth = null }) {
    const sd = Math.min(Math.max(dt, 1 / 120), 1 / 20);
    const nvOn = nv.live(), bs = n => (nvOn ? nv.exp[n] : blend?.[n]) || 0;
    // стороны кадра: правая сторона стримера в незеркальном кадре слева
    const sideR = (mirror ? -1 : 1) * (nvOn ? flipSide : 1) > 0;
    const [nA, nB] = sideR ? ['Right', 'Left'] : ['Left', 'Right'];

    // рот: NVIDIA открывает уже на разговоре (0.015 → закрыт, 0.11 → полностью), MediaPipe грубее
    s.open = mouth ?? (nvOn ? nv.mouth() : open);
    go('jaw', mouth == null && nvOn ? C((s.open - 0.015) / 0.095, 0, 1) : C((s.open - 0.03) / 0.17, 0, 1), 35, sd);

    // форма рта
    const smT = v => nvOn ? C((v - 0.15) / 0.45, 0, 1) : C((v - 0.25) / 0.5, 0, 1);
    const avg2 = n => (bs(n + 'Left') + bs(n + 'Right')) / 2;
    go('smile', smT(avg2('mouthSmile')), 25, sd);
    go('smileA', smT(bs('mouthSmile' + nA)), 25, sd); go('smileB', smT(bs('mouthSmile' + nB)), 25, sd);
    go('round', C((bs('mouthFunnel') - 0.1) / 0.4, 0, 1), 25, sd);
    go('pucker', C((bs('mouthPucker') - 0.15) / 0.45, 0, 1), 25, sd);
    go('frown', C((avg2('mouthFrown') - 0.1) / 0.4, 0, 1), 25, sd);
    go('stretch', C((avg2('mouthStretch') - 0.1) / 0.4, 0, 1), 25, sd);
    go('press', C((avg2('mouthPress') + (bs('mouthRollLower') + bs('mouthRollUpper')) / 2 - 0.2) / 0.5, 0, 1), 25, sd);
    go('side', C((bs('mouthRight') - bs('mouthLeft')) * 2, -1, 1) * (sideR ? 1 : -1), 25, sd);

    // взгляд
    const lx = ((bs('eyeLookOutLeft') - bs('eyeLookInLeft')) + (bs('eyeLookInRight') - bs('eyeLookOutRight'))) / 2 * (mirror ? 1 : -1) * (nvOn ? flipX : 1);
    const ly = ((bs('eyeLookDownLeft') + bs('eyeLookDownRight')) - (bs('eyeLookUpLeft') + bs('eyeLookUpRight'))) / 2;
    go('lookX', C(lx * 1.6, -1, 1), 25, sd); go('lookY', C(ly * 1.6, -1, 1), 25, sd);

    // моргание: закрывается быстро, открывается чуть мягче
    const shut = (k, v) => go(k, v, v > s[k] ? 60 : 30, sd);
    if (blink === 'auto') {
      // сама раз в 7–12 с, моргание около 0,15 с (по трекеру в очках и с камерой над монитором выходило и ложно, и мимо)
      if (t > blinkAt + 0.15 || !blinkAt) blinkAt = (blinkAt ? t : t + 2) + blinkEvery[0] + Math.random() * (blinkEvery[1] - blinkEvery[0]);
      const b = t >= blinkAt && t < blinkAt + 0.15 ? 1 : 0;
      shut('blink', b); s.blinkA = s.blinkB = s.blink;
    } else {
      const bt = n => C((bs('eyeBlink' + n) - 0.35) / 0.4, 0, 1);
      shut('blinkA', bt(nA)); shut('blinkB', bt(nB)); s.blink = Math.max(s.blinkA, s.blinkB);
    }

    // брови: у NVIDIA значения слабые (подъём 0.1–0.35), отсюда большое усиление; у MediaPipe browInnerUp общий
    for (const [k, nm] of [['A', nA], ['B', nB]]) {
      const inn = nvOn ? bs('browInnerUp' + nm) : bs('browInnerUp'), out = bs('browOuterUp' + nm), dn = bs('browDown' + nm);
      go('browUp' + k, Math.max(browsUp, C(((inn + out) / 2 - 0.03) / 0.22, 0, 1)), 14, sd);
      go('browDn' + k, C((dn - 0.05) / 0.3, 0, 1), 14, sd);
      go('browIn' + k, C((inn - out - 0.05) / 0.2, 0, 1) * (1 - browsUp), 14, sd);
    }
    return s;
  }
  // changed() — true, если лицо заметно изменилось с прошлого раза (перерисовать текстуру)
  function changed() {
    const key = Object.keys(s).filter(k => k !== 'open').map(k => Math.round(s[k] * 40)).join();
    if (key === drawn) return false;
    drawn = key; return true;
  }
  return { state: s, update, changed };
}

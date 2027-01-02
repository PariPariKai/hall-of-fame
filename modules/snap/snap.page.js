// Код страницы snap.html (раздел snap): вебка с линзой Snap Camera Kit. Подключается из snap.html как модуль.
const SDK = 'https://esm.sh/@snap/camera-kit@1.23.1?bundle'; // ?bundle: без него зависимости с esm.sh не сходятся
const qs = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const say = t => { $('msg').textContent = t; $('msg').hidden = !t; };
const DEBUG = qs.has('debug');
// журнал для ?debug: свои шаги плюс всё, что SDK пишет в консоль
const logBox = $('log');
function log(kind, ...a) {
  if (!DEBUG) return;
  logBox.hidden = false;
  const line = document.createElement('div');
  line.className = kind;
  line.textContent = new Date().toISOString().slice(11, 23) + ' ' + a.map(v => v instanceof Error ? v.message
    : typeof v === 'object' ? (() => { try { return JSON.stringify(v); } catch { return String(v); } })() : String(v)).join(' ');
  logBox.append(line);
  while (logBox.childElementCount > 200) logBox.firstChild.remove();
  logBox.scrollTop = logBox.scrollHeight;
}
if (DEBUG) {
  for (const [m, k] of [['log', ''], ['info', ''], ['warn', 'w'], ['error', 'e']]) {
    const orig = console[m].bind(console);
    console[m] = (...a) => { orig(...a); log(k, ...a); };
  }
  addEventListener('error', e => log('e', 'window error:', e.message, e.filename + ':' + e.lineno));
  addEventListener('unhandledrejection', e => log('e', 'promise:', e.reason?.message || e.reason));
  log('', navigator.userAgent);
}

// настройки живут только в этом браузере (в OBS — в его собственном хранилище)
const KEY = 'snap.cfg';
const cfg = Object.assign({ token: '', group: '', lens: '' }, JSON.parse(localStorage.getItem(KEY) || '{}'));
if (qs.get('lens')) cfg.lens = qs.get('lens');
const save = () => localStorage.setItem(KEY, JSON.stringify(cfg));

let kit = null, session = null, lenses = [], current = '';

function showPanel(note = '') {
  const p = $('panel');
  p.hidden = false;
  p.innerHTML = `
    <b>Snap-линзы: настройка</b>
    <label>API-токен (Staging Web из Snap, в ссылку и репозиторий не попадает)
      <input id="f-token" type="password" autocomplete="off" value="${esc(cfg.token)}"></label>
    <label>Lens Group ID
      <input id="f-group" autocomplete="off" value="${esc(cfg.group)}"></label>
    <div class="row"><button id="f-go">Сохранить и запустить</button>
      ${session ? '<button id="f-hide">Скрыть панель</button>' : ''}</div>
    ${lenses.length ? `<div class="note">Линзы группы:</div><div class="row">
      <button data-lens="none" class="${current ? '' : 'on'}">Без линзы</button>
      ${lenses.map(l => `<button data-lens="${esc(l.id)}" class="${l.id === current ? 'on' : ''}">${esc(l.name || l.id)}</button>`).join('')}
    </div>` : ''}
    ${note ? `<div class="note">${esc(note)}</div>` : ''}`;
  $('f-go').onclick = () => {
    cfg.token = $('f-token').value.trim(); cfg.group = $('f-group').value.trim(); save();
    location.search = qs.has('debug') ? '?debug' : qs.has('setup') ? '?setup' : '';
  };
  if ($('f-hide')) $('f-hide').onclick = () => { p.hidden = true; };
  // выбранная в панели линза запоминается и включается сама при следующем запуске
  p.querySelectorAll('[data-lens]').forEach(b => b.onclick = () => set(b.dataset.lens).then(() => {
    cfg.lens = current; save(); showPanel();
  }));
}

// ---------- камера (с поворотом, если камера висит боком, как в masks.html) ----------
async function openCamera() {
  // как в masks.html: 1920×1080 @ 60; ?fps=30 и ?res=720, если тяжело
  const fps = +qs.get('fps') || 60, hd = qs.get('res') === '720';
  const base = { width: { ideal: hd ? 1280 : 1920 }, height: { ideal: hd ? 720 : 1080 }, frameRate: { ideal: fps } };
  let stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: base });
  const want = (qs.get('cam') || '').toLowerCase();
  if (want) {
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    const hit = cams.find(d => d.label.toLowerCase().includes(want));
    if (hit) {
      stream.getTracks().forEach(t => t.stop());
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...base, deviceId: { exact: hit.deviceId } } });
    }
  }
  const rot = +(qs.get('rotate') ?? localStorage.getItem('masks.rotate') ?? 0) % 360;
  const tr = stream.getVideoTracks()[0];
  log('', 'камера:', tr.label, tr.getSettings().width + '×' + tr.getSettings().height, '@', Math.round(tr.getSettings().frameRate || 0), 'поворот:', rot);
  if (!rot) return stream;
  // повёрнутый кадр рисуем на холст и отдаём Camera Kit как поток
  const v = document.createElement('video');
  Object.assign(v, { muted: true, playsInline: true, srcObject: stream });
  await v.play();
  const c = document.createElement('canvas'), x = c.getContext('2d', { alpha: false });
  const w = v.videoWidth, h = v.videoHeight;
  [c.width, c.height] = rot % 180 ? [h, w] : [w, h];
  const draw = () => {
    x.setTransform(1, 0, 0, 1, c.width / 2, c.height / 2); x.rotate(rot * Math.PI / 180);
    x.drawImage(v, -w / 2, -h / 2);
    v.requestVideoFrameCallback(draw);
  };
  v.requestVideoFrameCallback(draw);
  return c.captureStream(fps);
}

async function set(id) {
  if (!session) return;
  if (!id || id === 'none') { await session.removeLens(); current = ''; return; }
  const lens = lenses.find(l => l.id === id) || await kit.lensRepository.loadLens(id, cfg.group);
  log('', 'включаю линзу:', lens.name, lens.id);
  const ok = await session.applyLens(lens);
  log('', 'линза включена:', ok, 'холст', session.output.live.width + '×' + session.output.live.height);
  current = id;
}
window.snap = { set, get lenses() { return lenses.map(l => ({ id: l.id, name: l.name })); } };

async function main() {
  if (!cfg.token || !cfg.group) {
    say('');
    showPanel('Нужен API-токен и ID группы линз. Как их получить: docs/SNAP.md');
    return;
  }
  const { bootstrapCameraKit, createMediaStreamSource, Transform2D } = await import(SDK);
  say('Подключаюсь к Snap…');
  kit = await bootstrapCameraKit(DEBUG ? { apiToken: cfg.token, logger: 'console' } : { apiToken: cfg.token });
  // сначала линзы: неверный токен или группа видны сразу, даже без камеры
  const got = await kit.lensRepository.loadLensGroups([cfg.group]);
  lenses = got.lenses;
  log('', 'линзы группы:', lenses.map(l => l.name + ' [' + l.id + ']').join(', ') || 'нет');
  if (!lenses.length) {
    const err = (got.errors || []).map(e => String(e.message || e)).join(' ');
    throw new Error(/\[16\]|\[7\]/.test(err) ? 'Snap не принял токен. Нужен Staging Web API Token.'
      : err ? 'Группа линз не загрузилась: ' + err : 'В этой группе пока нет линз.');
  }
  session = await kit.createSession();
  session.events.addEventListener('error', e => { console.error('ошибка сессии:', e.detail?.error?.name, e.detail?.error?.message, e.detail?.lens?.name); say('Линза упала и выключена: ' + (e.detail?.error?.message || '')); });
  $('out').append(session.output.live);

  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Камера недоступна в этом браузере. В OBS нужен параметр --enable-media-stream.');
  say('Включаю камеру…');
  const stream = await openCamera();
  const source = createMediaStreamSource(stream, { cameraType: 'user', ...(qs.has('mirror') ? { transform: Transform2D.MirrorX } : {}) });
  await session.setSource(source);
  await session.play();
  // размер кадра менять можно только после play()
  const st = stream.getVideoTracks()[0].getSettings();
  if (st.width && st.height) await source.setRenderSize(st.width, st.height);
  log('', 'источник:', JSON.stringify(st), 'холст', session.output.live.width + '×' + session.output.live.height);
  say('');
  // без выбранной линзы — просто камера: первая линза группы может быть не для лица (в демо-группе это белый экран для набора текста)
  if (lenses.some(l => l.id === cfg.lens)) await set(cfg.lens);
  if (qs.has('setup') || DEBUG) showPanel(`Линз в группе: ${lenses.length}`);
}

main().catch(e => {
  console.error(e);
  say('');
  showPanel('Проверь токен и ID группы. Ошибка: ' + (e?.message || e));
});

// Вебка с масками (masks.html). Прототип: трекинг MediaPipe Face Landmarker + рендер three.js.
// План и этапы: docs/MASKS.md
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js';
import { FaceLandmarker, ImageSegmenter, FilesetResolver } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/vision_bundle.mjs';
import { connectNvidia, createFaceRig } from './face-rig.js?v=1';

const MP_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
// отделение человека от фона (без гринскрина): маска «где человек», грузится, только когда фон меняют
const MP_SEG = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
// Каноническая сетка лица MediaPipe: треугольники и UV-раскладка (по ней рисуется грим)
const FACE_OBJ = 'https://cdn.jsdelivr.net/gh/google-ai-edge/mediapipe@v0.10.26/mediapipe/modules/face_geometry/data/canonical_face_model.obj';

const qs = new URLSearchParams(location.search);
const DEBUG = qs.has('debug');
const HOVER = qs.get('debug') === 'hover';   // панель только при наведении мыши (для OBS)
const MIRROR = qs.has('mirror') && qs.get('mirror') !== '0';

// ---------- точки лица (индексы MediaPipe Face Mesh) ----------
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const LIPS_OUT = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const LIPS_IN = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];
const EYE_A = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const EYE_B = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466];
const IRIS_A = 468, IRIS_B = 473;          // центры зрачков (есть только в 478-точечной модели)
const P_FOREHEAD = 10, P_CHIN = 152, P_NOSE = 1, P_EAR_A = 234, P_EAR_B = 454, P_MOUTH_A = 61, P_MOUTH_B = 291;
const N_MESH = 468;
// лоб и брови: перед ними держится околыш шапки (userData.hat.front)
const BROW_PTS = [10, 151, 9, 108, 337, 107, 336, 66, 296];

// ---------- каталог масок (потом переедет в data/masks.json) ----------
const MASKS = {
  none:  { title: 'Без маски' },
  clown: { title: 'Клоун', paint: 'clown', nose: true },
  eyes:  { title: 'Глазастик', warp: 0.55 },
  // деформации всего лица: mode 1 — шар (центр увеличен), mode 2 — сжатие по высоте (k > 0) или вытягивание (k < 0),
  // mode 3 — черты лица (глаза, нос, рот) уменьшены в 1 + k раз, контур лица на месте;
  // rx, ry — размер области в половинах ширины и высоты лица
  ball:    { title: 'Надутый',    face: { mode: 1, k: 0.58, rx: 1.5, ry: 1.35 } },
  squish:  { title: 'Сплющенный', face: { mode: 2, k: 0.65, rx: 1.7,  ry: 1.9 } },
  stretch: { title: 'Вытянутый',  face: { mode: 2, k: -0.5, rx: 1.6, ry: 2.0 } },
  mouth:   { title: 'Большой рот', mouthWarp: 0.62 },
  tiny:    { title: 'Крошка',     face: { mode: 3, k: 0.58, rx: 1.0, ry: 0.86 } },
  // 3D на голове: props — набор предметов (строится в buildProps)
  santa:   { title: 'Санта', props: 'santa' },
  dog:     { title: 'Пёсик', props: 'dog' },
  cat:     { title: 'Котик', props: 'cat' },
  // faceOcc: лицо закрывает предмет (волосы афро не лезут на лоб и щёки)
  afro:    { title: 'Афро', props: 'afro', faceOcc: true },
  // mouth: 'cover' — рот всегда закрыт гримом (не просвечивает, даже если открыть); noseSize — размер носа
  sadclown: { title: 'Грустный клоун', paint: 'sad', nose: true, noseSize: 1.75, props: 'sadclown' },
  sailor:  { title: 'Клоун-матрос', paint: 'sailor', props: 'sailor' },
  // глаза навыкате и лицо вширь (at: 'mouth' — центр деформации у рта)
  wow:     { title: 'Удивлёныш', warp: 0.6, face: { mode: 2, k: 0.42, rx: 1.6, ry: 1.25, at: 'mouth' } },
  // голова в летучем пиксельном кубе с щупальцами; открыл рот широко — плюётся огненным шаром.
  // bg — свой фон маски (поверх выбранного в панели): cave — огненная пещера
  ghost:   { title: 'Плакса-куб', props: 'ghost', bg: 'cave' },
  // пародия на Томаса-паровозика: голова в паровозе, нарисованное серое лицо повторяет мимику; говоришь — пыхтит, широко открыл рот — гудок
  train:   { title: 'Томас', props: 'train' },
  // голова внутри снежного кома: глаза-угольки, брови-веточки, рот из угольков и морковка повторяют мимику,
  // сверху ведро, внизу шарф, вокруг падает снег; широко открыл рот — ведро подпрыгивает
  snowman: { title: 'Снеговик', props: 'snowman' },
  // снежный грим на живом лице (губы и глаза свои), надкушенная морковка из носа, ведро на голове с болтающейся ручкой
  badsnowman: { title: 'Плохой снеговик', paint: 'badsnowman', props: 'badsnowman' },
  // ещё умеет (сейчас ни у одной маски): face mode 4 — лицо раздуто, брыли; milk — белёсые глаза; faceOcc: 'surface' — лицо-преграда
  // прямо под гримом; noseColor/noseShape — цвет и форма носа; mouth: 'cover' + mouthColor — рот закрашен (свои зубы не видны)
};

// ---------- сообщения и отладка ----------
const $msg = document.getElementById('msg');
function say(text) { $msg.textContent = text; $msg.hidden = !text; }

// ---------- сглаживание дрожания: фильтр One Euro на все координаты ----------
// Скорость берётся двумя способами: своя у каждой точки (как в обычном One Euro) и общая скорость всего лица
// (сдвиг центра точек между кадрами). Общая почти без шума, поэтому реагирует сразу: при резком движении головы
// фильтр открывается за пару кадров и маска не отстаёт, а на месте дрожание гасится как раньше.
class OneEuro {
  constructor(n, minCutoff = 1.6, beta = 0.015, dCutoff = 1.0, betaG = 0.04, dCutoffG = 6) {
    Object.assign(this, { n, minCutoff, beta, dCutoff, betaG, dCutoffG });
    this.x = new Float32Array(n); this.dx = new Float32Array(n); this.prev = new Float32Array(n);
    this.g = 0; this.ready = false;
  }
  static alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(src, dt) {
    if (!this.ready || dt <= 0 || dt > 0.5) {
      this.x.set(src); this.prev.set(src); this.dx.fill(0); this.g = 0; this.ready = true; return this.x;
    }
    // общая скорость: сдвиг центра лица (x, y), пикс/с
    let mx = 0, my = 0;
    for (let i = 0; i < this.n; i += 3) { mx += src[i] - this.prev[i]; my += src[i + 1] - this.prev[i + 1]; }
    const k = 3 / this.n, gs = Math.hypot(mx * k, my * k) / dt;
    this.g += OneEuro.alpha(this.dCutoffG, dt) * (gs - this.g);
    this.prev.set(src);
    const gCut = this.betaG * this.g;
    const ad = OneEuro.alpha(this.dCutoff, dt);
    for (let i = 0; i < this.n; i++) {
      const d = (src[i] - this.x[i]) / dt;
      const ed = this.dx[i] + ad * (d - this.dx[i]);
      this.dx[i] = ed;
      const a = OneEuro.alpha(this.minCutoff + Math.max(this.beta * Math.abs(ed), gCut), dt);
      this.x[i] += a * (src[i] - this.x[i]);
    }
    return this.x;
  }
}

// ---------- сетка лица: треугольники и UV из канонической модели ----------
async function loadFaceMesh() {
  const text = await (await fetch(FACE_OBJ)).text();
  const vts = [], index = [], uv = new Float32Array(N_MESH * 2);
  const lines = text.split('\n');
  for (const l of lines) if (l.startsWith('vt ')) { const [, u, v] = l.trim().split(/\s+/); vts.push([+u, +v]); }
  for (const l of lines) {
    if (!l.startsWith('f ')) continue;
    for (const tok of l.trim().split(/\s+/).slice(1)) {
      const [vi, ti] = tok.split('/').map(n => +n - 1);
      index.push(vi);
      uv[vi * 2] = vts[ti][0]; uv[vi * 2 + 1] = vts[ti][1];
    }
  }
  if (index.length < 2000) throw new Error('сетка лица не загрузилась');
  return { index, uv };
}

// ---------- грим «Клоун»: рисуется в UV-раскладке лица ----------
function paintClown(uv, S = 1024) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const P = i => [uv[i * 2] * S, (1 - uv[i * 2 + 1]) * S];
  const avg = pts => pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const norm = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
  const scaled = (idx, sx, sy = sx) => {
    const pts = idx.map(P), ctr = avg(pts);
    return pts.map(p => [ctr[0] + (p[0] - ctr[0]) * sx, ctr[1] + (p[1] - ctr[1]) * sy]);
  };
  const path = pts => { g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); };
  const soft = (blur, fn) => { g.save(); g.filter = blur ? `blur(${blur}px)` : 'none'; fn(); g.restore(); };

  const up = norm([P(P_FOREHEAD)[0] - P(P_CHIN)[0], P(P_FOREHEAD)[1] - P(P_CHIN)[1]]);
  const side = [-up[1], up[0]];
  const faceC = avg(OVAL.map(P));

  // белая основа
  soft(16, () => { g.fillStyle = 'rgba(242, 238, 230, 0.94)'; path(scaled(OVAL, 0.95)); g.fill(); });

  for (const [eye, mouthCorner] of [[EYE_A, P_MOUTH_A], [EYE_B, P_MOUTH_B]]) {
    const pts = eye.map(P), ec = avg(pts), w = dist(pts[0], pts[8]);
    // румянец
    const m = P(mouthCorner);
    let ch = [ec[0] + (m[0] - ec[0]) * 0.55, ec[1] + (m[1] - ec[1]) * 0.55];
    const out = norm([ch[0] - faceC[0], ch[1] - faceC[1]]);
    ch = [ch[0] + out[0] * w * 0.2, ch[1] + out[1] * w * 0.2];
    const rg = g.createRadialGradient(ch[0], ch[1], 0, ch[0], ch[1], w * 0.62);
    rg.addColorStop(0, 'rgba(225, 40, 60, 0.6)'); rg.addColorStop(1, 'rgba(225, 40, 60, 0)');
    g.fillStyle = rg; g.beginPath(); g.arc(ch[0], ch[1], w * 0.62, 0, Math.PI * 2); g.fill();
    // синий ромб через глаз
    const at = (u, s) => [ec[0] + up[0] * u * w + side[0] * s * w, ec[1] + up[1] * u * w + side[1] * s * w];
    soft(2, () => {
      g.fillStyle = 'rgba(40, 100, 220, 0.95)';
      path([at(1.25, 0), at(0, 0.34), at(-1.05, 0), at(0, -0.34)]); g.fill();
    });
    // чёрная подводка
    soft(1.5, () => { g.strokeStyle = 'rgba(15, 15, 20, 0.9)'; g.lineWidth = 7; path(scaled(eye, 1.22, 1.45)); g.stroke(); });
  }

  // большой красный рот
  soft(3, () => { g.fillStyle = 'rgba(205, 18, 42, 0.97)'; path(scaled(LIPS_OUT, 1.32, 1.55)); g.fill(); });
  soft(1.5, () => { g.strokeStyle = 'rgba(120, 5, 20, 0.6)'; g.lineWidth = 4; path(scaled(LIPS_OUT, 1.32, 1.55)); g.stroke(); });

  // вырезаем глаза и рот, чтобы были видны настоящие
  g.globalCompositeOperation = 'destination-out';
  soft(2, () => {
    g.fillStyle = '#000';
    for (const eye of [EYE_A, EYE_B]) { path(scaled(eye, 1.06, 1.15)); g.fill(); }
    path(scaled(LIPS_IN, 1.0, 1.1)); g.fill();
  });
  g.globalCompositeOperation = 'source-over';
  return c;
}

// Общие помощники грима: точки сетки на холсте, контуры, мягкие края, вырез глаз и рта
function painter(uv, S = 1024) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const P = i => [uv[i * 2] * S, (1 - uv[i * 2 + 1]) * S];
  const avg = pts => pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const norm = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
  const scaled = (idx, sx, sy = sx) => {
    const pts = idx.map(P), ctr = avg(pts);
    return pts.map(p => [ctr[0] + (p[0] - ctr[0]) * sx, ctr[1] + (p[1] - ctr[1]) * sy]);
  };
  const path = pts => { g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); };
  const soft = (blur, fn) => { g.save(); g.filter = blur ? `blur(${blur}px)` : 'none'; fn(); g.restore(); };
  const up = norm([P(P_FOREHEAD)[0] - P(P_CHIN)[0], P(P_FOREHEAD)[1] - P(P_CHIN)[1]]);
  const side = [-up[1], up[0]];
  // точка у глаза: u — вверх, s — вбок, в ширинах глаза
  const eyes = [EYE_A, EYE_B].map(eye => {
    const pts = eye.map(P), ec = avg(pts), w = dist(pts[0], pts[8]);
    return { eye, ec, w, at: (u, sd) => [ec[0] + up[0] * u * w + side[0] * sd * w, ec[1] + up[1] * u * w + side[1] * sd * w] };
  });
  const base = (color, k = 0.95) => soft(16, () => { g.fillStyle = color; path(scaled(OVAL, k)); g.fill(); });
  const cut = (mouth = true) => {
    g.globalCompositeOperation = 'destination-out';
    soft(2, () => {
      g.fillStyle = '#000';
      for (const eye of [EYE_A, EYE_B]) { path(scaled(eye, 1.06, 1.15)); g.fill(); }
      if (mouth) { path(scaled(LIPS_IN, 1.0, 1.1)); g.fill(); }
    });
    g.globalCompositeOperation = 'source-over';
  };
  return { c, g, P, avg, dist, norm, scaled, path, soft, up, side, eyes, base, cut };
}

// грим «Грустный клоун»: белое лицо и губы, чёрные капли вокруг глаз (верхнюю губу прячут усы, открытый рот виден под ними)
function paintSadClown(uv) {
  const h = painter(uv), { g, soft } = h;
  h.base('rgba(245, 242, 237, 0.96)');
  for (const { at } of h.eyes) {
    soft(3, () => {
      g.fillStyle = 'rgba(16, 14, 18, 0.97)';
      const top = at(2.0, 0), r = at(0.1, 0.82), bot = at(-1.05, 0), l = at(0.1, -0.82);
      g.beginPath(); g.moveTo(...top);
      g.quadraticCurveTo(...at(1.75, 0.85), ...r); g.quadraticCurveTo(...at(-0.8, 0.62), ...bot);
      g.quadraticCurveTo(...at(-0.8, -0.62), ...l); g.quadraticCurveTo(...at(1.75, -0.85), ...top);
      g.fill();
    });
  }
  soft(3, () => { g.fillStyle = 'rgba(248, 246, 242, 0.98)'; h.path(h.scaled(LIPS_OUT, 1.15, 1.3)); g.fill(); });
  h.cut();
  return h.c;
}

// грим «Клоун-матрос»: белый верх, голубая борода, белые губы, высокие серые брови и точки под глазами
function paintSailor(uv) {
  const h = painter(uv), { g, P, soft, up } = h;
  h.base('rgba(246, 244, 240, 0.96)');
  // голубое ниже линии «скула — под носом — скула»
  const l = P(P_EAR_A), r = P(P_EAR_B), mid = P(2);
  const down = (p, k) => [p[0] - up[0] * k, p[1] - up[1] * k];
  const L0 = down(l, 40), R0 = down(r, 40), M0 = down(mid, 6);
  soft(7, () => {
    g.save(); h.path(h.scaled(OVAL, 0.95)); g.clip();
    g.fillStyle = 'rgba(70, 150, 205, 0.93)';
    g.beginPath(); g.moveTo(...L0);
    g.quadraticCurveTo(M0[0] * 2 - (L0[0] + R0[0]) / 2, M0[1] * 2 - (L0[1] + R0[1]) / 2, ...R0);
    g.lineTo(...down(R0, 1024)); g.lineTo(...down(L0, 1024)); g.closePath(); g.fill();
    g.restore();
  });
  soft(2.5, () => { g.fillStyle = 'rgba(250, 248, 245, 0.98)'; h.path(h.scaled(LIPS_OUT, 1.12, 1.25)); g.fill(); });
  for (const { at, w } of h.eyes) {
    soft(1.5, () => {
      g.strokeStyle = 'rgba(70, 78, 92, 0.92)'; g.lineWidth = w * 0.13; g.lineCap = 'round';
      g.beginPath(); g.moveTo(...at(1.25, -0.45)); g.quadraticCurveTo(...at(1.75, 0), ...at(1.25, 0.45)); g.stroke();
      g.fillStyle = 'rgba(70, 78, 92, 0.9)';
      const d = at(-0.95, 0); g.beginPath(); g.arc(d[0], d[1], w * 0.09, 0, Math.PI * 2); g.fill();
    });
  }
  h.cut();
  return h.c;
}

// грим «Плохой снеговик»: снег с голубыми тенями и искрами, румянец от мороза, угольно-чёрные губы; глаза свои
function paintBadSnowman(uv) {
  const h = painter(uv), { g, P, avg, norm, soft } = h;
  h.base('rgba(247, 250, 253, 0.96)');
  // голубая тень по краю лица и искры снега (только внутри овала)
  g.save(); h.path(h.scaled(OVAL, 0.95)); g.clip();
  soft(22, () => { g.strokeStyle = 'rgba(150, 185, 225, 0.55)'; g.lineWidth = 60; h.path(h.scaled(OVAL, 0.95)); g.stroke(); });
  const rnd = pixRng(41);
  for (let i = 0; i < 900; i++) {
    const x = rnd() * 1024, y = rnd() * 1024, r = 0.8 + rnd() * 2.2;
    g.fillStyle = rnd() < 0.5 ? 'rgba(175, 205, 240, 0.55)' : 'rgba(255, 255, 255, 0.9)';
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.restore();
  // румянец от мороза
  const faceC = avg(OVAL.map(P));
  for (const [{ ec, w }, mc] of [[h.eyes[0], P_MOUTH_A], [h.eyes[1], P_MOUTH_B]]) {
    const m = P(mc);
    let ch = [ec[0] + (m[0] - ec[0]) * 0.55, ec[1] + (m[1] - ec[1]) * 0.55];
    const out = norm([ch[0] - faceC[0], ch[1] - faceC[1]]);
    ch = [ch[0] + out[0] * w * 0.25, ch[1] + out[1] * w * 0.25];
    const rg = g.createRadialGradient(ch[0], ch[1], 0, ch[0], ch[1], w * 0.7);
    rg.addColorStop(0, 'rgba(240, 110, 140, 0.45)'); rg.addColorStop(1, 'rgba(240, 110, 140, 0)');
    g.fillStyle = rg; g.beginPath(); g.arc(ch[0], ch[1], w * 0.7, 0, Math.PI * 2); g.fill();
  }
  // голубоватые веки — глаза как будто в инее
  for (const { eye } of h.eyes) soft(10, () => { g.fillStyle = 'rgba(140, 175, 220, 0.45)'; h.path(h.scaled(eye, 1.5, 2.0)); g.fill(); });
  // губы угольно-чёрные, с серыми искорками угля (рот внутри свой: вырезается в h.cut)
  soft(2, () => { g.fillStyle = 'rgba(20, 18, 22, 0.96)'; h.path(h.scaled(LIPS_OUT, 1.06, 1.12)); g.fill(); });
  g.save(); h.path(h.scaled(LIPS_OUT, 1.06, 1.12)); g.clip();
  const crnd = pixRng(53);
  for (let i = 0; i < 260; i++) {
    const x = crnd() * 1024, y = crnd() * 1024;
    g.fillStyle = crnd() < 0.5 ? 'rgba(120, 120, 130, 0.55)' : 'rgba(60, 58, 64, 0.8)';
    g.fillRect(x, y, 2 + crnd() * 3, 2 + crnd() * 3);
  }
  g.restore();
  h.cut();
  return h.c;
}

// ---------- 3D-предметы на голову ----------
// Единица длины — ширина лица (от уха до уха), X — к уху, Y — вверх, Z — на камеру.
// Пушистость: вершины сдвигаются по нормали шумом от координаты (одинаковые точки на шве сдвигаются одинаково).
function fluffy(geo, amp) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = 0.6 * Math.sin(x * 31 + 1.3) * Math.sin(y * 29 + 0.7) * Math.sin(z * 37 + 2.1)
            + 0.4 * Math.sin(x * 83) * Math.sin(y * 79 + 1) * Math.sin(z * 89 + 3);
    p.setXYZ(i, x + n.getX(i) * f * amp, y + n.getY(i) * f * amp, z + n.getZ(i) * f * amp);
  }
  geo.computeVertexNormals();
  return geo;
}
const furMat = color => new THREE.MeshStandardMaterial({ color, roughness: 1 });

function buildSanta() {
  const g = new THREE.Group();
  // колпак: конус, кончик заваливается вбок, вниз и назад
  const cone = new THREE.CylinderGeometry(0.06, 0.5, 1.2, 48, 28, true).translate(0, 0.6, 0);
  const p = cone.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = y / 1.2;
    p.setXYZ(i, p.getX(i) + 0.6 * t * t, y - 0.38 * t * t * t, p.getZ(i) * 1.15 - 0.15 * t);
  }
  cone.computeVertexNormals();
  g.add(new THREE.Mesh(cone, new THREE.MeshPhysicalMaterial({
    color: 0xa30f1d, roughness: 0.85, sheen: 1, sheenColor: new THREE.Color(0xff7585), sheenRoughness: 0.45, side: THREE.DoubleSide,
  })));
  // белая опушка и помпон
  const brim = fluffy(new THREE.TorusGeometry(0.5, 0.085, 28, 96).rotateX(Math.PI / 2).scale(1, 1, 1.15), 0.022);
  g.add(new THREE.Mesh(brim, furMat(0xf3f0ea)));
  const pom = new THREE.Mesh(fluffy(new THREE.SphereGeometry(0.14, 32, 24), 0.03), furMat(0xf3f0ea));
  pom.position.set(0.6, 0.82, -0.15);
  g.add(pom);
  return g;
}

// Снеговик: голова внутри снежного кома (как Плакса-куб). Угольные глаза, брови-веточки, рот из угольков и морковка
// стоят на поверхности кома и повторяют мимику; сверху перевёрнутое ведро, внизу полосатый шарф, вокруг падает снег
const SNOW_R = 0.98;
const SN_Z = new THREE.Vector3(0, 0, 1), SN_N = new THREE.Vector3();
function scarfTex() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
  const g = cv.getContext('2d');
  for (let x = 0; x < 256; x += 32) { g.fillStyle = (x / 32) % 2 ? '#f2efe8' : '#c4242c'; g.fillRect(x, 0, 32, 64); }
  // вязка: косые петли
  g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 2;
  for (let x = -64; x < 256; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 16, 64); g.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(4, 1);
  return t;
}
function buildSnowman() {
  const g = new THREE.Group(), R = SNOW_R;
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf7fafd, roughness: 1, emissive: 0x1a2a40, emissiveIntensity: 0.25 });
  g.add(new THREE.Mesh(fluffy(new THREE.SphereGeometry(R, 72, 48), 0.03), snowMat));
  // уголь
  const coal = new THREE.MeshStandardMaterial({ color: 0x1a181c, roughness: 0.85 });
  const lump = (r, seed) => {
    const geo = new THREE.DodecahedronGeometry(r, 0), p = geo.attributes.position, rnd = pixRng(seed);
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.85 + rnd() * 0.3), p.getY(i) * (0.85 + rnd() * 0.3), p.getZ(i) * 0.7);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, coal);
  };
  const eyes = [-1, 1].map((sd, k) => { const m = lump(0.085, 11 + k); g.add(m); return m; });
  const mouth = []; for (let i = 0; i < 9; i++) { const m = lump(0.04 + (i % 3) * 0.004, 30 + i); g.add(m); mouth.push(m); }
  // брови-веточки
  const twig = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9 });
  const brows = [-1, 1].map(() => {
    const b = new THREE.Group();
    b.add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.26, 8).rotateZ(Math.PI / 2), twig));
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.08, 6).translate(0, 0.04, 0), twig);
    sp.position.set(0.05, 0.005, 0); sp.rotation.z = -0.7; b.add(sp);
    g.add(b); return b;
  });
  // морковка
  const prof = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; prof.push(new THREE.Vector2(Math.max(0.005, 0.1 * Math.pow(1 - t, 0.85)) * (1 + 0.06 * Math.sin(t * 44)), t * 0.7)); }
  const cg = new THREE.LatheGeometry(prof, 28).rotateX(Math.PI / 2), cp = cg.attributes.position;
  for (let i = 0; i < cp.count; i++) { const t = cp.getZ(i) / 0.7; cp.setY(i, cp.getY(i) - 0.06 * t * t); }
  cg.computeVertexNormals();
  const carrot = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: 0xf2751c, roughness: 0.55 }));
  g.add(carrot);
  // ведро на макушке: перевёрнутое, со снегом на дне и ручкой на передней стенке
  const tin = new THREE.MeshStandardMaterial({ color: 0xaeb7bf, metalness: 0.35, roughness: 0.4, side: THREE.DoubleSide });
  const tinDark = new THREE.MeshStandardMaterial({ color: 0x7d868e, metalness: 0.35, roughness: 0.5 });
  const bucket = new THREE.Group();
  const B0 = 0.5, B1 = 0.36, BH = 0.56;
  bucket.add(new THREE.Mesh(new THREE.CylinderGeometry(B1, B0, BH, 56, 1, true).translate(0, BH / 2, 0), tin));
  bucket.add(new THREE.Mesh(new THREE.CircleGeometry(B1, 48).rotateX(-Math.PI / 2).translate(0, BH, 0), tin));
  for (const [y, tube] of [[0.01, 0.022], [BH * 0.33, 0.012], [BH * 0.66, 0.012], [BH, 0.018]]) {
    bucket.add(new THREE.Mesh(new THREE.TorusGeometry(B0 + (B1 - B0) * (y / BH), tube, 10, 64).rotateX(Math.PI / 2).translate(0, y, 0), tinDark));
  }
  for (const sd of [-1, 1]) bucket.add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), tinDark).translateX(sd * (B0 - 0.02)).translateY(0.09));
  const handle = new THREE.Group(); handle.position.set(0, 0.09, 0);
  handle.add(new THREE.Mesh(new THREE.TorusGeometry(B0 + 0.02, 0.011, 8, 48, Math.PI).rotateX(Math.PI), tinDark));
  bucket.add(handle);
  const cap = new THREE.Mesh(fluffy(new THREE.SphereGeometry(B1 + 0.03, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), 0.025), snowMat);
  cap.scale.y = 0.38; cap.position.y = BH - 0.01; bucket.add(cap);
  g.add(bucket);
  // шарф под комом: кольцо и свисающий конец
  const knit = new THREE.MeshStandardMaterial({ map: scarfTex(), roughness: 1 });
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(R * 0.66, 0.13, 16, 64).rotateX(Math.PI / 2), knit);
  scarf.scale.set(1, 0.75, 1); scarf.position.y = -R * 0.78; g.add(scarf);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.62, 0.07).translate(0, -0.31, 0), knit);
  tail.position.set(-0.38, -R * 0.82, R * 0.52); g.add(tail);
  // снежинки вокруг (свои, со своей прозрачностью)
  const flakeGeo = new THREE.IcosahedronGeometry(1, 0), flakes = [];
  for (let i = 0; i < 40; i++) {
    const mt = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
    mt.userData.soft = true;
    const m = new THREE.Mesh(flakeGeo, mt); m.renderOrder = 4; g.add(m);
    flakes.push({ m, x: (Math.random() - 0.5) * 3.4, y: Math.random() * 3 - 1.2, z: Math.random() * 1.6 - 0.4, r: 0.012 + Math.random() * 0.022, v: 0.25 + Math.random() * 0.35, ph: Math.random() * 6 });
  }
  g.userData.noOcc = true;
  g.userData.snowman = { eyes, mouth, brows, carrot, bucket, handle, tail, flakes, hAng: 0, hVel: 0, hop: 0, hopV: 0, lvl: 0, tailA: 0, tailV: 0 };
  return g;
}

// Плохой снеговик: перевёрнутое оцинкованное ведро со снегом наверху и болтающейся ручкой, надкушенная морковка из носа
function buildBadSnowman() {
  const g = new THREE.Group();
  const tin = new THREE.MeshStandardMaterial({ color: 0xaeb7bf, metalness: 0.35, roughness: 0.4, side: THREE.DoubleSide });
  const tinDark = new THREE.MeshStandardMaterial({ color: 0x7d868e, metalness: 0.35, roughness: 0.5 });
  const bucket = new THREE.Group();
  const R0 = 0.49, R1 = 0.35, H = 0.56;
  bucket.add(new THREE.Mesh(new THREE.CylinderGeometry(R1, R0, H, 56, 1, true).translate(0, H / 2, 0), tin));
  const lid = new THREE.Mesh(new THREE.CircleGeometry(R1, 48).rotateX(-Math.PI / 2).translate(0, H, 0), tin);
  bucket.add(lid);
  // загнутые края и рёбра жёсткости
  for (const [y, tube] of [[0.01, 0.022], [H * 0.33, 0.012], [H * 0.66, 0.012], [H, 0.018]]) {
    const r = R0 + (R1 - R0) * (y / H);
    bucket.add(new THREE.Mesh(new THREE.TorusGeometry(r, tube, 10, 64).rotateX(Math.PI / 2).translate(0, y, 0), tinDark));
  }
  // ушки ручки и сама ручка (качается на оси между ушками)
  for (const s of [-1, 1]) bucket.add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), tinDark).translateX(s * (R0 - 0.02)).translateY(0.09));
  const handle = new THREE.Group(); handle.position.set(0, 0.09, 0);
  handle.add(new THREE.Mesh(new THREE.TorusGeometry(R0 + 0.02, 0.011, 8, 48, Math.PI).rotateX(Math.PI).rotateY(0), tinDark));
  bucket.add(handle);
  // снег на дне ведра
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf6f9fc, roughness: 1 });
  const cap = new THREE.Mesh(fluffy(new THREE.SphereGeometry(R1 + 0.03, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), 0.025), snowMat);
  cap.scale.y = 0.38; cap.position.y = H - 0.01; bucket.add(cap);
  bucket.userData.hat = { y: 0.02, z: -0.58, rx: -0.1, rz: 0.2, front: 0.5 };
  g.add(bucket);
  // морковка: длинный конус к острому концу, неглубокие неровные бороздки (тёмные полоски) — иначе выходит хобот;
  // кончик откушен наискосок (срез смотрит в камеру); ось — к камере (+Z)
  const LEN = 0.8, CUT = 0.6, SL = 0.75, tanS = Math.tan(SL), prof = [];
  const grooves = [0.07, 0.15, 0.21, 0.3, 0.37, 0.45, 0.52, 0.58];
  const dent = z => grooves.reduce((a, gz) => a + Math.exp(-(((z - gz) / 0.008) ** 2)), 0);
  const rAt = z => Math.max(0.004, 0.1 * Math.pow(1 - z / LEN, 1.15)) * (1 - 0.07 * dent(z)) * (1 + 0.025 * Math.sin(z * 23));
  const zMax = CUT + rAt(CUT) * tanS + 0.01;
  for (let i = 0; i <= 90; i++) { const z = i / 90 * zMax; prof.push(new THREE.Vector2(rAt(z), z)); }
  const cg = new THREE.LatheGeometry(prof, 32).rotateX(Math.PI / 2);
  const bend = z => -0.04 * (z / LEN) ** 2;
  const cp = cg.attributes.position, col = new Float32Array(cp.count * 3), base = new THREE.Color(0xf2751c), dark = new THREE.Color(0xa8460c);
  for (let i = 0; i < cp.count; i++) {
    // всё, что за плоскостью укуса (z = CUT + x·tg), прижимаем к ней
    const x = cp.getX(i), zp = CUT + x * tanS;
    if (cp.getZ(i) > zp) cp.setZ(i, zp);
    // бороздка темнее, но не по всему кругу: только с одной стороны, как на настоящей морковке
    const z = cp.getZ(i), an = Math.atan2(cp.getY(i), x), d = Math.min(1, dent(z) * (0.55 + 0.45 * Math.sin(an * 2 + z * 40)));
    const c = base.clone().lerp(dark, d * 0.8); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    cp.setY(i, cp.getY(i) + bend(z));
  }
  cg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  cg.computeVertexNormals();
  const carrot = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }));
  // место укуса: светлая мякоть с сердцевиной, край со следами зубов (эллипс по косому срезу)
  const rEnd = rAt(CUT), bite = new THREE.Shape();
  for (let k = 0; k <= 60; k++) {
    const an = k / 60 * Math.PI * 2, notch = 1 - 0.28 * Math.pow(Math.max(0, Math.sin(an * 6)), 8);
    const x = Math.cos(an) * rEnd * notch / Math.cos(SL), y = Math.sin(an) * rEnd * notch;
    k ? bite.lineTo(x, y) : bite.moveTo(x, y);
  }
  const flesh = new THREE.Mesh(new THREE.ShapeGeometry(bite), new THREE.MeshStandardMaterial({ color: 0xffae66, roughness: 0.7, side: THREE.DoubleSide }));
  flesh.position.set(0, bend(CUT), CUT + 0.002); flesh.rotation.set(0.05, -SL, 0);
  const core = new THREE.Mesh(new THREE.CircleGeometry(rEnd * 0.45, 24), new THREE.MeshStandardMaterial({ color: 0xffd39a, roughness: 0.7 }));
  core.scale.x = 1 / Math.cos(SL); core.position.z = 0.001; flesh.add(core);
  carrot.add(flesh);
  g.add(carrot);
  g.userData.badsnowman = { bucket, handle, carrot, hAng: 0, hVel: 0, cAng: 0, cVel: 0 };
  return g;
}

// Ухо собаки: шерсть и силуэт рисуются на текстуре (пушистый край), сама сетка — изогнутый лоскут.
function paintDogEar(W = 256, H = 512) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  // силуэт: узко у макушки, шире к низу, круглый кончик
  const ear = new Path2D();
  ear.moveTo(W * 0.3, H * 0.02);
  ear.bezierCurveTo(W * 0.02, H * 0.25, W * 0.02, H * 0.7, W * 0.18, H * 0.88);
  ear.bezierCurveTo(W * 0.32, H * 1.0, W * 0.68, H * 1.0, W * 0.82, H * 0.88);
  ear.bezierCurveTo(W * 0.98, H * 0.7, W * 0.98, H * 0.25, W * 0.7, H * 0.02);
  ear.closePath();
  const base = g.createLinearGradient(0, 0, W, 0);
  base.addColorStop(0, '#5a3820'); base.addColorStop(0.5, '#93633a'); base.addColorStop(1, '#5a3820');
  g.fillStyle = base; g.fill(ear);
  // пряди шерсти вниз по уху; у края вылезают за силуэт — край пушистый
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 5200; n++) {
    const x = rnd() * W, y = rnd() * H;
    if (!g.isPointInPath(ear, x, y)) continue;
    const len = 10 + rnd() * 22, ang = Math.PI / 2 + (x / W - 0.5) * 0.9 + (rnd() - 0.5) * 0.5;
    const l = 30 + rnd() * 30;
    g.strokeStyle = `hsla(${24 + rnd() * 8}, ${45 + rnd() * 15}%, ${l}%, ${0.35 + rnd() * 0.35})`;
    g.lineWidth = 1 + rnd() * 1.8;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(ang) * len * 0.5 + (rnd() - 0.5) * 4, y + Math.sin(ang) * len * 0.5, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    g.stroke();
  }
  // тень у основания (ухо уходит под волосы)
  const sh = g.createLinearGradient(0, 0, 0, H * 0.25);
  sh.addColorStop(0, 'rgba(20,10,5,0.75)'); sh.addColorStop(1, 'rgba(20,10,5,0)');
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = sh; g.fillRect(0, 0, W, H * 0.25);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

function buildDog() {
  const g = new THREE.Group();
  const earTex = paintDogEar();
  // лоскут: x поперёк, y вниз от макушки; края загнуты назад, низ чуть отходит от головы
  const EW = 0.36, EL = 0.66;
  const geo = new THREE.PlaneGeometry(EW, EL, 16, 24).translate(0, -EL / 2, 0);
  const ep = geo.attributes.position;
  for (let i = 0; i < ep.count; i++) {
    const u = ep.getX(i) / (EW / 2), v = -ep.getY(i) / EL;
    ep.setZ(i, -0.04 * u * u + 0.06 * v * v);
  }
  geo.computeVertexNormals();
  const earMat = new THREE.MeshStandardMaterial({ map: earTex, roughness: 1, side: THREE.DoubleSide, alphaTest: 0.08 });
  g.userData.ears = [-1, 1].map(side => {
    const pivot = new THREE.Group();
    pivot.add(new THREE.Mesh(geo, earMat));
    pivot.userData.side = side;
    g.add(pivot);
    return pivot;
  });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28),
    new THREE.MeshPhysicalMaterial({ color: 0x141414, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 }));
  nose.scale.set(0.15, 0.1, 0.1);
  g.userData.nose = nose; g.add(nose);
  return g;
}

// Шерсть, мех, пряди на текстуре: дуги или штрихи случайных оттенков (h, s, l — диапазоны)
function paintFuzz({ W = 256, H = 128, base, h, sl, l, n = 4000, seed = 3, strands = false }) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = ([a, b]) => a + rnd() * (b - a);
  for (let k = 0; k < n; k++) {
    const x = rnd() * W, y = rnd() * H;
    g.strokeStyle = `hsla(${pick(h)}, ${pick(sl)}%, ${pick(l)}%, ${0.5 + rnd() * 0.45})`;
    g.beginPath();
    if (strands) {
      // прямые пряди вдоль X (по длине усов)
      const len = 18 + rnd() * 50, a = (rnd() - 0.5) * 0.25;
      g.lineWidth = 0.8 + rnd() * 1.4;
      g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    } else {
      const r = 2 + rnd() * 5, a0 = rnd() * Math.PI * 2;
      g.lineWidth = 1.2 + rnd() * 1.6;
      g.arc(x, y, r, a0, a0 + Math.PI * (1.1 + rnd() * 1.3));
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Кепка грустного клоуна: мягкая тёмная тулья съехала вперёд и нависает над козырьком,
// широкий красный околыш, короткий чёрный лакированный козырёк вниз, металлическая пуговица сбоку
function buildPeakCap() {
  const g = new THREE.Group();
  const cloth = new THREE.MeshPhysicalMaterial({ color: 0x2c2c31, roughness: 0.92, sheen: 0.7, sheenColor: new THREE.Color(0x6a6a74), sheenRoughness: 0.5, side: THREE.DoubleSide });
  const red = new THREE.MeshStandardMaterial({ color: 0xc8242c, roughness: 0.75, side: THREE.DoubleSide });
  // тулья: мягкая подушка чуть шире околыша, съехала вперёд и вниз над козырьком, бока осели, мелкие вмятины
  const crumple = v => {
    const th = Math.atan2(v.z, v.x), rr = Math.hypot(v.x, v.z), edge = THREE.MathUtils.smoothstep(rr, 0.3, 0.76);
    const front = Math.max(0, Math.sin(th));
    const k = 1 + (0.035 * Math.sin(4 * th + 1.3) + 0.02 * Math.sin(7 * th + 0.4)) * edge;
    v.x *= k; v.z *= k * 1.12;
    v.y += (0.022 * Math.sin(3 * th + 0.7) + 0.014 * Math.sin(5 * th + 2.1)) * edge
      - 0.04 * edge * edge * Math.cos(th) ** 2 - 0.012 * edge * front * front
      - 0.025 * Math.exp(-((v.x - 0.2) ** 2 + (v.z + 0.1) ** 2) * 12) * (v.y > 0.2 ? 1 : 0);   // вмятина сверху
    v.z += 0.08 * edge * front * front + 0.02 * edge;   // спереди нависает над козырьком
    return v;
  };
  const prof = [[0.5, 0.07], [0.6, 0.075], [0.7, 0.1], [0.76, 0.14], [0.73, 0.21], [0.6, 0.27], [0.36, 0.305], [0, 0.315]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const cg = new THREE.LatheGeometry(prof, 96);
  const cp = cg.attributes.position, tv = new THREE.Vector3();
  for (let i = 0; i < cp.count; i++) { crumple(tv.fromBufferAttribute(cp, i)); cp.setXYZ(i, tv.x, tv.y, tv.z); }
  cg.computeVertexNormals();
  const crown = new THREE.Mesh(fluffy(cg, 0.005), cloth);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.18, 64, 1, true).scale(1, 1, 1.15), red);
  band.position.y = -0.02;
  // козырёк: короткий полумесяц от низа околыша, круто вниз
  const y0 = -0.108, SEG = 48, vis = [], idx = [], rim = [];
  for (let i = 0; i <= SEG; i++) {
    const a = -1.25 + 2.5 * i / SEG, nx = Math.sin(a), nz = Math.cos(a);
    const w = 0.17 * Math.pow(Math.max(0, Math.cos(a * 1.2)), 0.7);
    const ix = 0.52 * nx, iz = 0.52 * 1.15 * nz;
    vis.push(ix, y0, iz, ix + nx * w, y0 - w * 0.75, iz + nz * w);
    rim.push(new THREE.Vector3(ix + nx * w, y0 - w * 0.75, iz + nz * w));
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  }
  const vg = new THREE.BufferGeometry();
  vg.setAttribute('position', new THREE.Float32BufferAttribute(vis, 3)); vg.setIndex(idx); vg.computeVertexNormals();
  const lacq = new THREE.MeshPhysicalMaterial({ color: 0x0c0c0e, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide });
  const visor = new THREE.Mesh(vg, lacq);
  const edge = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim), 64, 0.013, 8), lacq);
  const button = new THREE.Mesh(new THREE.SphereGeometry(0.032, 20, 14),
    new THREE.MeshPhysicalMaterial({ color: 0xc9b27a, metalness: 1, roughness: 0.3 }));
  button.position.set(0.52 * Math.sin(1.05), -0.075, 0.52 * 1.15 * Math.cos(1.05) + 0.01);
  g.add(crown, band, visor, edge, button);
  g.userData.hat = { y: 0.03, z: -0.56, rx: 0.04, rz: 0.1, front: 0.6 };
  return g;
}

// Огромные рыжие усы: два отдельных пучка от носа в стороны, у носа толстые и круглые, к кончикам тонкие и чуть вверх;
// пряди на текстуре и торчащие волоски
function buildMustache() {
  const g = new THREE.Group();
  const tex = paintFuzz({ W: 1024, H: 128, base: '#b8601c', h: [24, 36], sl: [70, 90], l: [32, 62], n: 7000, seed: 13, strands: true });
  tex.repeat.set(1, 2);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
  const hairMat = new THREE.LineBasicMaterial({ color: 0xd9822e });
  // толщина по длине пучка: t = 0 у носа, 1 на кончике
  const R = t => 0.006 + 0.13 * Math.pow(1 - t, 1.35) * (0.82 + 0.18 * Math.min(1, t / 0.12));
  const TUB = 110, RAD = 18;
  let seed = 21; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      [0.07, -0.03, 0.03], [0.3, -0.06, -0.02], [0.68, -0.01, -0.15], [1.12, 0.1, -0.3],
    ].map(([x, y, z]) => new THREE.Vector3(x * s, y, z)));
    const geo = new THREE.TubeGeometry(curve, TUB, 1, RAD, false);
    const p = geo.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= TUB; i++) {
      const t = i / TUB, r = R(t);
      curve.getPointAt(t, c);
      for (let j = 0; j <= RAD; j++) {
        const k = i * (RAD + 1) + j;
        v.fromBufferAttribute(p, k).sub(c);
        v.y *= 0.88;
        p.setXYZ(k, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r);
      }
    }
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, mat));
    // круглый торец у носа
    const cap = new THREE.Mesh(new THREE.SphereGeometry(R(0), 24, 16), mat);
    cap.scale.y = 0.88; cap.position.copy(curve.getPointAt(0));
    g.add(cap);
    // волоски, торчащие к кончику
    const hair = [], tg = new THREE.Vector3(), q = new THREE.Vector3();
    for (let n = 0; n < 500; n++) {
      const t = Math.pow(rnd(), 0.8), r = R(t), a = rnd() * Math.PI * 2;
      curve.getPointAt(t, c); curve.getTangentAt(t, tg);
      q.set(0, Math.cos(a), Math.sin(a)).multiplyScalar(r * 0.95);
      const sx = c.x + q.x, sy = c.y + q.y * 0.88, sz = c.z + q.z, len = 0.04 + rnd() * 0.09;
      hair.push(sx, sy, sz, sx + tg.x * len + (rnd() - 0.5) * 0.03, sy + tg.y * len + (rnd() - 0.5) * 0.04, sz + tg.z * len);
    }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hair, 3));
    g.add(new THREE.LineSegments(hg, hairMat));
  }
  return g;
}

function buildSadClown() {
  const g = new THREE.Group();
  const mustache = buildMustache();
  g.add(buildPeakCap(), mustache);
  g.userData.mustache = mustache;
  return g;
}

// Бескозырка клоуна-матроса: плоский белый верх, синяя лента, на верху оранжевый помпон на нитке.
// Помпон катается по верху, когда голова наклоняется (физика в кадре, см. frame)
function buildSailor() {
  const g = new THREE.Group();
  const cap = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf1eee8, roughness: 0.9, side: THREE.DoubleSide });
  const TOP = 0.24;
  // пухлый верх: профиль от ленты наружу и вверх, плоская макушка
  const prof = [[0.52, 0.06], [0.56, 0.1], [0.63, 0.14], [0.68, 0.175], [0.68, 0.205], [0.64, 0.228], [0.55, 0.237], [0.3, TOP], [0, TOP]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const crown = new THREE.Mesh(new THREE.LatheGeometry(prof, 72).scale(1, 1, 1.12), white);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.53, 0.53, 0.13, 64, 1, true).scale(1, 1, 1.15),
    new THREE.MeshStandardMaterial({ color: 0x1f3f9e, roughness: 0.7, side: THREE.DoubleSide }));
  band.position.y = 0.02;
  const PR = 0.23;
  // яркий оранжевый даже в тени: текстура слегка светится сама
  const pomTex = paintFuzz({ base: '#f28c1c', h: [26, 40], sl: [88, 100], l: [50, 72], n: 5000, seed: 17 });
  const pom = new THREE.Mesh(fluffy(new THREE.SphereGeometry(PR, 40, 28), 0.035), new THREE.MeshStandardMaterial({
    map: pomTex, emissiveMap: pomTex, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 1,
  }));
  pom.position.y = TOP + PR * 0.92;
  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 6).rotateZ(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xd06a10, roughness: 1 }));
  string.position.y = TOP + 0.006;
  cap.add(crown, band, pom, string);
  cap.userData.hat = { y: 0.04, z: -0.56, rx: 0.16, rz: -0.07, front: 0.61 };
  // невидимая голова тут не нужна (за головой у бескозырки ничего нет), а наклонённый верх она протыкала
  g.userData.noOcc = true;
  g.add(cap);
  // помпон: положение по верху шапки (x, z), скорость; длина нитки
  g.userData.pom = { mesh: pom, string, top: TOP, r: PR, len: 0.3, x: 0, z: 0, vx: 0, vz: 0 };
  return g;
}

// Кошачье ухо: спереди розовая изнанка с белым пухом, сзади шерсть
function paintCatEar(inner, W = 256, H = 256) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const ear = new Path2D();
  ear.moveTo(W * 0.04, H);
  ear.quadraticCurveTo(W * 0.12, H * 0.35, W * 0.46, H * 0.05);
  ear.quadraticCurveTo(W * 0.5, H * 0.0, W * 0.54, H * 0.05);
  ear.quadraticCurveTo(W * 0.88, H * 0.35, W * 0.96, H);
  ear.closePath();
  g.fillStyle = '#5f4c40'; g.fill(ear);
  let seed = inner ? 11 : 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const strokes = (n, inside, color, lenMin, lenMax) => {
    for (let k = 0; k < n; k++) {
      const x = rnd() * W, y = rnd() * H;
      if (!inside(x, y)) continue;
      const len = lenMin + rnd() * (lenMax - lenMin), ang = -Math.PI / 2 + (x / W - 0.5) * 0.8 + (rnd() - 0.5) * 0.5;
      g.strokeStyle = color(); g.lineWidth = 1 + rnd() * 1.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
    }
  };
  strokes(3200, (x, y) => g.isPointInPath(ear, x, y), () => `hsla(${22 + rnd() * 10}, ${18 + rnd() * 14}%, ${22 + rnd() * 26}%, ${0.4 + rnd() * 0.4})`, 6, 16);
  if (inner) {
    const inn = new Path2D();
    inn.moveTo(W * 0.2, H);
    inn.quadraticCurveTo(W * 0.27, H * 0.45, W * 0.5, H * 0.2);
    inn.quadraticCurveTo(W * 0.73, H * 0.45, W * 0.8, H);
    inn.closePath();
    const pg = g.createRadialGradient(W * 0.5, H * 0.7, 4, W * 0.5, H * 0.7, W * 0.4);
    pg.addColorStop(0, '#f0b4b8'); pg.addColorStop(1, '#c98088');
    g.fillStyle = pg; g.fill(inn);
    strokes(900, (x, y) => g.isPointInPath(inn, x, y) && y > H * 0.55, () => `hsla(30, 25%, ${85 + rnd() * 12}%, ${0.4 + rnd() * 0.4})`, 10, 26);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

function buildCat() {
  const g = new THREE.Group();
  const geo = new THREE.PlaneGeometry(0.34, 0.38, 12, 12).translate(0, 0.19, 0);
  const ep = geo.attributes.position;
  for (let i = 0; i < ep.count; i++) { const u = ep.getX(i) / 0.17; ep.setZ(i, 0.05 * u * u); }
  geo.computeVertexNormals();
  const front = new THREE.MeshStandardMaterial({ map: paintCatEar(true), roughness: 1, side: THREE.FrontSide, alphaTest: 0.08 });
  const back = new THREE.MeshStandardMaterial({ map: paintCatEar(false), roughness: 1, side: THREE.BackSide, alphaTest: 0.08 });
  g.userData.ears = [-1, 1].map(side => {
    const e = new THREE.Group();
    e.add(new THREE.Mesh(geo, front), new THREE.Mesh(geo, back));
    e.userData.side = side; g.add(e);
    return e;
  });
  // усы: по три с каждой стороны, тонкие изогнутые трубки
  const wm = new THREE.MeshStandardMaterial({ color: 0x1d1b1a, roughness: 0.6 });
  g.userData.whiskers = [-1, 1].map(side => {
    const w = new THREE.Group();
    for (const k of [-1, 0, 1]) {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 0.2, k * 0.03 + 0.012, 0.03), new THREE.Vector3(side * 0.44, k * 0.095 - 0.035, -0.02));
      w.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.0055, 6, false), wm));
    }
    w.userData.side = side; g.add(w);
    return w;
  });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20),
    new THREE.MeshPhysicalMaterial({ color: 0xd9788a, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 }));
  nose.scale.set(0.065, 0.045, 0.04);
  g.userData.nose = nose; g.add(nose);
  return g;
}

// Афро: большой пушистый шар из кудрей за головой и над ней
function buildAfro() {
  // облако из сотен кудрявых комков по поверхности эллипсоида: силуэт неровный, как у настоящих кудрей
  const g = new THREE.Group();
  const puff = fluffy(new THREE.SphereGeometry(1, 16, 12), 0.12);
  const N = 900;
  const im = new THREE.InstancedMesh(puff, new THREE.MeshStandardMaterial({ map: paintFuzz({ base: '#2b1a10', h: [20, 30], sl: [30, 50], l: [8, 34], n: 16000 }), roughness: 1 }), N);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < N; i++) {
    // равномерно по сфере (спираль Фибоначчи)
    const y = 1 - (i + 0.5) / N * 2, r = Math.sqrt(1 - y * y), th = i * 2.39996;
    v.set(Math.cos(th) * r * 0.9, y * 0.8, Math.sin(th) * r * 0.86).multiplyScalar(0.96 + rnd() * 0.08);
    const k = 0.09 + rnd() * 0.06;
    sc.set(k, k * (0.85 + rnd() * 0.3), k);
    q.setFromEuler(e.set(rnd() * 6.3, rnd() * 6.3, rnd() * 6.3));
    im.setMatrixAt(i, m4.compose(v, q, sc));
    im.setColorAt(i, c.setHSL(0.06 + rnd() * 0.02, 0.3, 0.7 + rnd() * 0.3));
  }
  g.add(im);
  return g;
}

// Плакса-куб: голова внутри большого пиксельного куба (16×16 пикселей на грань), снизу щупальца из кубиков.
// Лицо на передней грани плачет с закрытыми глазами; рот куба повторяет рот стримера (уровни 0..2), на 2 глаза открываются
const PIX = 16, GHOST_S = 1.8;
const pixRng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function pixTex(cv) {
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function paintGhostSkin(g, seed, n = PIX) {
  const rnd = pixRng(seed), tones = ['#eceae6', '#e2dfda', '#f5f3f0', '#d5d1cb', '#e8e5e0', '#ddd9d3'];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = tones[Math.floor(rnd() * tones.length)]; g.fillRect(x, y, 1, 1); }
}
// n — пикселей на грань (у кубиков щупалец 4, как у куба на ту же ширину)
function ghostSkinTex(seed, n = PIX) {
  const cv = document.createElement('canvas'); cv.width = cv.height = n;
  paintGhostSkin(cv.getContext('2d'), seed, n);
  return pixTex(cv);
}
// передняя грань: пиксельная кожа и дорожки слёз; глаза и рот — живые, вырезаны из камеры (ghostPatch)
function drawGhostFace(g) {
  paintGhostSkin(g, 7);
  g.fillStyle = '#a19d98';
  for (const [x, y, w, h] of [[4, 8, 1, 2], [3, 10, 1, 3], [11, 8, 1, 2], [12, 10, 1, 3]]) g.fillRect(x, y, w, h);
}
// Живые глаза и рот на кубе: кусок кадра камеры вокруг глаза (рта) натянут на плашку на грани куба.
// camUv — откуда в кадре брать (считается каждый кадр по точкам лица), uv — для мягкого овального края,
// к краю картинка уходит в цвет куба
const PATCH_VERT = `
attribute vec2 camUv; varying vec2 vCam; varying vec2 vUv;
void main(){ vCam = camUv; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const PATCH_FRAG = `
uniform sampler2D cam; uniform float alpha; uniform float soft; uniform float gray;
varying vec2 vCam; varying vec2 vUv;
void main(){
  vec3 c = texture2D(cam, vCam).rgb;
  c = mix(c, vec3(dot(c, vec3(0.299, 0.587, 0.114)) * 1.05), gray);
  float r = length((vUv - 0.5) * 2.0);
  c = mix(c * 1.08, vec3(0.89, 0.88, 0.86), smoothstep(soft, 0.95, r));
  gl_FragColor = vec4(c, alpha * (1.0 - smoothstep(0.82, 1.0, r)));
}`;
function ghostPatch(soft, gray = 0) {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('camUv', new THREE.BufferAttribute(new Float32Array(8), 2).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { cam: { value: null }, alpha: { value: 0 }, soft: { value: soft }, gray: { value: gray } },
    vertexShader: PATCH_VERT, fragmentShader: PATCH_FRAG, transparent: true, depthWrite: false,
  }));
  m.material.userData.soft = true;   // прозрачность своя, setOpacity не трогает
  m.renderOrder = 2;
  return m;
}
function buildGhost() {
  const g = new THREE.Group();
  const S = GHOST_S;
  const faceCv = document.createElement('canvas'); faceCv.width = faceCv.height = PIX;
  drawGhostFace(faceCv.getContext('2d'));
  const faceTex = pixTex(faceCv);
  const mat = map => new THREE.MeshStandardMaterial({ map, roughness: 1 });
  // грани BoxGeometry: +x, -x, +y, -y, +z (к камере, лицо), -z
  const cube = new THREE.Mesh(new THREE.BoxGeometry(S, S, S), [3, 4, 5, 6, 0, 8].map(s => s ? mat(ghostSkinTex(s)) : mat(faceTex)));
  g.add(cube);
  // живые глаза (слева и справа на экране) и рот; ширина плашки на кубе, высота по пропорции куска кадра
  const eyes = [-1, 1].map(side => { const p = ghostPatch(0.5); p.position.set(side * 0.24 * S, 0.13 * S, S / 2 + 0.004); p.userData.w = 0.34 * S; cube.add(p); return p; });
  const mouth = ghostPatch(0.55); mouth.position.set(0, -0.21 * S, S / 2 + 0.004); mouth.userData.w = 0.5 * S; cube.add(mouth);
  // щупальца: 3×3 под дном, разной длины, из кубиков
  const segTex = ghostSkinTex(9, 4), segMat = mat(segTex);
  const SEG = 0.22, seg = new THREE.BoxGeometry(0.2, SEG, 0.2).translate(0, -SEG / 2, 0);
  const lens = [3, 5, 3, 4, 6, 4, 2, 4, 3];
  const tentacles = [];
  let k = 0;
  for (const z of [-0.5, 0, 0.5]) for (const x of [-0.5, 0, 0.5]) {
    const root = new THREE.Group(); root.position.set(x * S * 0.75, -S / 2, z * S * 0.75);
    let parent = root; const segs = [];
    for (let i = 0; i < lens[k]; i++) {
      const s = new THREE.Group(); if (i) s.position.y = -SEG * 0.92;
      s.add(new THREE.Mesh(seg, segMat)); parent.add(s); parent = s; segs.push(s);
    }
    g.add(root);
    tentacles.push({ root, segs, ph: k * 1.7 + x * 2 });
    k++;
  }
  g.userData.noOcc = true;
  g.userData.ghost = { cube, S, eyes, mouth, lvl: 0, tentacles, sw: 0, sv: 0, armed: true, lastShot: 0 };
  return g;
}
// Томас-паровозик (пародия): голова внутри синего паровоза, лицо — серый круглый диск дымовой коробки.
// Лицо нарисованное (не из камеры) и живое: глаза моргают вместе со стримером, зрачки смотрят туда же,
// рот открывается, улыбка; говоришь — пыхтит дымом, широко открыл рот — гудок: брови вверх, столб дыма и пар у колёс.
const TRAIN_R = 0.84;
// st: blink 0..1, jaw 0..1, smile 0..1, lookX/lookY −1..1, brow 0..1
function drawTrainFace(g, n, st) {
  const c = n / 2, u = n / 512;
  const rg = g.createRadialGradient(c * 0.85, c * 0.78, n * 0.05, c, c, c);
  rg.addColorStop(0, '#f0eeea'); rg.addColorStop(0.7, '#dcd9d4'); rg.addColorStop(1, '#a9a59f');
  g.fillStyle = rg; g.fillRect(0, 0, n, n);
  g.strokeStyle = '#8a8680'; g.lineWidth = 8 * u; g.beginPath(); g.arc(c, c, c - 10 * u, 0, Math.PI * 2); g.stroke();
  // щёки
  g.fillStyle = 'rgba(150,145,140,0.18)';
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(c + s * 150 * u, 330 * u, 60 * u, 40 * u, 0, 0, Math.PI * 2); g.fill(); }
  // глаза: белки, зрачки, веки сверху по морганию
  const ey = 205 * u, ex = 88 * u, erx = 50 * u, ery = 58 * u;
  for (const s of [-1, 1]) {
    const x = c + s * ex;
    g.save();
    g.beginPath(); g.ellipse(x, ey, erx, ery, 0, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#fbfbf8'; g.fillRect(x - erx, ey - ery, erx * 2, ery * 2);
    g.fillStyle = '#16161a'; g.beginPath(); g.arc(x + st.lookX * erx * 0.4, ey + st.lookY * ery * 0.35, 25 * u, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x + st.lookX * erx * 0.4 - 8 * u, ey + st.lookY * ery * 0.35 - 9 * u, 7 * u, 0, Math.PI * 2); g.fill();
    // веко
    const bk = st.blink;
    const lid = ey - ery + bk * ery * 2.05;
    g.fillStyle = '#cfccc7'; g.fillRect(x - erx - 2, ey - ery - 2, erx * 2 + 4, lid - (ey - ery) + 2);
    g.restore();
    g.strokeStyle = '#4a4744'; g.lineWidth = 6 * u;
    g.beginPath(); g.ellipse(x, ey, erx, ery, 0, 0, Math.PI * 2); g.stroke();
    if (bk > 0.05) { g.beginPath(); g.moveTo(x - erx * 0.98, Math.min(lid, ey + ery)); g.lineTo(x + erx * 0.98, Math.min(lid, ey + ery)); g.stroke(); }
    // бровь: толстая дуга. up — вся вверх, dn — нахмурился (внутренний конец вниз, внешний чуть вверх),
    // inn — «домиком» (внутренний конец вверх); без отдельных значений — по st.brow
    const sd = s < 0 ? 'A' : 'B', up = st['browUp' + sd] ?? st.brow ?? 0, dn = st['browDn' + sd] || 0, inn = st['browIn' + sd] || 0;
    const by = 122 * u - up * 30 * u;
    const yIn = by + (14 + dn * 30 - inn * 22) * u, yOut = by + (8 - dn * 6 + inn * 6) * u, yMid = by - (18 - dn * 10) * u;
    g.strokeStyle = '#55524e'; g.lineWidth = 16 * u; g.lineCap = 'round';
    g.beginPath(); g.moveTo(c + s * 42 * u, yIn); g.quadraticCurveTo(c + s * 92 * u, yMid, c + s * 138 * u, yOut); g.stroke();
  }
  drawTrainMouth(g, c, u, st);
}
// Рот Томаса: мультяшный, форма собирается из выражений рта.
// st.jaw — «а» (открыт вниз), st.round — «о» (круглый), st.pucker — «у» (маленькое колечко), st.smileA/B — уголки вверх
// (A — уголок слева в кадре), st.frown — уголки вниз, st.stretch — растянут в стороны, st.side −1..1 — рот вбок, st.press — поджал губы.
// Без отдельных значений (MediaPipe) — как раньше: только jaw и smile.
function drawTrainMouth(g, c, u, st) {
  const C = (v, a, b) => Math.min(b, Math.max(a, v)), L = (a, b, k) => a + (b - a) * k;
  const jaw = st.jaw || 0, smA = st.smileA ?? st.smile ?? 0, smB = st.smileB ?? st.smile ?? 0, sm = (smA + smB) / 2;
  const frown = st.frown || 0, round = C((st.round || 0) + (st.pucker || 0) * 0.6, 0, 1), pucker = st.pucker || 0;
  const stretch = st.stretch || 0, press = st.press || 0;
  const mx = c + (st.side || 0) * 40 * u, my = 360 * u;
  // спокойный рот — почти прямая линия, открытый без улыбки — овал; улыбка только от улыбки стримера
  // ширина: улыбка и растяжение шире, «о» и «у» уже, открытый рот без улыбки чуть уже
  // не уже 24: при «о» + «у» + широко открытом рте ширина уходила в минус, ellipse падал и вешал страницу (эфир 2026-12-11)
  const mw = Math.max(24, 72 + sm * 45 + stretch * 35 - jaw * 18 * (1 - sm) - round * 35 - pucker * 20) * u;
  // уголки: вверх от улыбки (каждый свой), вниз от грусти
  const liftA = (smA * 30 - frown * 28) * u, liftB = (smB * 30 - frown * 28) * u;
  // прогиб линии губ: улыбка — чашка вниз, грусть — арка вверх, спокойно — чуть-чуть
  const cup = (4 + sm * 48 - frown * 40 - press * 6) * u * (1 - round);
  // раскрытие: челюсть, «о» всегда приоткрывает рот, поджатые губы закрывают
  const open = Math.max(jaw * 95, round * 46 + jaw * 40) * u * (1 - press * 0.8);
  // насколько открытый рот похож на овал: «о» — полностью, без улыбки — наполовину
  const ov = Math.max(round, (1 - sm) * 0.5 * C(open / (30 * u), 0, 1));
  const N = 28, up = [], lo = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N * 2 - 1, k = 1 - t * t, x = mx + t * mw;
    const lift = t < 0 ? liftA * t * t : liftB * t * t;
    // обычный рот: верхняя губа — чашка, нижняя — округлая
    const yU = my + cup * 0.6 * k - lift, yL = yU + open * Math.pow(k, 0.55) + cup * 0.4 * k * C(open / (20 * u), 0, 1);
    // круглый рот («о»): эллипс с центром посередине раскрытия
    const ry = Math.max(open, 10 * u) / 2, cy = my + cup * 0.3 + ry * 0.5 - (liftA + liftB) / 4, s = Math.sqrt(Math.max(0, k));
    up.push([x, L(yU, cy - ry * s, ov)]); lo.push([x, L(yL, cy + ry * s, ov)]);
  }
  const path = (pts, back) => { for (const [x, y] of pts) g.lineTo(x, y); if (back) for (let i = back.length - 1; i >= 0; i--) g.lineTo(back[i][0], back[i][1]); };
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (open > 6 * u) {
    // один контур: им же заливка, обрезка зубов и языка и обводка, иначе обводка расходится с открытым ртом
    const mouthPath = () => { g.beginPath(); g.moveTo(up[0][0], up[0][1]); path(up, lo); g.closePath(); };
    mouthPath(); g.fillStyle = '#3b1c1c'; g.fill();
    g.save(); mouthPath(); g.clip();
    const bot = lo[N / 2][1];
    g.fillStyle = '#c45a5a'; g.beginPath(); g.ellipse(mx, bot, mw * 0.55, open * 0.45 + 8 * u, 0, 0, Math.PI * 2); g.fill();
    // верхние зубы идут по дуге губы; у «о» их почти не видно
    g.strokeStyle = '#f6f4ef'; g.lineWidth = 22 * u * (1 - round * 0.7); g.lineCap = 'butt';
    g.beginPath(); g.moveTo(up[0][0], up[0][1]); path(up); g.stroke();
    g.restore();
    g.strokeStyle = '#4a4744'; g.lineWidth = (6 + pucker * 4) * u; g.lineCap = 'round';
    mouthPath(); g.stroke();
  } else {
    g.strokeStyle = '#4a4744'; g.lineWidth = (8 + press * 3) * u;
    g.beginPath(); g.moveTo(up[0][0], up[0][1] - 6 * u); path(up.map(([x, y]) => [x, y - 6 * u + cup * 0.1 * (1 - ((x - mx) / mw) ** 2)])); g.stroke();
  }
  // ямочки в уголках рта: глубже на улыбке, у «о» прячутся
  g.lineWidth = 5 * u; g.strokeStyle = `rgba(109,106,102,${1 - round * 0.8})`;
  for (const s of [-1, 1]) {
    const a0 = s > 0 ? 0 : Math.PI, p = s < 0 ? up[0] : up[N];
    g.beginPath(); g.arc(p[0] + s * 8 * u, p[1] - 2 * u, (12 + (s < 0 ? smA : smB) * 4) * u, a0 - 0.6, a0 + 0.6); g.stroke();
  }
}
function trainNumberTex(text) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 192;
  const g = cv.getContext('2d');
  g.fillStyle = '#2b6cc4'; g.fillRect(0, 0, 128, 192);
  g.fillStyle = '#f2c230'; g.font = 'bold 130px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = '#c0281e'; g.strokeText(text, 64, 100); g.fillText(text, 64, 100);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function buildTrain() {
  const g = new THREE.Group(), R = TRAIN_R;
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15, ...o });
  const green = std(0x2b6cc4), black = std(0x1b1b1d, { roughness: 0.7 }), red = std(0xb3261e), gold = std(0xd8b24a, { metalness: 0.6, roughness: 0.35 });
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
  const H = Math.PI / 2;
  // лицо: диск дымовой коробки, обод, сама коробка и котёл назад
  const faceCv = document.createElement('canvas'); faceCv.width = faceCv.height = 512;
  const faceTex = new THREE.CanvasTexture(faceCv); faceTex.colorSpace = THREE.SRGBColorSpace;
  const faceSt = { blink: 0, jaw: 0, smile: 0, lookX: 0, lookY: 0 };
  drawTrainFace(faceCv.getContext('2d'), 512, faceSt);
  add(new THREE.CircleGeometry(R, 64), new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.8 }));
  // нос — круглая шишка посередине
  const nose = add(new THREE.SphereGeometry(0.11, 24, 16), std(0xd6d3ce, { roughness: 0.7 }), 0, -0.07, 0.02);
  nose.scale.z = 0.6;
  add(new THREE.TorusGeometry(R + 0.025, 0.045, 12, 64), black);
  add(new THREE.CylinderGeometry(R + 0.06, R + 0.06, 0.5, 48, 1, true), black, 0, 0, -0.25, H);
  add(new THREE.CylinderGeometry(R + 0.02, R + 0.02, 1.5, 48, 1, true), green, 0, 0, -1.25, H);
  for (const z of [-0.6, -1.3, -1.95]) add(new THREE.TorusGeometry(R + 0.03, 0.025, 8, 48), gold, 0, 0, z);
  // труба с раструбом, купол, свисток
  const funnelY = R + 0.32;
  add(new THREE.CylinderGeometry(0.14, 0.16, 0.6, 24), black, 0, funnelY, -0.27);
  add(new THREE.CylinderGeometry(0.21, 0.14, 0.14, 24), black, 0, funnelY + 0.36, -0.27);
  const dome = add(new THREE.SphereGeometry(0.22, 24, 12, 0, Math.PI * 2, 0, H), gold, 0, R - 0.02, -1.0);
  dome.scale.y = 0.9;
  add(new THREE.CylinderGeometry(0.035, 0.05, 0.22, 12), gold, 0.18, R + 0.1, -1.35);
  // буферный брус, буферы, сцепка, фонарь
  const beamY = -R - 0.12;
  add(new THREE.BoxGeometry(2.15, 0.34, 0.24), red, 0, beamY, -0.08);
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 16), black, s * 0.8, beamY, 0.12, H);
    add(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 24), black, s * 0.8, beamY, 0.23, H);
  }
  add(new THREE.TorusGeometry(0.07, 0.022, 8, 16, Math.PI * 1.2), black, 0, beamY - 0.1, 0.08, 0, 0, Math.PI * 1.4);
  add(new THREE.BoxGeometry(0.16, 0.16, 0.12), std(0xf2f2f2), -0.5, beamY + 0.25, 0.02);
  add(new THREE.CircleGeometry(0.055, 20), new THREE.MeshBasicMaterial({ color: 0xfff2b8 }), -0.5, beamY + 0.25, 0.081);
  // боковые баки с номером, рама, колёса
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.36, 1.05, 1.45), green, s * (R + 0.2), -0.2, -1.05);
    add(new THREE.PlaneGeometry(0.34, 0.5), new THREE.MeshStandardMaterial({ map: trainNumberTex('1'), roughness: 0.6 }), s * (R + 0.385), -0.15, -1.05, 0, s * H);
  }
  // будка машиниста сзади: выше котла, круглые окна спереди, проёмы по бокам, чёрная крыша дугой, угольный ящик за ней
  const cabZ = -2.2, cabD = 0.8, cabW = 2 * (R + 0.38), cabB = beamY + 0.1, cabT = R + 0.55, cabH = cabT - cabB;
  const glass = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.25, metalness: 0.3 });
  for (const s of [-1, 1]) {
    // боковые стенки с проёмом: низ, перед проёмом, зад проёма
    add(new THREE.BoxGeometry(0.06, cabH * 0.55, cabD), green, s * (cabW / 2 - 0.03), cabB + cabH * 0.275, cabZ);
    add(new THREE.BoxGeometry(0.06, cabH * 0.45, 0.16), green, s * (cabW / 2 - 0.03), cabB + cabH * 0.775, cabZ + cabD / 2 - 0.08);
    add(new THREE.BoxGeometry(0.06, cabH * 0.45, 0.16), green, s * (cabW / 2 - 0.03), cabB + cabH * 0.775, cabZ - cabD / 2 + 0.08);
    add(new THREE.BoxGeometry(0.02, 0.05, cabD - 0.3), red, s * (cabW / 2 + 0.005), cabB + cabH * 0.55, cabZ);
    // передние круглые окна над баками
    add(new THREE.CircleGeometry(0.17, 28), glass, s * 0.6, R + 0.22, cabZ + cabD / 2 + 0.002);
    add(new THREE.TorusGeometry(0.17, 0.025, 8, 28), gold, s * 0.6, R + 0.22, cabZ + cabD / 2 + 0.004);
  }
  // передняя стенка (над котлом и баками), задняя стенка с окном
  add(new THREE.BoxGeometry(cabW, cabH, 0.06), green, 0, cabB + cabH / 2, cabZ + cabD / 2 - 0.03);
  add(new THREE.BoxGeometry(cabW, cabH, 0.06), green, 0, cabB + cabH / 2, cabZ - cabD / 2 + 0.03);
  for (const s of [-1, 1]) add(new THREE.CircleGeometry(0.15, 24), glass, s * 0.55, R + 0.22, cabZ - cabD / 2 - 0.002, 0, Math.PI);
  // крыша дугой
  add(new THREE.CylinderGeometry(3.2, 3.2, cabD + 0.16, 48, 1, true, -0.4, 0.8), std(0x1b1b1d, { roughness: 0.7, side: THREE.DoubleSide }), 0, cabT + 0.1 - 3.2, cabZ, -H);
  // угольный ящик
  add(new THREE.BoxGeometry(cabW, cabH * 0.5, 0.5), green, 0, cabB + cabH * 0.25, cabZ - cabD / 2 - 0.25);
  add(new THREE.BoxGeometry(cabW - 0.1, 0.12, 0.44), black, 0, cabB + cabH * 0.5 + 0.02, cabZ - cabD / 2 - 0.25);
  add(new THREE.BoxGeometry(2.0, 0.1, 3.35), black, 0, beamY + 0.05, -1.55);
  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.1, 28), hubGeo = new THREE.BoxGeometry(0.5, 0.06, 0.11);
  for (const s of [-1, 1]) for (const z of [-0.5, -1.35, -2.2]) {
    const w = new THREE.Group(); w.position.set(s * 0.98, beamY - 0.3, z); w.rotation.z = H;
    w.add(new THREE.Mesh(wheelGeo, green));
    const sp = new THREE.Mesh(hubGeo, gold); w.add(sp);
    const sp2 = sp.clone(); sp2.rotation.y = H; w.add(sp2);
    g.add(w); wheels.push(w);
  }
  // дым: пул клубов из трубы
  const puffGeo = new THREE.IcosahedronGeometry(1, 1), puffs = [];
  for (let i = 0; i < 70; i++) {
    const mt = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 1, transparent: true, opacity: 0, depthWrite: false });
    mt.userData.soft = true;
    const m = new THREE.Mesh(puffGeo, mt); m.visible = false; m.renderOrder = 4; g.add(m);
    puffs.push({ m, age: 1, life: 1, v: new THREE.Vector3(), r: 0.1 });
  }
  g.userData.noOcc = true;
  g.userData.train = { face: faceCv.getContext('2d'), faceTex, rig: null, wheels, puffs, funnel: new THREE.Vector3(0, funnelY + 0.45, -0.27), cocks: [-1, 1].map(s => new THREE.Vector3(s * 0.75, beamY - 0.3, 0.1)), lvl: 0, next: 0, spin: 0 };
  return g;
}

// огненный шар из кубиков (плюётся Плакса-куб)
function buildFireball() {
  const g = new THREE.Group();
  const cols = [0xfff07a, 0xffc23a, 0xff8a1e, 0xe84a16, 0xb82612];
  const mats = cols.map(c => new THREE.MeshBasicMaterial({ color: c, transparent: true }));
  const box = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  const rnd = pixRng(Math.floor(Math.random() * 1e6) + 1);
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) {
    const d = x * x + y * y + z * z;
    if (d > 5 || (d > 3 && rnd() < 0.35)) continue;
    const m = new THREE.Mesh(box, mats[Math.min(4, Math.floor(Math.sqrt(d) * 1.6 + rnd() * 1.4))]);
    m.position.set(x * 0.2, y * 0.2, z * 0.2);
    g.add(m);
  }
  g.userData.mats = mats;
  return g;
}

// ---------- шейдеры ----------
// Фон: картинка камеры, с деформацией «большие глаза»
const BG_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BG_FRAG = `
uniform sampler2D cam; uniform vec2 size; uniform float mirror;
uniform vec2 eye0; uniform vec2 eye1; uniform float eyeR; uniform float strength; uniform float milk;
uniform vec2 fc; uniform vec2 fu; uniform vec2 fr; uniform float fmode; uniform float fk;
varying vec2 vUv;
// Деформация лица в его собственных осях (fu — от уха к уху), поэтому работает и при наклоне головы
vec2 faceWarp(vec2 uv){
  vec2 fv = vec2(-fu.y, fu.x);
  vec2 p = (uv - fc) * size;
  vec2 q = vec2(dot(p, fu), dot(p, fv)) / fr;
  float d2 = dot(q, q);
  if (d2 >= 1.0) return uv;
  float w = 1.0 - d2;
  if (fmode < 1.5) q *= 1.0 - fk * w;
  else if (fmode < 2.5) { w *= w; q.y *= 1.0 + fk * w; q.x *= 1.0 - 0.5 * fk * w; }
  else if (fmode > 3.5) {
    // «Мясник» (fv — вверх по лицу): лицо раздуто, низ вширь (брыли), челюсть отвисла вниз. Повторено в warpFat (JS)
    float low = 1.0 - smoothstep(-0.75, 0.05, q.y);
    q *= 1.0 - 0.25 * fk * w;
    q.x *= 1.0 - 0.4 * fk * low * w;
    q.y += 0.2 * fk * low * w;
  }
  else {
    // середина (глаза, нос, рот) уменьшена целиком в 1 + fk раз, кожа вокруг растянута, контур лица на месте.
    // fk не больше 0.9 (при 0.3 в smoothstep), иначе кожа рвётся полосами
    float s = smoothstep(0.3, 1.0, sqrt(d2));
    q *= 1.0 + fk * (1.0 - s);
  }
  return fc + (q.x * fr.x * fu + q.y * fr.y * fv) / size;
}
vec2 bulge(vec2 uv, vec2 c, float r, float k){
  float d = length((uv - c) * size) / r;
  if (d < 1.0) uv = c + (uv - c) * (1.0 - k * (1.0 - d * d));
  return uv;
}
// Замена фона: seg — маска «где человек» (0..1), фон двух слоёв: выбранный в панели (gMode) и фон маски (mMode, проявляется на mMix).
// Режимы: 0 — как есть, 1 — размытие, 2 — прозрачный (в OBS видно сцену), 3 — картинка, 4 — огненная пещера
uniform sampler2D seg; uniform float hasSeg; uniform sampler2D blurTex; uniform sampler2D bgImg; uniform vec2 imgScale;
uniform float gMode; uniform float mMode; uniform float mMix; uniform float time;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// пиксельная пещера: тёмно-красный камень блоками, снизу светится лава, вверх летят искры
vec3 cave(vec2 uv){
  float B = size.y / 54.0;
  vec2 px = floor(uv * size / B);
  vec3 col = mix(vec3(0.17, 0.04, 0.04), vec3(0.33, 0.09, 0.07), hash(px));
  col *= 0.7 + 0.55 * hash(floor(px / 5.0) + 3.7);
  col *= 0.75 + 0.25 * step(0.5, hash(floor(px / vec2(9.0, 3.0)) + 9.1));
  float rows = size.y / B, y = px.y / rows;
  float flick = 0.85 + 0.15 * sin(time * 3.1 + px.x * 0.37) * sin(time * 1.7 + px.x * 0.11);
  col += vec3(1.0, 0.42, 0.08) * exp(-y * 4.0) * 0.75 * flick;
  col *= 0.55 + 0.45 * (1.0 - y);
  if (y < 0.07) col = mix(vec3(0.95, 0.38, 0.05), vec3(1.0, 0.78, 0.2), hash(px + floor(time * 3.0)) * (0.6 + 0.4 * flick));
  for (int k = 0; k < 2; k++) {
    float cs = 9.0 + float(k) * 4.0;
    vec2 q = px - vec2(floor(sin(time * 0.7 + px.y * 0.05) * 1.5), floor(time * (7.0 + float(k) * 5.0)));
    vec2 cell = floor(q / cs);
    vec2 ep = cell * cs + floor(vec2(hash(cell + 1.3), hash(cell + 7.9)) * cs);
    if (q == ep && hash(cell + float(k) * 4.4) > 0.55) col = mix(vec3(1.0, 0.55, 0.1), vec3(1.0, 0.9, 0.45), hash(cell + 2.2));
  }
  return col;
}
// цвет и непрозрачность фона в режиме mode
vec4 bgOf(float mode, vec3 c, vec2 uv){
  if (mode < 0.5) return vec4(c, 1.0);
  if (mode < 1.5) return vec4(texture2D(blurTex, uv).rgb, 1.0);
  if (mode < 2.5) return vec4(0.0);
  if (mode < 3.5) return vec4(texture2D(bgImg, (vUv - 0.5) * imgScale + 0.5).rgb, 1.0);
  return vec4(cave(vUv), 1.0);
}
void main(){
  vec2 uv = vUv;
  if (mirror > 0.5) uv.x = 1.0 - uv.x;
  if (fmode > 0.5 && abs(fk) > 0.001) uv = faceWarp(uv);
  if (strength > 0.001) { uv = bulge(uv, eye0, eyeR, strength); uv = bulge(uv, eye1, eyeR, strength); }
  vec3 c = texture2D(cam, uv).rgb;
  // белёсые слепые глаза: радужка и зрачок становятся мутно-белыми
  if (milk > 0.001) {
    float r = eyeR * 0.13;
    float k = max(1.0 - smoothstep(0.55, 1.0, length((uv - eye0) * size) / r), 1.0 - smoothstep(0.55, 1.0, length((uv - eye1) * size) / r));
    float L = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(c, vec3(0.86, 0.88, 0.84) * (0.62 + 0.55 * L), k * milk);
  }
  if ((gMode < 0.5 && mMix < 0.001) || hasSeg < 0.5) { gl_FragColor = vec4(c, 1.0); return; }
  float p = smoothstep(0.35, 0.75, texture2D(seg, vec2(uv.x, 1.0 - uv.y)).r);
  vec4 b = bgOf(gMode, c, uv);
  if (mMix > 0.001) b = mix(b, bgOf(mMode, c, uv), mMix);
  // всё с учётом прозрачности (premultiplied): человек поверх фона
  float a = p + b.a * (1.0 - p);
  gl_FragColor = vec4(c * p + b.rgb * b.a * (1.0 - p), a);
}`;
// Грим: текстура по UV лица, свет и тени берутся с камеры.
// Участки, которые смотрят от камеры (дальняя щека при повороте головы), плавно гаснут.
const PAINT_VERT = `
uniform float nsign;
attribute vec2 src;   // где точка была до искажения лица: оттуда берём свет с камеры
varying vec2 vUv; varying vec2 vPos; varying float vFacing;
void main(){
  vUv = uv; vPos = src; vFacing = normal.z * nsign;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const PAINT_FRAG = `
uniform sampler2D paint; uniform sampler2D cam; uniform vec2 res; uniform float mirror; uniform float alpha;
varying vec2 vUv; varying vec2 vPos; varying float vFacing;
void main(){
  vec4 p = texture2D(paint, vUv);
  vec2 s = vec2(vPos.x / res.x, 1.0 + vPos.y / res.y);
  if (mirror > 0.5) s.x = 1.0 - s.x;
  vec3 v = texture2D(cam, s).rgb;
  float L = dot(v, vec3(0.299, 0.587, 0.114));
  float shade = clamp(L / 0.55, 0.4, 1.08);
  float facing = smoothstep(0.02, 0.3, vFacing);
  gl_FragColor = vec4(p.rgb * mix(1.0, shade, 0.78), p.a * alpha * facing);
}`;
// Дырка рта: рисуется до грима и только в буфер глубины, грим внутри рта не проходит (зубы и язык видны)
const HOLE_Z = 1500;

// ---------- источник: камера, картинка или видео ----------
async function openCamera(deviceId) {
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.autoplay = true;
  // ?fps=30 — если 60 к/с тяжело для ПК; ?res=720 — 1280×720
  const fps = +qs.get('fps') || 60, hd = qs.get('res') === '720';
  const constraints = { audio: false, video: { width: { ideal: hd ? 1280 : 1920 }, height: { ideal: hd ? 720 : 1080 }, frameRate: { ideal: fps } } };
  if (deviceId) constraints.video.deviceId = { exact: deviceId };
  video.srcObject = await navigator.mediaDevices.getUserMedia(constraints);
  await video.play();
  return video;
}
async function openSource() {
  const src = qs.get('src');
  if (src) {
    if (/\.(mp4|webm|mov)(\?|$)/i.test(src)) {
      const v = document.createElement('video');
      Object.assign(v, { src, muted: true, loop: true, playsInline: true, crossOrigin: 'anonymous' });
      await v.play(); return v;
    }
    const img = new Image(); img.crossOrigin = 'anonymous';
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('картинка не загрузилась: ' + src)); img.src = src; });
    // ?srcpad=1.5 — поля вокруг картинки (место над головой для шапок); портрет прижат к низу
    let out = img;
    const pad = +qs.get('srcpad');
    if (pad > 1) {
      const c = document.createElement('canvas'), x = c.getContext('2d');
      c.width = Math.round(img.naturalWidth * pad); c.height = Math.round(img.naturalHeight * pad);
      x.fillStyle = '#3a3634'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, (c.width - img.naturalWidth) / 2, c.height - img.naturalHeight);
      out = c;
    }
    // ?srcrot=90 — изобразить камеру, повешенную боком (для проверки авто-поворота)
    const sr = +qs.get('srcrot');
    if (!sr) return out;
    const w = out.naturalWidth || out.width, h = out.naturalHeight || out.height;
    const c = document.createElement('canvas'), x = c.getContext('2d');
    [c.width, c.height] = sr % 180 ? [h, w] : [w, h];
    x.translate(c.width / 2, c.height / 2); x.rotate(sr * Math.PI / 180);
    x.drawImage(out, -w / 2, -h / 2);
    return c;
  }
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam');
  // ?cam=OBS Virtual — камера по части названия. Названия камер браузер отдаёт только после разрешения,
  // поэтому сначала ищем сразу (в OBS разрешение уже есть) и не трогаем камеру по умолчанию:
  // её может держать OBS (вебка в OBS, маски и трекер NVIDIA берут виртуальную камеру OBS)
  const want = (qs.get('cam') || '').toLowerCase();
  const find = async () => want && (await navigator.mediaDevices.enumerateDevices())
    .find(d => d.kind === 'videoinput' && d.label.toLowerCase().includes(want));
  let hit = await find();
  if (hit) return openCamera(hit.deviceId);
  // названия уже видны (разрешение есть, как в OBS), а нужной камеры нет — ждём её и НЕ берём камеру по умолчанию:
  // иначе после перезагрузки страница хватает настоящую вебку раньше OBS и держит её (в OBS чёрный экран)
  const labels = async () => (await navigator.mediaDevices.enumerateDevices()).some(d => d.kind === 'videoinput' && d.label);
  if (want && await labels()) {
    for (let i = 0; !hit; i++) {
      say(`Жду камеру «${qs.get('cam')}». Если это виртуальная камера OBS — запусти её`);
      await new Promise(r => setTimeout(r, 1000));
      hit = await find();
    }
    say('');
    return openCamera(hit.deviceId);
  }
  let video = null, err = null;
  try { video = await openCamera(); } catch (e) { err = e; }
  hit = await find();
  if (hit) { video?.srcObject.getTracks().forEach(t => t.stop()); return openCamera(hit.deviceId); }
  if (!video) throw err;
  return video;
}
// что камера реально отдаёт: «1920×1080 @ 60»
function camMode() {
  const tr = source_?.srcObject?.getVideoTracks?.()[0];
  if (!tr) return 'картинка';
  const s = tr.getSettings();
  return `камера ${s.width}×${s.height} @ ${Math.round(s.frameRate || 0)}`;
}
let source_ = null;
const srcSize = el => el instanceof HTMLVideoElement ? [el.videoWidth, el.videoHeight]
  : el instanceof HTMLImageElement ? [el.naturalWidth, el.naturalHeight] : [el.width, el.height];

// ---------- основная сборка ----------
async function main() {
  const [mesh, files] = await Promise.all([loadFaceMesh(), FilesetResolver.forVisionTasks(MP_WASM)]);
  const landmarker = await FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: MP_MODEL, delegate: 'GPU' },
    runningMode: 'VIDEO', numFaces: 1,
    outputFaceBlendshapes: true, outputFacialTransformationMatrixes: false,
  });

  say('Включаю камеру…');
  const source = source_ = await openSource();
  if (DEBUG) { const tr = source.srcObject?.getVideoTracks?.()[0]; if (tr) console.log('Камера:', tr.label, tr.getSettings(), tr.getCapabilities?.()); }
  say('');

  // ---------- поворот кадра ----------
  // Камера может стоять боком. Кадр поворачивается на холсте, и трекинг, и картинка работают с ровным кадром.
  // Режим: ?rotate=0|90|180|270 или auto (по умолчанию). В авто угол находится по лицу и запоминается.
  const ROT_KEY = 'masks.rotate', ROT_MODE_KEY = 'masks.rotateMode';
  const ROTS = ['0', '90', '180', '270'];
  // Поворот и кадр из ссылки применяются один раз, когда ссылка новая (вставили свежую из панели).
  // Потом правки из панели (в OBS — через «Взаимодействовать») живут в памяти этого браузера и ссылкой не сбрасываются.
  const URL_KEYS = ['rotate', 'zoom', 'aspect', 'fx', 'fy', 'follow', 'bg'];
  const urlSig = URL_KEYS.map(k => k + '=' + (qs.get(k) ?? '')).join('&');
  const urlApply = URL_KEYS.some(k => qs.has(k)) && localStorage.getItem('masks.urlSeen') !== urlSig;
  localStorage.setItem('masks.urlSeen', urlSig);
  let rotMode = urlApply ? (qs.get('rotate') || 'auto') : (localStorage.getItem(ROT_MODE_KEY) || 'auto');
  if (!ROTS.includes(rotMode)) rotMode = 'auto';
  if (urlApply) localStorage.setItem(ROT_MODE_KEY, rotMode);
  const saved = localStorage.getItem(ROT_KEY);
  let rotDeg = rotMode !== 'auto' ? +rotMode : (ROTS.includes(saved) ? +saved : 0);
  let rotKnown = rotMode !== 'auto' || ROTS.includes(saved);
  let rotOff = 0, rotLost = 0, rotTries = 0;

  const frameCanvas = document.createElement('canvas');
  const fctx = frameCanvas.getContext('2d', { alpha: false });
  let W = 0, H = 0;

  const canvas = document.getElementById('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(1);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 0, -1, 0.1, 10000);
  camera.position.z = 2000;

  // фон-камера
  let camTex = null;
  const bgU = {
    cam: { value: null }, size: { value: new THREE.Vector2(1, 1) }, mirror: { value: MIRROR ? 1 : 0 },
    eye0: { value: new THREE.Vector2() }, eye1: { value: new THREE.Vector2() }, eyeR: { value: 1 }, strength: { value: 0 }, milk: { value: 0 },
    fc: { value: new THREE.Vector2() }, fu: { value: new THREE.Vector2(1, 0) }, fr: { value: new THREE.Vector2(1, 1) },
    fmode: { value: 0 }, fk: { value: 0 },
    seg: { value: null }, hasSeg: { value: 0 }, blurTex: { value: null }, bgImg: { value: null }, imgScale: { value: new THREE.Vector2(1, 1) },
    gMode: { value: 0 }, mMode: { value: 0 }, mMix: { value: 0 }, time: { value: 0 },
  };
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({ uniforms: bgU, vertexShader: BG_VERT, fragmentShader: BG_FRAG, depthTest: false, depthWrite: false }));
  bg.renderOrder = -1;
  scene.add(bg);

  // ---------- замена фона ----------
  // Модель отделения человека грузится при первой смене фона. Кадр для неё уменьшен (до 512 по длинной стороне),
  // маска сглаживается во времени (не мерцает) и идёт в шейдер фона текстурой.
  const BG_MODES = { none: 0, blur: 1, clear: 2, image: 3, cave: 4 };
  let segmenter = null, segLoading = false, segMs = 0, segTs = 0;
  const segCanvas = document.createElement('canvas'), sctx = segCanvas.getContext('2d', { alpha: false });
  let segAcc = null, segBytes = null, segTex = null;
  function loadSegmenter() {
    if (segmenter || segLoading) return;
    segLoading = true;
    ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: MP_SEG, delegate: 'GPU' },
      runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false,
    }).then(s => { segmenter = s; }).catch(e => { console.error('фон: модель не загрузилась', e); }).finally(() => { segLoading = false; });
  }
  function segment(now) {
    const k = 512 / Math.max(W, H), sw = Math.round(W * k), sh = Math.round(H * k);
    if (segCanvas.width !== sw || segCanvas.height !== sh) { segCanvas.width = sw; segCanvas.height = sh; }
    sctx.drawImage(frameCanvas, 0, 0, sw, sh);
    const t0 = performance.now();
    try {
      segmenter.segmentForVideo(segCanvas, (segTs = Math.max(now, segTs + 1)), res => {
        const m = res.confidenceMasks?.[0]; if (!m) return;
        const f = m.getAsFloat32Array(), mw = m.width, mh = m.height;
        if (!segTex || segTex.image.width !== mw || segTex.image.height !== mh) {
          segAcc = Float32Array.from(f); segBytes = new Uint8Array(mw * mh);
          segTex?.dispose();
          segTex = new THREE.DataTexture(segBytes, mw, mh, THREE.RedFormat, THREE.UnsignedByteType);
          segTex.minFilter = segTex.magFilter = THREE.LinearFilter; segTex.unpackAlignment = 1;
          bgU.seg.value = segTex;
        }
        for (let i = 0; i < f.length; i++) { segAcc[i] += (f[i] - segAcc[i]) * 0.6; segBytes[i] = segAcc[i] * 255; }
        segTex.needsUpdate = true; bgU.hasSeg.value = 1;
      });
    } catch (e) { return; }
    segMs += (performance.now() - t0 - segMs) * 0.1;
  }
  // размытый фон: кадр в маленьком холсте с размытием, растянутый обратно (дёшево и гладко)
  const blurCanvas = document.createElement('canvas'), bctx = blurCanvas.getContext('2d', { alpha: false });
  let blurTex = null;
  function blurFrame() {
    const bw = 240, bh = Math.max(8, Math.round(240 * H / W));
    if (blurCanvas.width !== bw || blurCanvas.height !== bh) {
      blurCanvas.width = bw; blurCanvas.height = bh;
      blurTex?.dispose(); blurTex = new THREE.CanvasTexture(blurCanvas); blurTex.minFilter = THREE.LinearFilter; blurTex.generateMipmaps = false;
      bgU.blurTex.value = blurTex;
    }
    bctx.filter = 'blur(5px)';
    bctx.drawImage(frameCanvas, -12, -12, bw + 24, bh + 24);
    blurTex.needsUpdate = true;
  }
  // картинка фоном: ?bg=https://... ; заполняет кадр с обрезкой краёв
  let bgImgUrl = '', bgImgAspect = 1;
  function useBgImage(url) {
    if (url === bgImgUrl) return;
    bgImgUrl = url;
    new THREE.TextureLoader().setCrossOrigin('anonymous').load(url, t => {
      bgU.bgImg.value?.dispose(); bgU.bgImg.value = t;   // без colorSpace, как и кадр камеры: шейдер отдаёт цвета как есть
      bgImgAspect = t.image.width / t.image.height;
    }, undefined, () => console.error('фон: картинка не загрузилась', url));
  }
  const bgModeOf = v => /^https?:\/\//.test(v || '') ? 'image' : (v in BG_MODES ? v : 'none');

  // сетка лица под грим
  const pos = new Float32Array(N_MESH * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(mesh.uv, 2));
  const srcXY = new Float32Array(N_MESH * 2);
  geo.setAttribute('src', new THREE.BufferAttribute(srcXY, 2).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(mesh.index);
  geo.computeVertexNormals();
  const paints = {
    clown: new THREE.CanvasTexture(paintClown(mesh.uv)),
    sad: new THREE.CanvasTexture(paintSadClown(mesh.uv)),
    sailor: new THREE.CanvasTexture(paintSailor(mesh.uv)),
    badsnowman: new THREE.CanvasTexture(paintBadSnowman(mesh.uv)),
  };
  for (const t of Object.values(paints)) { t.anisotropy = 4; }
  const paintU = {
    paint: { value: paints.clown }, cam: { value: null }, res: { value: new THREE.Vector2(1, 1) },
    mirror: { value: MIRROR ? 1 : 0 }, alpha: { value: 0 }, nsign: { value: 1 },
  };
  const face = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: paintU, vertexShader: PAINT_VERT, fragmentShader: PAINT_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  face.frustumCulled = false; face.renderOrder = 1; face.visible = false;
  scene.add(face);

  // дырка рта: веер из внутреннего контура губ, пишет только глубину
  const holePos = new Float32Array((LIPS_IN.length + 1) * 3);
  const holeGeo = new THREE.BufferGeometry();
  holeGeo.setAttribute('position', new THREE.BufferAttribute(holePos, 3).setUsage(THREE.DynamicDrawUsage));
  holeGeo.setIndex(LIPS_IN.flatMap((_, k) => [0, k + 1, (k + 1) % LIPS_IN.length + 1]));
  const hole = new THREE.Mesh(holeGeo, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }));
  // renderOrder 0.5: дырка идёт после непрозрачных 3D-предметов, поэтому вырезает только грим, а усы поверх рта не режет
  hole.frustumCulled = false; hole.renderOrder = 0.5; hole.visible = false;
  scene.add(hole);
  // заглушка рта: тот же веер, но на живой глубине и белый, когда рот надо спрятать (mouth: 'cover')
  const coverPos = new Float32Array((LIPS_IN.length + 1) * 3);
  const coverGeo = new THREE.BufferGeometry();
  coverGeo.setAttribute('position', new THREE.BufferAttribute(coverPos, 3).setUsage(THREE.DynamicDrawUsage));
  coverGeo.setIndex(holeGeo.index);
  const mouthCover = new THREE.Mesh(coverGeo, new THREE.MeshBasicMaterial({ color: 0xe2dfda, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
  // Заглушка рисуется без проверки глубины (сетка лица натянута поперёк рта и местами её перекрывала), до дырки рта:
  // дырка потом не пускает растянутый грим губ поверх. Предметы, которые должны быть перед ртом (зубы Мясника),
  // ставят себе renderOrder 0.45. Проявившаяся заглушка непрозрачная, иначе её не нарисовать до дырки
  mouthCover.frustumCulled = false; mouthCover.renderOrder = 0.4; mouthCover.visible = false;
  scene.add(mouthCover);

  // лицо как преграда (только глубина, чуть ближе к камере): для масок, где предмет не должен залезать на лицо
  // у сетки лица дырки на месте глаз: добавляем веер по контуру лица от кончика носа, чтобы закрыть и их
  const occGeo = new THREE.BufferGeometry();
  occGeo.setAttribute('position', geo.attributes.position);
  occGeo.setIndex([...mesh.index, ...OVAL.flatMap((v, k) => [P_NOSE, v, OVAL[(k + 1) % OVAL.length]])]);
  // вариант «по коже» (faceOcc: 'surface'): веер от носа лежит перед щеками и глазницами и закрыл бы грим,
  // поэтому дырки глаз закрываем плоско по их контуру. Рот не закрываем: плоская крышка рта местами встаёт
  // перед заглушкой рта (mouth: 'cover') и прячет её
  const occSurf = new THREE.BufferGeometry();
  occSurf.setAttribute('position', geo.attributes.position);
  occSurf.setIndex([...mesh.index, ...[EYE_A, EYE_B].flatMap(c => c.slice(1, -1).flatMap((v, k) => [c[0], v, c[k + 2]]))]);
  const faceOcc = new THREE.Mesh(occGeo, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }));
  // renderOrder -1: преграда пишется раньше всех предметов, иначе то, что нарисовано до неё, она уже не спрячет
  faceOcc.frustumCulled = false; faceOcc.renderOrder = -1; faceOcc.visible = false;
  scene.add(faceOcc);

  // клоунский нос (поверх всего: дырка рта его не режет)
  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a2020, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(-300, 600, 1000); scene.add(sun);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32),
    new THREE.MeshPhysicalMaterial({ color: 0xd3122a, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12, transparent: true, depthTest: false }));
  nose.renderOrder = 2; nose.visible = false;
  scene.add(nose);

  // 3D на голове. Невидимая «голова» (эллипсоид) пишет только глубину: задняя часть шапки и ушей прячется за головой
  const headG = new THREE.Group(); headG.visible = false; scene.add(headG);
  const occluder = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.MeshBasicMaterial({ colorWrite: false }));
  occluder.scale.set(0.5, 0.72, 0.62); occluder.position.set(0, 0.15, -0.35);
  headG.add(occluder);
  const props = { santa: buildSanta(), dog: buildDog(), cat: buildCat(), afro: buildAfro(), sadclown: buildSadClown(), sailor: buildSailor(), ghost: buildGhost(), train: buildTrain(), snowman: buildSnowman(), badsnowman: buildBadSnowman() };
  props.santa.userData.hat = { y: 0.04, z: -0.6, rx: -0.18, rz: -0.06 };
  // материалы предмета; «мягкие» (живые глаза и рот Плаксы-куба) со своей прозрачностью пропускаем
  const mats = o => (!o.material ? [] : Array.isArray(o.material) ? o.material : [o.material]).filter(mt => !mt.userData.soft);
  for (const g of Object.values(props)) {
    g.visible = false; headG.add(g);
    g.traverse(o => mats(o).forEach(mt => { mt.transparent = true; mt.depthWrite = true; }));
  }
  // огненные шары Плаксы-куба летят в мире (не вместе с головой)
  const fireballs = [];
  const FB_V = new THREE.Vector3();
  const hX = new THREE.Vector3(), hY = new THREE.Vector3(), hZ = new THREE.Vector3(), hMid = new THREE.Vector3();
  const hM = new THREE.Matrix4(), L = new THREE.Vector3(), prevMid = new THREE.Vector3();
  const qInv = new THREE.Quaternion(), qRoll = new THREE.Quaternion(), G3 = new THREE.Vector3();
  const hv = new THREE.Vector3(), hvPrev = new THREE.Vector3(), ha = new THREE.Vector3();
  let earAng = 0, earVel = 0;
  // полностью проявленный предмет непрозрачный: прозрачные слои рисуются без сортировки и просвечивают друг через друга
  const setOpacity = (g, v) => g.traverse(o => mats(o).forEach(mt => {
    mt.opacity = v;
    const tr = v < 0.999;
    if (mt.transparent !== tr) { mt.transparent = tr; mt.needsUpdate = true; }
  }));

  // ---------- состояние масок ----------
  let cur = MASKS[qs.get('mask')] ? qs.get('mask') : 'none';
  let want = cur, fade = 0, presence = 0, offTimer = 0, offAt = 0;
  function set(name, sec) {
    if (!MASKS[name]) name = 'none';
    want = name;
    clearTimeout(offTimer); offAt = 0;
    if (name !== 'none' && sec > 0) { offAt = Date.now() + sec * 1000; offTimer = setTimeout(() => set('none'), sec * 1000); }
    hud.sync();
  }
  window.masks = { set, list: () => Object.keys(MASKS), get current() { return want; }, _debug: () => ({ cur, fade, presence, rotMode, rotDeg, rotKnown, W, H, bg: bgU, fireballs, props, source: source_ }) };
  if (qs.get('time')) set(cur, +qs.get('time'));

  // ---------- маски с хаос-рулетки ----------
  // cards.html кладёт выпавшую карточку в список модификаторов (тот же, что у mods.html), у карточки с маской есть поле mask.
  // Список приходит тремя путями: BroadcastChannel и localStorage (рулетка в том же браузере) и мост (рулетка в Brave, маски в OBS).
  // Надета самая свежая живая маска из списка; сняли карточку или вышел таймер — маска уходит.
  // ?bridge=http://127.0.0.1:PORT — другой порт моста, ?bridge=0 — без моста.
  const BRIDGE = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(qs.get('bridge') || '') ? qs.get('bridge') : 'http://127.0.0.1:3777';
  let modsBox = { mods: [], updatedAt: 0 }, fromRoulette = '';
  function applyRoulette() {
    const now = Date.now();
    const live = modsBox.mods.filter(m => m.mask && MASKS[m.mask] && (m.endsAt ? m.endsAt > now : !(m.hideAt && m.hideAt <= now)))
      .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0))[0];
    if (live) {
      const key = live.id + ':' + (live.endsAt || 0);
      if (key !== fromRoulette) { fromRoulette = key; set(live.mask, live.endsAt ? (live.endsAt - now) / 1000 : 0); }
    } else if (fromRoulette) { fromRoulette = ''; set('none'); }
  }
  function adoptMods(box) {
    if (!box || !Array.isArray(box.mods) || (box.updatedAt || 0) <= (modsBox.updatedAt || 0)) return;
    modsBox = { mods: box.mods, updatedAt: box.updatedAt };
    applyRoulette();
  }
  try { adoptMods(JSON.parse(localStorage.getItem('ppk_mods_v1'))); } catch (e) {}
  try { new BroadcastChannel('ppk-mods').onmessage = e => adoptMods(e.data); } catch (e) {}
  addEventListener('storage', e => { if (e.key === 'ppk_mods_v1') try { adoptMods(JSON.parse(e.newValue)); } catch (err) {} });
  if (qs.get('bridge') !== '0' && typeof EventSource !== 'undefined') {
    const es = new EventSource(BRIDGE + '/api/mods/events');
    es.onmessage = e => { try { adoptMods(JSON.parse(e.data)); } catch (err) {} };
  }
  setInterval(applyRoulette, 1000);

  // ---------- мимика от NVIDIA (через тот же мост) ----------
  // Мост запускает трекер NVIDIA Broadcast из VTube Studio и шлёт 53 выражения лица ~40 раз в секунду.
  // Он точнее MediaPipe в взгляде, рте и бровях (очки, камера над монитором), поэтому мимика берётся от него.
  // Где лицо в кадре (сетка, грим, предметы) — по-прежнему MediaPipe: он считает ровно по показанному кадру.
  // Нет моста или трекера — всё от MediaPipe. ?nvidia=0 — не подключаться. Подробности — face-rig.js
  const nv = connectNvidia({ bridge: BRIDGE, cam: source_?.srcObject?.getVideoTracks?.()[0]?.label || '',
    enabled: qs.get('bridge') !== '0' && qs.get('nvidia') !== '0' });
  // ?nvflip=1 / ?nvside=1: если у NVIDIA взгляд или стороны рта вышли наоборот (вживую проверено — не нужно)
  const NV_FLIP_X = qs.get('nvflip') === '1' ? -1 : 1, NV_FLIP_SIDE = qs.get('nvside') === '1' ? -1 : 1;
  // раскрытие рта по MediaPipe: расстояние между губами / ширина лица (0.05 — говорит, 0.13 — широко)
  const mpMouth = faceW => Math.hypot(pts[13 * 3] - pts[14 * 3], pts[13 * 3 + 1] - pts[14 * 3 + 1]) / faceW;
  // то же с учётом NVIDIA и ручной подстановки window.masks._mouth (для проверки)
  const mouthOpen = faceW => window.masks._mouth ?? (nv.live() ? nv.mouth() : mpMouth(faceW));
  window.masks.nvCalibrate = () => nv.calibrate();
  window.masks._nv = nv;

  // ---------- кадр ----------
  const filt = new OneEuro(478 * 3);
  const raw = new Float32Array(478 * 3);
  let pts = null, lastTs = 0, lastFrame = performance.now(), fps = 0, detMs = 0;
  let blend = null;   // коэффициенты лица MediaPipe (моргание, рот, взгляд) по имени — для нарисованного лица Томаса
  const V = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  const pt = i => V.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
  // Искажение «Мясник» для точек лица: шейдер берёт для пикселя q картинку из warpFat(q),
  // а точку надо поставить туда, куда её картинка уехала, — обратная задача, решаем подбором (искажение мягкое)
  const fatW = { cx: 0, cy: 0, ux: 0, uy: 1, rx: 1, ry: 1 }, fatPts = new Float32Array(478 * 3);
  function warpFat(qx, qy, fk) {
    const d2 = qx * qx + qy * qy;
    if (d2 >= 1) return [qx, qy];
    const w = 1 - d2, low = 1 - THREE.MathUtils.smoothstep(qy, -0.75, 0.05);
    const s = 1 - 0.25 * fk * w;
    return [qx * s * (1 - 0.4 * fk * low * w), qy * s + 0.2 * fk * low * w];
  }
  function warpFatPts(src, fk) {
    const { cx, cy, ux, uy, rx, ry } = fatW, ax = uy, ay = -ux;   // (ax, ay) — поперёк лица, (ux, uy) — вверх
    fatPts.set(src);
    for (let i = 0; i < 478; i++) {
      const dx = src[i * 3] - cx, dy = src[i * 3 + 1] - cy;
      const sx = (dx * ax + dy * ay) / rx, sy = (dx * ux + dy * uy) / ry;
      if (sx * sx + sy * sy >= 1) continue;
      let qx = sx, qy = sy;
      for (let it = 0; it < 10; it++) { const [wx, wy] = warpFat(qx, qy, fk); qx += sx - wx; qy += sy - wy; }
      fatPts[i * 3] = cx + qx * rx * ax + qy * ry * ux;
      fatPts[i * 3 + 1] = cy + qx * rx * ay + qy * ry * uy;
    }
    return fatPts;
  }

  // ---------- кадрирование ----------
  // zoom — приближение (1 = весь кадр), aspect — пропорции, x/y — центр (0..1), follow — следить за лицом.
  // Хранится в localStorage этого браузера; для OBS всё уходит в ссылку (см. панель ?debug).
  const VIEW_KEY = 'masks.view';
  const ASPECTS = { cam: 0, '1:1': 1, '4:5': 4 / 5, '3:4': 3 / 4, '9:16': 9 / 16, '16:9': 16 / 9, '4:3': 4 / 3 };
  // bg — фон: none, blur, clear (прозрачный) или ссылка на картинку
  const VIEW_DEF = { zoom: 1, aspect: 'cam', x: 0.5, y: 0.5, follow: false, bg: 'none' };
  const view = Object.assign({}, VIEW_DEF,
    urlApply ? {} : (() => { try { return JSON.parse(localStorage.getItem(VIEW_KEY)) || {}; } catch (e) { return {}; } })());
  if (urlApply) {
    if (qs.has('bg')) view.bg = qs.get('bg');
    if (qs.has('zoom')) view.zoom = +qs.get('zoom') || 1;
    if (qs.has('aspect')) view.aspect = qs.get('aspect');
    if (qs.has('fx')) view.x = +qs.get('fx');
    if (qs.has('fy')) view.y = +qs.get('fy');
    if (qs.has('follow')) view.follow = qs.get('follow') !== '0';
  }
  if (!(view.aspect in ASPECTS)) view.aspect = 'cam';
  view.zoom = Math.min(4, Math.max(1, view.zoom || 1));
  const saveView = () => localStorage.setItem(VIEW_KEY, JSON.stringify(view));
  if (urlApply) saveView();
  let outW = 0, outH = 0, camC = null, followT = null;

  function applyCrop(dt) {
    const ar = ASPECTS[view.aspect] || W / H;
    const w0 = W / H > ar ? H * ar : W, h0 = W / H > ar ? H : W / ar;
    const w = Math.max(16, Math.round(w0 / view.zoom)), h = Math.max(16, Math.round(h0 / view.zoom));
    if (w !== outW || h !== outH) { outW = w; outH = h; renderer.setSize(w, h, false); hud.size(w, h); }
    let tx = view.x * W, ty = view.y * H;
    if (view.follow && pts && presence > 0.5) {
      // лицо чуть выше центра кадра; мелкие движения головы кадр не двигают
      const fx = pts[168 * 3], fy = -pts[168 * 3 + 1] + h * 0.08;
      if (!followT || Math.hypot(fx - followT[0], fy - followT[1]) > w * 0.06) followT = [fx, fy];
    }
    if (view.follow && followT) [tx, ty] = followT;
    tx = Math.min(W - w / 2, Math.max(w / 2, tx)); ty = Math.min(H - h / 2, Math.max(h / 2, ty));
    if (!camC || !view.follow) camC = [tx, ty];
    else { const k = 1 - Math.exp(-dt / 0.5); camC[0] += (tx - camC[0]) * k; camC[1] += (ty - camC[1]) * k; }
    camera.left = camC[0] - w / 2; camera.right = camC[0] + w / 2;
    camera.top = -(camC[1] - h / 2); camera.bottom = -(camC[1] + h / 2);
    camera.updateProjectionMatrix();
  }
  // ссылка для OBS с текущими настройками; панель в ней появляется только при наведении мыши
  // (в OBS — в окне «Взаимодействовать»), на стриме её не видно
  function obsUrl() {
    const p = new URLSearchParams();
    p.set('debug', 'hover');
    for (const k of ['cam', 'fps', 'res', 'mirror']) if (qs.has(k)) p.set(k, qs.get(k));
    p.set('rotate', rotMode);
    if (view.zoom > 1.001) p.set('zoom', view.zoom.toFixed(2));
    if (view.aspect !== 'cam') p.set('aspect', view.aspect);
    if (!view.follow && (view.zoom > 1.001 || view.aspect !== 'cam')) { p.set('fx', view.x.toFixed(3)); p.set('fy', view.y.toFixed(3)); }
    if (view.follow) p.set('follow', '1');
    if (view.bg && view.bg !== 'none') p.set('bg', view.bg);
    const s = p.toString();
    return location.origin + location.pathname + (s ? '?' + s : '');
  }

  // размеры кадра поменялись (первый кадр или поворот на 90°)
  function resize(w, h) {
    W = w; H = h;
    frameCanvas.width = W; frameCanvas.height = H;
    outW = outH = 0; camC = null; followT = null;
    bg.geometry.dispose(); bg.geometry = new THREE.PlaneGeometry(W, H);
    bg.position.set(W / 2, -H / 2, -3000);
    bgU.size.value.set(W, H); paintU.res.value.set(W, H);
    if (camTex) camTex.dispose();
    camTex = new THREE.CanvasTexture(frameCanvas);
    camTex.minFilter = THREE.LinearFilter; camTex.generateMipmaps = false;
    bgU.cam.value = paintU.cam.value = camTex;
  }
  function setRot(deg, save) {
    rotDeg = deg; rotOff = 0; rotLost = 0;
    if (save) { localStorage.setItem(ROT_KEY, String(deg)); rotKnown = true; }
    filt.ready = false; pts = null; presence = 0;
  }
  // кадр камеры → повёрнутый холст
  function drawRotated(ctx, deg, w, h) {
    if (deg === 90) ctx.setTransform(0, 1, -1, 0, w, 0);
    else if (deg === 180) ctx.setTransform(-1, 0, 0, -1, w, h);
    else if (deg === 270) ctx.setTransform(0, -1, 1, 0, 0, h);
    else ctx.setTransform(1, 0, 0, 1, 0, 0);
    const [sw, sh] = frameSize();
    ctx.drawImage(source, 0, 0, sw, sh);
  }
  // Кадр в работе не больше 1920 по длинной стороне (?maxres=N). Виртуальная камера OBS отдаёт разрешение
  // вывода OBS (у стримера 2560×1440): лишние пиксели только съедают кадры в секунду, а на малой частоте
  // MediaPipe теряет лицо на резких движениях (замер: 60 к/с — потерь нет, 30 — 6%, 20 — 32%)
  const MAX_RES = +qs.get('maxres') || 1920;
  const frameSize = () => {
    const [sw, sh] = srcSize(source), k = Math.min(1, MAX_RES / Math.max(sw, sh, 1));
    return [Math.round(sw * k), Math.round(sh * k)];
  };
  const rotSize = deg => { const [sw, sh] = frameSize(); return deg % 180 ? [sh, sw] : [sw, sh]; };
  function drawFrame() {
    const [w, h] = rotSize(rotDeg);
    if (!w || !h) return false;
    if (w !== W || h !== H) resize(w, h);
    drawRotated(fctx, rotDeg, W, H);
    camTex.needsUpdate = true;
    return true;
  }
  // авто-поворот: макушка смотрит вбок или вниз дольше пары секунд → поворачиваем кадр
  function checkRotation(lm, dt) {
    if (rotMode !== 'auto') return;
    const upx = (lm[P_FOREHEAD].x - lm[P_CHIN].x) * W, upy = (lm[P_CHIN].y - lm[P_FOREHEAD].y) * H;
    const ang = Math.atan2(upx, upy) * 180 / Math.PI;      // 0 — лицо ровно, +90 — макушка вправо
    if (Math.abs(ang) < 50) {
      rotOff = 0;
      if (!rotKnown) { localStorage.setItem(ROT_KEY, String(rotDeg)); rotKnown = true; }
      return;
    }
    rotOff += dt;
    if (rotOff > (rotKnown ? 2.5 : 0.5)) setRot((((rotDeg - Math.round(ang / 90) * 90) % 360) + 360) % 360, true);
  }
  // лица не видно (например, камеру перевесили вверх ногами): раз в секунду тихо пробуем
  // другие повороты на скрытом холсте; картинка на стриме при этом не дёргается
  const probe = document.createElement('canvas'), pctx = probe.getContext('2d', { alpha: false });
  function searchRotation(dt, now) {
    if (rotMode !== 'auto') return;
    rotLost += dt;
    if (rotLost < (rotKnown ? 2 : 0.5)) return;
    rotLost = 0;
    rotTries = rotTries % 3 + 1;
    const deg = (rotDeg + rotTries * 90) % 360, [w, h] = rotSize(deg);
    probe.width = w; probe.height = h;
    drawRotated(pctx, deg, w, h);
    let lm;
    try { lm = landmarker.detectForVideo(probe, (lastTs = Math.max(now, lastTs + 1)))?.faceLandmarks?.[0]; } catch (e) { return; }
    if (!lm) return;
    const ang = Math.atan2((lm[P_FOREHEAD].x - lm[P_CHIN].x) * w, (lm[P_CHIN].y - lm[P_FOREHEAD].y) * h) * 180 / Math.PI;
    if (Math.abs(ang) < 50) setRot(deg, true);
  }

  function detect(now, dt) {
    const ts = Math.max(now, lastTs + 1); lastTs = ts;
    const t0 = performance.now();
    let res;
    try { res = landmarker.detectForVideo(frameCanvas, ts); } catch (e) { return; }
    detMs += (performance.now() - t0 - detMs) * 0.1;
    const lm = res.faceLandmarks?.[0];
    if (!lm) { searchRotation(dt, now); pts = pts && presence > 0.01 ? pts : null; blend = null; return 'lost'; }
    rotLost = 0;
    const before = rotDeg;
    checkRotation(lm, dt);
    if (rotDeg !== before) return 'lost';
    for (let i = 0; i < lm.length && i < 478; i++) {
      raw[i * 3] = (MIRROR ? 1 - lm[i].x : lm[i].x) * W;
      raw[i * 3 + 1] = -lm[i].y * H;
      raw[i * 3 + 2] = -lm[i].z * W;
    }
    pts = filt.filter(raw, (now - (detect.prev || now)) / 1000);
    detect.prev = now;
    const cats = res.faceBlendshapes?.[0]?.categories;
    if (cats) { blend = blend || {}; for (const c of cats) blend[c.categoryName] = c.score; }
    return 'ok';
  }

  function frame(now) {
    const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
    if (dt > 0) fps += (1 / dt - fps) * 0.1;
    if (!drawFrame()) return;
    const st = detect(now, dt);
    window.masks._onFrame?.(st, raw, pts, source_?.currentTime);   // для замеров отставания (см. docs/MASKS.md)
    presence += ((st === 'ok' ? 1 : 0) - presence) * Math.min(1, dt * (st === 'ok' ? 10 : 4));

    // смена маски: старая гаснет, новая проявляется
    if (cur !== want) { fade -= dt / 0.25; if (fade <= 0) { fade = 0; cur = want; } }
    else fade = Math.min(1, fade + dt / 0.35);
    const m = MASKS[cur], a = fade * presence;

    // фон: выбранный в панели + свой фон маски (проявляется вместе с маской, лицо для него не нужно)
    const gMode = bgModeOf(view.bg), mMode = m.bg ? bgModeOf(m.bg) : 'none';
    const mMix = mMode !== 'none' ? fade : 0;
    bgU.gMode.value = BG_MODES[gMode]; bgU.mMode.value = BG_MODES[mMode]; bgU.mMix.value = mMix;
    bgU.time.value = now / 1000;
    if (gMode !== 'none' || mMix > 0) {
      loadSegmenter();
      if (segmenter) segment(now);
      if (gMode === 'blur' || (mMode === 'blur' && mMix > 0)) blurFrame();
      const url = gMode === 'image' ? view.bg : mMode === 'image' ? m.bg : '';
      if (url) useBgImage(url);
      if (bgU.bgImg.value) {
        const fa = W / H;
        bgU.imgScale.value.set(fa > bgImgAspect ? 1 : fa / bgImgAspect, fa > bgImgAspect ? bgImgAspect / fa : 1);
      }
    }

    if (pts) {
      // куда смотрит лицо: нормаль и угол поворота от камеры (0° — анфас, 90° — профиль)
      A.set(pts[P_EAR_B * 3], pts[P_EAR_B * 3 + 1], pts[P_EAR_B * 3 + 2]).sub(pt(P_EAR_A));
      const faceW = A.length();
      B.set(pts[P_FOREHEAD * 3], pts[P_FOREHEAD * 3 + 1], pts[P_FOREHEAD * 3 + 2]).sub(pt(P_CHIN));
      const n = A.clone().cross(B).normalize(); if (n.z < 0) n.negate();
      const yaw = Math.acos(Math.min(1, n.z)) * 180 / Math.PI;
      // почти профиль: трекинг там уже угадывает, маска плавно гаснет, а не ломается
      const turn = 1 - THREE.MathUtils.smoothstep(yaw, 74, 88);

      // точка сетки -> координаты текстуры камеры (0..1)
      const toUv = (i, out) => {
        const x = pts[i * 3] / W, y = -pts[i * 3 + 1] / H;
        return out.set(MIRROR ? 1 - x : x, 1 - y);
      };
      // большие глаза
      const k = (m.warp || 0) * a * turn;
      bgU.strength.value = k;
      if (k > 0.001 && pts.length >= 478 * 3) {
        toUv(IRIS_A, bgU.eye0.value); toUv(IRIS_B, bgU.eye1.value);
        const ew = Math.hypot(pts[33 * 3] - pts[133 * 3], pts[33 * 3 + 1] - pts[133 * 3 + 1]);
        bgU.eyeR.value = ew * 1.7;
      }
      // деформация лица или рта
      const fw = m.face, mw = m.mouthWarp || 0;
      const fk = (fw ? fw.k : mw) * a * turn;
      bgU.fmode.value = fw ? fw.mode : mw ? 1 : 0;
      bgU.fk.value = fk;
      if (Math.abs(fk) > 0.001) {
        const ea = toUv(P_EAR_A, new THREE.Vector2()), eb = toUv(P_EAR_B, new THREE.Vector2());
        const top = toUv(P_FOREHEAD, new THREE.Vector2()), bot = toUv(P_CHIN, new THREE.Vector2());
        const px = v => v.multiply(bgU.size.value);
        const across = px(eb.clone().sub(ea)), along = px(top.clone().sub(bot));
        const halfH = along.length() / 2, halfW = Math.max(across.length() / 2, halfH * 0.7);
        bgU.fu.value.copy(across).normalize();
        if (fw && fw.mode === 4) {
          // ось fv = вверх по лицу (низ лица отличается от верха), центр у носа; то же в координатах точек — для warpFatPts
          bgU.fu.value.set(along.y, -along.x).normalize();
          toUv(P_NOSE, bgU.fc.value);
          bgU.fr.value.set(halfW * fw.rx, halfH * fw.ry);
          const ux = pts[P_FOREHEAD * 3] - pts[P_CHIN * 3], uy = pts[P_FOREHEAD * 3 + 1] - pts[P_CHIN * 3 + 1], ul = Math.hypot(ux, uy) || 1;
          Object.assign(fatW, { cx: pts[P_NOSE * 3], cy: pts[P_NOSE * 3 + 1], ux: ux / ul, uy: uy / ul, rx: halfW * fw.rx, ry: halfH * fw.ry });
        } else if (fw && fw.mode === 3) {
          // центр черт лица: среднее глаз и рта (около носа)
          const e1 = toUv(33, new THREE.Vector2()), e2 = toUv(263, new THREE.Vector2()), mo = toUv(13, new THREE.Vector2());
          bgU.fc.value.copy(e1).add(e2).add(mo).multiplyScalar(1 / 3);
          bgU.fr.value.set(halfW * fw.rx, halfH * fw.ry);
        } else if (fw && fw.at === 'mouth') {
          const lu = toUv(13, new THREE.Vector2()), ll = toUv(14, new THREE.Vector2());
          bgU.fc.value.copy(lu).add(ll).multiplyScalar(0.5);
          bgU.fr.value.set(halfW * fw.rx, halfH * fw.ry);
        } else if (fw) {
          bgU.fc.value.copy(top).add(bot).multiplyScalar(0.5);
          bgU.fr.value.set(halfW * fw.rx, halfH * fw.ry);
        } else {
          const ma = toUv(P_MOUTH_A, new THREE.Vector2()), mb = toUv(P_MOUTH_B, new THREE.Vector2());
          const lu = toUv(13, new THREE.Vector2()), ll = toUv(14, new THREE.Vector2());
          bgU.fc.value.copy(lu).add(ll).multiplyScalar(0.5);
          const r = Math.max(px(mb.sub(ma)).length() * 0.95, halfW * 0.55);
          bgU.fr.value.set(r, r);
        }
      }
      // белёсые глаза: гаснут, когда глаза закрыты (иначе пятно на веке)
      const milk = (m.milk || 0) * a * turn;
      bgU.milk.value = 0;
      if (milk > 0.001 && pts.length >= 478 * 3) {
        const d = (i, j) => Math.hypot(pts[i * 3] - pts[j * 3], pts[i * 3 + 1] - pts[j * 3 + 1]);
        const open = Math.min(d(159, 145) / d(33, 133), d(386, 374) / d(263, 362));
        bgU.milk.value = milk * THREE.MathUtils.smoothstep(open, 0.13, 0.22);
        if (k <= 0.001) { toUv(IRIS_A, bgU.eye0.value); toUv(IRIS_B, bgU.eye1.value); bgU.eyeR.value = d(33, 133) * 1.7; }
      }
      // «Мясник»: грим, лицо-преграда и 3D ставятся на искажённое лицо (точки сдвинуты так же, как картинка)
      const rawPts = pts;
      if (fw && fw.mode === 4 && Math.abs(fk) > 0.001) pts = warpFatPts(pts, fk);

      // грим
      face.visible = !!m.paint && a * turn > 0.001;
      hole.visible = face.visible;
      mouthCover.visible = face.visible && m.mouth === 'cover';
      faceOcc.visible = !!m.faceOcc && a * turn > 0.001;
      if (face.visible || faceOcc.visible) {
        pos.set(pts.subarray(0, N_MESH * 3));
        for (let i = 0; i < N_MESH; i++) { srcXY[i * 2] = rawPts[i * 3]; srcXY[i * 2 + 1] = rawPts[i * 3 + 1]; }
        geo.attributes.src.needsUpdate = true;
        geo.attributes.position.needsUpdate = true;
        geo.computeVertexNormals();
        faceOcc.position.z = faceW * (m.faceOcc === 'surface' ? -0.015 : 0.3);
        faceOcc.geometry = m.faceOcc === 'surface' ? occSurf : occGeo;
      }
      if (face.visible) {
        const nz = geo.attributes.normal.array;
        let sz = 0; for (let i = 2; i < nz.length; i += 3) sz += nz[i];
        paintU.nsign.value = sz >= 0 ? 1 : -1;
        paintU.paint.value = paints[m.paint];
        paintU.alpha.value = a * turn;
        // дырка рта по живому контуру губ
        let cx = 0, cy = 0;
        LIPS_IN.forEach((li, k) => {
          const x = pts[li * 3], y = pts[li * 3 + 1];
          holePos[(k + 1) * 3] = x; holePos[(k + 1) * 3 + 1] = y; holePos[(k + 1) * 3 + 2] = HOLE_Z;
          cx += x / LIPS_IN.length; cy += y / LIPS_IN.length;
        });
        holePos[0] = cx; holePos[1] = cy; holePos[2] = HOLE_Z;
        holeGeo.attributes.position.needsUpdate = true;
        if (mouthCover.visible) {
          // центр — на уровне самой выступающей точки губ: сетка лица (и лицо-преграда) натянута поперёк рта и не должна закрыть заглушку
          let cz = -1e9;
          LIPS_IN.forEach((li, k) => {
            coverPos.set([pts[li * 3], pts[li * 3 + 1], pts[li * 3 + 2]], (k + 1) * 3);
            cz = Math.max(cz, pts[li * 3 + 2]);
          });
          coverPos.set([cx, cy, cz], 0);
          coverGeo.attributes.position.needsUpdate = true;
          mouthCover.material.opacity = a * turn;
          if (mouthCover.material.transparent !== a * turn < 0.999) { mouthCover.material.transparent = a * turn < 0.999; mouthCover.material.needsUpdate = true; }
          mouthCover.material.color.set(m.mouthColor ?? 0xe2dfda);
        }
      }
      // нос
      nose.visible = !!m.nose && a * turn > 0.001;
      if (nose.visible) {
        const r = faceW * 0.1 * (m.noseSize || 1), an = a * turn;
        const pop = 1 + 0.25 * Math.sin(Math.min(1, a) * Math.PI);    // лёгкий «чпок» при появлении
        nose.position.copy(pt(P_NOSE)).addScaledVector(n, Math.min(r * 0.35, faceW * 0.04));
        // noseShape — растяжение носа (ширина, высота, вылет); noseColor — цвет кожи вместо красного, темнее в тёмной комнате
        const ns = m.noseShape || [1, 0.93, 0.95];
        nose.scale.set(r * an * pop * ns[0], r * an * pop * ns[1], r * an * pop * ns[2]);
        nose.material.color.set(m.noseColor ?? 0xd3122a);
        nose.material.clearcoat = m.noseColor ? 0.1 : 1; nose.material.roughness = m.noseColor ? 0.55 : 0.3;
        nose.material.opacity = Math.min(1, an * 2);
      }
      // 3D на голове
      const pr = m.props && props[m.props], ap = a * turn;
      headG.visible = !!pr && ap > 0.001;
      if (headG.visible) {
        // оси головы по ушам и линии лба-подбородка
        hX.copy(A).normalize();
        hY.copy(B).addScaledVector(hX, -B.dot(hX)).normalize();
        hZ.crossVectors(hX, hY);
        if (hZ.z < 0) { hX.negate(); hZ.negate(); }
        hMid.set((pts[P_EAR_A * 3] + pts[P_EAR_B * 3]) / 2, (pts[P_EAR_A * 3 + 1] + pts[P_EAR_B * 3 + 1]) / 2, (pts[P_EAR_A * 3 + 2] + pts[P_EAR_B * 3 + 2]) / 2);
        headG.position.copy(hMid);
        headG.quaternion.setFromRotationMatrix(hM.makeBasis(hX, hY, hZ));
        headG.scale.setScalar(faceW);
        // точка лица в осях головы
        const loc = i => { pt(i).sub(hMid); return L.set(V.dot(hX), V.dot(hY), V.dot(hZ)).divideScalar(faceW); };
        for (const [id, g] of Object.entries(props)) g.visible = g === pr;
        occluder.visible = !pr.userData.noOcc;
        const ease = 1 - Math.pow(1 - Math.min(1, ap), 3);
        setOpacity(pr, Math.min(1, ap * 2));
        const top = loc(P_FOREHEAD).clone();
        // шапки (сам набор или его части с userData.hat) падают сверху и садятся на лоб, чуть сдвинуты назад
        for (const o of pr.userData.hat ? [pr] : pr.children) {
          const hat = o.userData.hat; if (!hat) continue;
          // front — насколько околыш выступает вперёд от центра шапки: шапка не уходит за лоб и брови,
          // иначе грим лица (он ближе к камере) рисуется поверх околыша и козырька
          let hz = top.z + hat.z;
          if (hat.front) { let fz = -1e9; for (const i of BROW_PTS) fz = Math.max(fz, loc(i).z); hz = Math.max(hz, fz + 0.02 - hat.front); }
          o.position.set(0, top.y + hat.y + (1 - ease) * 0.9, hz);
          o.rotation.set(hat.rx, 0, hat.rz);
        }
        if (pr.userData.mustache) {
          // усы под носом, закрывают верхнюю губу и ходят вместе с ней
          const sn = loc(2).clone(), ul = loc(0);
          pr.userData.mustache.position.set(sn.x * 0.35 + ul.x * 0.65, sn.y * 0.35 + ul.y * 0.65 - 0.015, Math.max(sn.z, ul.z) + 0.03);
          pr.userData.mustache.scale.set(ease, ease, ease);
        }
        if (pr.userData.pom) {
          // помпон катается по верху шапки: тянет «вниз» при наклоне головы и по инерции при рывках, держит нитка
          const pm = pr.userData.pom, sd = Math.min(Math.max(dt, 1 / 120), 1 / 20);
          qInv.copy(headG.quaternion).invert();
          G3.set(0, -1, 0).applyQuaternion(qInv);
          hv.copy(hMid).sub(prevMid).divideScalar(faceW * sd);
          if (!pm.started) { pm.started = true; hvPrev.copy(hv); }
          ha.copy(hv).sub(hvPrev).divideScalar(sd).clampLength(0, 60).applyQuaternion(qInv);
          hvPrev.copy(hv);
          const ax = G3.x * 80 - ha.x * 1.2 - pm.x * 3 - pm.vx * 1.4;
          const az = G3.z * 80 - ha.z * 1.2 - pm.z * 3 - pm.vz * 1.4;
          pm.vx += ax * sd; pm.vz += az * sd;
          const ox = pm.x, oz = pm.z;
          pm.x += pm.vx * sd; pm.z += pm.vz * sd;
          const d = Math.hypot(pm.x, pm.z);
          if (d > pm.len) {
            const nx = pm.x / d, nz = pm.z / d, vr = pm.vx * nx + pm.vz * nz;
            pm.x = nx * pm.len; pm.z = nz * pm.len;
            if (vr > 0) { pm.vx -= vr * nx; pm.vz -= vr * nz; }
          }
          pm.mesh.position.set(pm.x, pm.top + pm.r * 0.92, pm.z);
          // катится, а не скользит
          const mx = pm.x - ox, mz = pm.z - oz, ml = Math.hypot(mx, mz);
          if (ml > 1e-5) pm.mesh.quaternion.premultiply(qRoll.setFromAxisAngle(G3.set(mz / ml, 0, -mx / ml), ml / pm.r));
          // нитка от центра верха до помпона
          const sl = Math.hypot(pm.x, pm.z);
          pm.string.visible = sl > 0.02;
          pm.string.position.set(pm.x / 2, pm.top + 0.006, pm.z / 2);
          pm.string.scale.set(Math.max(sl - pm.r * 0.5, 0.001), 1, 1);
          pm.string.rotation.set(0, Math.atan2(-pm.z, pm.x), 0);
        }
        // живые глаза и рот стримера на предмете (Плакса-куб): F.eyes — две плашки, F.mouth — одна
        const liveFace = F => {
          // живые глаза и рот: кусок кадра вокруг них, в осях лица (наклон головы не перекашивает)
          const ux = hX.x, uy = hX.y, ul2 = Math.hypot(ux, uy) || 1, vx2 = hY.x, vy2 = hY.y, vl2 = Math.hypot(vx2, vy2) || 1;
          const setPatch = (p, cx, cy, hw, hh) => {
            const a = p.geometry.attributes.camUv, P = p.geometry.attributes.position;
            for (let i = 0; i < 4; i++) {
              const sx = P.getX(i) * 2, sy = P.getY(i) * 2;
              const X = cx + (ux / ul2) * sx * hw + (vx2 / vl2) * sy * hh, Y = cy + (uy / ul2) * sx * hw + (vy2 / vl2) * sy * hh;
              a.setXY(i, MIRROR ? 1 - X / W : X / W, 1 + Y / H);
            }
            a.needsUpdate = true;
            p.scale.set(p.userData.w, p.userData.w * hh / hw, 1);
            p.material.uniforms.cam.value = camTex;
            p.material.uniforms.alpha.value = Math.min(1, ap * 2);
          };
          const mid = (i, j, out) => out.set((pts[i * 3] + pts[j * 3]) / 2, (pts[i * 3 + 1] + pts[j * 3 + 1]) / 2, 0);
          const dist = (i, j) => Math.hypot(pts[i * 3] - pts[j * 3], pts[i * 3 + 1] - pts[j * 3 + 1]);
          // глаз A (33–133) и глаз B (263–362): какой левее на экране, тот на левой плашке
          const eA = mid(33, 133, new THREE.Vector3()), eB = mid(263, 362, new THREE.Vector3());
          const [eL, eR, wL, wR] = eA.x < eB.x ? [eA, eB, dist(33, 133), dist(263, 362)] : [eB, eA, dist(263, 362), dist(33, 133)];
          setPatch(F.eyes[0], eL.x, eL.y, wL * 0.95, wL * 0.62);
          setPatch(F.eyes[1], eR.x, eR.y, wR * 0.95, wR * 0.62);
          const mw = dist(61, 291), mc = mid(0, 17, new THREE.Vector3());
          setPatch(F.mouth, mc.x, mc.y, mw * 0.72, Math.max(mw * 0.32, dist(0, 17) * 0.68));
        };
        if (m.props === 'cat') {
          // ушки торчат на макушке, чуть врозь; при появлении вырастают
          for (const e of pr.userData.ears) {
            const s = e.userData.side;
            e.position.set(s * 0.27, top.y + 0.2, top.z - 0.4);
            e.rotation.set(0.05, s * 0.3, -s * 0.3);
            e.scale.set(ease, ease, ease);
          }
          const nl = loc(P_NOSE).clone(), ma = loc(P_MOUTH_A).clone(), mb = loc(P_MOUTH_B).clone();
          pr.userData.nose.position.set(nl.x, nl.y + 0.005, nl.z + 0.03);
          pr.userData.nose.scale.set(0.085 * ease, 0.06 * ease, 0.05 * ease);
          for (const w of pr.userData.whiskers) {
            const s = w.userData.side, mc = (ma.x * s > mb.x * s) ? ma : mb;
            w.position.set(nl.x + (mc.x - nl.x) * 0.5 + s * 0.05, nl.y + (mc.y - nl.y) * 0.45, nl.z + (mc.z - nl.z) * 0.5 + 0.02);
            w.scale.setScalar(ease);
          }
        } else if (m.props === 'snowman') {
          const sm = pr.userData.snowman, t = now / 1000, sd = Math.min(Math.max(dt, 1 / 120), 1 / 20), R = SNOW_R;
          // ком вокруг головы: передний край чуть перед носом, центр на уровне глаз
          const nl = loc(P_NOSE).z;
          pr.position.set(0, top.y - 0.5, nl + 0.06 - R);
          pr.scale.setScalar(0.3 + 0.7 * ease);
          // рот: 1 — говорит, 2 — широко открыт (ведро подпрыгивает)
          const mo = mouthOpen(faceW);
          const lvl = mo > (sm.lvl === 2 ? 0.1 : 0.13) ? 2 : mo > (sm.lvl >= 1 ? 0.035 : 0.05) ? 1 : 0;
          if (lvl === 2 && sm.lvl !== 2) sm.hopV = 2.2;
          sm.lvl = lvl;
          sm.rig ??= createFaceRig({ nv, mirror: MIRROR, flipX: NV_FLIP_X, flipSide: NV_FLIP_SIDE, blink: 'auto' });
          const fs = sm.rig.update({ blend, open: mpMouth(faceW), mouth: window.masks._mouth ?? null, t, dt, browsUp: lvl === 2 ? 1 : 0 });
          // точка на поверхности кома по координатам «лица» (x вправо, y вверх), d — насколько выступает
          const onBall = (o, x, y, d = 0) => { const z = Math.sqrt(Math.max(0.01, R * R - x * x - y * y)); const k = (R + d) / R; o.position.set(x * k, y * k, z * k); o.quaternion.setFromUnitVectors(SN_Z, SN_N.set(x, y, z).normalize()); };
          // глаза-угольки: моргают (сплющиваются), смотрят по взгляду
          const lx = fs.lookX * 0.035, ly = -fs.lookY * 0.03;
          sm.eyes.forEach((e, k) => {
            const sx = k ? 1 : -1, bl = k ? (fs.blinkB ?? fs.blink) : (fs.blinkA ?? fs.blink);
            onBall(e, sx * 0.27 + lx, 0.2 + ly, 0.01);
            e.scale.set(1, Math.max(0.12, 1 - bl * 0.9), 1);
          });
          // брови-веточки: вверх, нахмурены (внутренний конец вниз), домиком
          sm.brows.forEach((b, k) => {
            const sx = k ? 1 : -1, A = k ? 'B' : 'A';
            const up = fs['browUp' + A] || 0, dn = fs['browDn' + A] || 0, inn = fs['browIn' + A] || 0;
            onBall(b, sx * 0.29, 0.38 + up * 0.1 - dn * 0.04, 0.01);
            b.rotateZ(-sx * (-0.08 + dn * 0.45 - inn * 0.4));
            b.scale.set(sx, 1, 1);
          });
          // рот из угольков: 7 по нижней дуге (улыбка или грусть; открыл рот — дуга уходит вниз),
          // 2 сверху появляются только при открытом рте
          const w = 0.3 + 0.07 * (fs.smile || 0) - 0.1 * (fs.round || 0) - 0.08 * (fs.pucker || 0);
          const jaw = THREE.MathUtils.clamp(((fs.jaw || 0) - 0.12) / 0.7, 0, 1), y0 = -0.29, sx0 = (fs.side || 0) * 0.04;
          const curve = 0.06 + 0.07 * (fs.smile || 0) - 0.12 * (fs.frown || 0) + jaw * 0.2;
          sm.mouth.forEach((p, i) => {
            if (i < 7) {
              const tt = i / 6 * 2 - 1;
              onBall(p, tt * w + sx0, y0 - curve * (1 - tt * tt) + 0.03, 0.005);
              p.scale.setScalar(1);
            } else {
              const sx = i === 7 ? -1 : 1;
              onBall(p, sx * w * 0.32 + sx0, y0 + 0.05 + jaw * 0.03, 0.005);
              p.scale.setScalar(Math.min(1, jaw * 2.5) + 0.001);
            }
          });
          // морковка из середины, чуть вниз и вбок (прямо на камеру видна только кружком)
          onBall(sm.carrot, 0, 0.02, -0.03);
          sm.carrot.rotation.set(0.32, 0.22, 0);
          sm.carrot.scale.setScalar(ease);
          // ведро на макушке набок, подпрыгивает на широко открытый рот
          sm.hopV -= sd * 14; sm.hop = Math.max(0, sm.hop + sm.hopV * sd); if (sm.hop === 0 && sm.hopV < 0) sm.hopV = 0;
          sm.bucket.position.set(0.1, R * 0.8 + sm.hop + (1 - ease) * 0.9, -0.05);
          sm.bucket.rotation.set(-0.12, 0, -0.22 - sm.hop * 0.6);
          // ручка и конец шарфа болтаются от наклонов и рывков головы
          const roll = Math.atan2(hX.y, hX.x), vx = (hMid.x - prevMid.x) / faceW / sd;
          const hAcc = (-roll * 0.6 - sm.hAng) * 40 - sm.hVel * 3 + THREE.MathUtils.clamp(-vx, -6, 6) * 4;
          sm.hVel += hAcc * sd; sm.hAng = THREE.MathUtils.clamp(sm.hAng + sm.hVel * sd, -0.5, 0.5);
          sm.handle.rotation.set(-2.15, sm.hAng, 0);
          const tAcc = (-roll - sm.tailA) * 30 - sm.tailV * 2.5 + THREE.MathUtils.clamp(-vx, -6, 6) * 3;
          sm.tailV += tAcc * sd; sm.tailA = THREE.MathUtils.clamp(sm.tailA + sm.tailV * sd, -0.8, 0.8);
          sm.tail.rotation.set(0.25, 0, 0.12 + sm.tailA);
          // снег падает, покачиваясь; сверху снова
          for (const f of sm.flakes) {
            f.y -= f.v * sd; if (f.y < -1.6) { f.y = 1.8; f.x = (Math.random() - 0.5) * 3.4; }
            f.m.position.set(f.x + Math.sin(t * 1.3 + f.ph) * 0.08, f.y, f.z);
            f.m.scale.setScalar(f.r);
            f.m.material.opacity = Math.min(1, ap * 2) * 0.9;
          }
        } else if (m.props === 'badsnowman') {
          const sm = pr.userData.badsnowman, sd = Math.min(Math.max(dt, 1 / 120), 1 / 20);
          const roll = Math.atan2(hX.y, hX.x), vx = (hMid.x - prevMid.x) / faceW / sd, vy = (hMid.y - prevMid.y) / faceW / sd;
          // ручка ведра лежит на передней стенке и болтается вбок от наклонов и рывков головы
          const hAcc = (-roll * 0.6 - sm.hAng) * 40 - sm.hVel * 3 + THREE.MathUtils.clamp(-vx, -6, 6) * 4;
          sm.hVel += hAcc * sd; sm.hAng = THREE.MathUtils.clamp(sm.hAng + sm.hVel * sd, -0.5, 0.5);
          sm.handle.rotation.set(-2.15, sm.hAng, 0);
          // морковка из кончика носа, пружинит от кивков
          const cAcc = -sm.cAng * 90 - sm.cVel * 6 + THREE.MathUtils.clamp(vy, -6, 6) * 3;
          sm.cVel += cAcc * sd; sm.cAng = THREE.MathUtils.clamp(sm.cAng + sm.cVel * sd, -0.25, 0.25);
          const nl = loc(P_NOSE);
          // надета на кончик носа: основание шире носа и сидит глубже, смотрит туда же, куда нос
          sm.carrot.position.set(nl.x, nl.y - 0.01, nl.z - 0.09);
          sm.carrot.rotation.set(0.12 + sm.cAng, 0, 0);
          sm.carrot.scale.set(ease, ease, ease * (0.2 + 0.8 * ease));
        } else if (m.props === 'afro') {
          // кудри появляются «пуфом» из-за головы
          pr.position.set(0, top.y - 0.2, top.z - 0.78);
          pr.scale.setScalar(0.6 + 0.4 * ease);
        } else if (m.props === 'dog') {
          const sd = Math.max(dt, 1 / 120);
          // уши висят вниз даже при наклоне головы и качаются от движения
          const roll = Math.atan2(hX.y, hX.x);
          const vx = (hMid.x - prevMid.x) / faceW / sd;
          const acc = -earAng * 60 - earVel * 7 + THREE.MathUtils.clamp(-vx, -6, 6) * 4;
          earVel += acc * sd; earAng = THREE.MathUtils.clamp(earAng + earVel * sd, -0.7, 0.7);
          for (const e of pr.userData.ears) {
            const s = e.userData.side;
            e.position.set(s * 0.5, top.y + 0.04, top.z - 0.3);
            e.rotation.set(0.12, s * 0.45, s * 0.42 * ease - roll * 0.8 + earAng);
            e.scale.setScalar(ease);
          }
          const nl = loc(P_NOSE);
          pr.userData.nose.position.set(nl.x, nl.y + 0.01, nl.z + 0.04);
          pr.userData.nose.scale.set(0.15 * ease, 0.1 * ease, 0.1 * ease);
        } else if (m.props === 'ghost') {
          const gh = pr.userData.ghost, t = now / 1000, sd = Math.max(dt, 1 / 120);
          // куб вокруг головы: передняя грань чуть перед носом, верх выше макушки; слегка покачивается в воздухе
          const nl = loc(P_NOSE).z;
          pr.position.set(0, top.y - 0.52 + Math.sin(t * 1.7) * 0.015, nl + 0.06 - gh.S / 2);
          pr.rotation.set(Math.sin(t * 1.3) * 0.02, 0, Math.sin(t * 1.1) * 0.025);
          pr.scale.setScalar(0.3 + 0.7 * ease);
          // рот куба по рту стримера
          // window.masks._mouth = 0.2 — проверка без камеры (рот «открыт»)
          const mo = mouthOpen(faceW);
          const lvl = mo > (gh.lvl === 2 ? 0.1 : 0.13) ? 2 : mo > (gh.lvl >= 1 ? 0.035 : 0.05) ? 1 : 0;
          gh.lvl = lvl;
          if (lvl === 0) gh.armed = true;
          liveFace(gh);
          // широко открыл рот — огненный шар летит в зрителя
          if (lvl === 2 && gh.armed && ease > 0.9 && t - gh.lastShot > 0.5 && fireballs.length < 4) {
            gh.armed = false; gh.lastShot = t;
            const fb = buildFireball();
            pr.updateWorldMatrix(true, false);
            gh.cube.localToWorld(fb.position.set(0, -0.21 * gh.S, gh.S / 2 + 0.05));
            fb.userData.v = hZ.clone().multiplyScalar(faceW * 1.6).add(FB_V.set(0, -faceW * 0.25, 0));
            fb.userData.t = 0; fb.userData.size = faceW;
            fb.renderOrder = 3;
            scene.add(fb); fireballs.push(fb);
          }
          // щупальца висят вниз при наклоне головы, отстают при движении и шевелятся сами
          const roll = Math.atan2(hX.y, hX.x);
          const vx = (hMid.x - prevMid.x) / faceW / sd;
          gh.sv += (-gh.sw * 40 - gh.sv * 6 + THREE.MathUtils.clamp(-vx, -6, 6) * 5) * sd;
          gh.sw = THREE.MathUtils.clamp(gh.sw + gh.sv * sd, -0.8, 0.8);
          for (const tn of gh.tentacles) {
            tn.root.rotation.set(Math.sin(t * 1.9 + tn.ph) * 0.12, 0, -roll * 0.85 + gh.sw);
            tn.segs.forEach((s, i) => {
              if (!i) return;
              s.rotation.set(Math.sin(t * 2.3 + tn.ph + i * 0.8) * 0.22, 0, Math.sin(t * 1.8 + tn.ph * 1.3 + i * 0.7) * 0.18 + gh.sw * 0.35);
            });
          }
        } else if (m.props === 'train') {
          const tr = pr.userData.train, t = now / 1000, sd = Math.min(Math.max(dt, 1 / 120), 1 / 20);
          // передний диск чуть перед носом, центр на уровне носа; паровоз чуть подпрыгивает, как на стыках рельсов
          const nl = loc(P_NOSE).z;
          pr.position.set(0, top.y - 0.55 + Math.abs(Math.sin(t * 6)) * 0.012, nl + 0.06);
          pr.rotation.set(0, 0, Math.sin(t * 3) * 0.01);
          pr.scale.setScalar(0.3 + 0.7 * ease);
          // рот: 1 — говорит (пыхтит чаще), 2 — широко открыт (гудок)
          const mo = mouthOpen(faceW);
          tr.lvl = mo > (tr.lvl === 2 ? 0.1 : 0.13) ? 2 : mo > (tr.lvl >= 1 ? 0.035 : 0.05) ? 1 : 0;
          // нарисованное лицо повторяет стримера: рот, улыбка, взгляд, брови (шаблон мимики — face-rig.js).
          // Моргает Томас сам: по трекеру в очках выходило и ложно, и мимо — стример решил убрать
          tr.rig ??= createFaceRig({ nv, mirror: MIRROR, flipX: NV_FLIP_X, flipSide: NV_FLIP_SIDE, blink: 'auto' });
          const fs = tr.rig.update({ blend, open: mpMouth(faceW), mouth: window.masks._mouth ?? null, t, dt, browsUp: tr.lvl === 2 ? 1 : 0 });
          // перерисовка лица не чаще 30 раз в секунду: мимика NVIDIA шумит и меняется почти каждый кадр
          if (t - (tr.drawnAt || 0) > 1 / 30 && tr.rig.changed()) { tr.drawnAt = t; drawTrainFace(tr.face, 512, fs); tr.faceTex.needsUpdate = true; }
          // колёса крутятся, быстрее когда говоришь
          tr.spin += sd * (2 + tr.lvl * 3);
          for (const w of tr.wheels) w.rotation.x = -tr.spin;
          // дым: клуб из трубы (говоришь — чаще), на гудок ещё и пар из свистка
          // v — скорость (x, y, z), grow — во сколько раз клуб вырастет к концу жизни
          const emit = (from, size, vx, vy, vz, grow, life) => {
            const pf = tr.puffs.find(q => q.age >= q.life); if (!pf) return;
            pf.age = 0; pf.life = life * (0.8 + Math.random() * 0.4); pf.r = size * (0.8 + Math.random() * 0.4); pf.grow = grow;
            pf.m.position.copy(from);
            pf.v.set(vx, vy, vz);
            pf.m.visible = true;
          };
          const rnd = k => (Math.random() - 0.5) * k;
          if (t >= tr.next) {
            emit(tr.funnel, 0.16, rnd(0.5), 1.1, -0.4 + rnd(0.3), 4, 1.8);
            tr.next = t + (tr.lvl === 0 ? 0.5 : 0.18);
          }
          // гудок: густой столб из трубы и облака пара снизу у колёс
          if (tr.lvl === 2 && ease > 0.9) {
            emit(tr.funnel, 0.2, rnd(0.6), 2.2, -0.2, 3.5, 1.3);
            for (const c of tr.cocks) emit(c, 0.18, Math.sign(c.x) * (0.9 + Math.random() * 0.6), 0.15 + Math.random() * 0.3, 0.3 + rnd(0.4), 5, 1.2);
          }
          for (const pf of tr.puffs) {
            if (pf.age >= pf.life) { pf.m.visible = false; continue; }
            pf.age += sd;
            const k = pf.age / pf.life;
            pf.m.position.addScaledVector(pf.v, sd);
            pf.v.multiplyScalar(1 - sd * 0.8);
            pf.m.scale.setScalar(pf.r * (1 + k * pf.grow) * ease);
            pf.m.material.opacity = Math.min(1, ap * 2) * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85) * 0.85;
          }
        }
        prevMid.copy(hMid);
      }
      pts = rawPts;
    } else { face.visible = hole.visible = nose.visible = mouthCover.visible = false; bgU.strength.value = 0; bgU.fk.value = 0; headG.visible = false; faceOcc.visible = false; }

    // огненные шары: летят на зрителя (растут), крутятся, в конце вспыхивают и гаснут
    for (let i = fireballs.length - 1; i >= 0; i--) {
      const fb = fireballs[i], u = fb.userData, LIFE = 1.1;
      u.t += dt;
      fb.position.addScaledVector(u.v, dt);
      const k = u.t / LIFE;
      fb.scale.setScalar(u.size * (0.22 + 1.1 * k * k + (k > 0.8 ? (k - 0.8) * 2.5 : 0)));
      fb.rotation.set(u.t * 3.1, u.t * 4.3, u.t * 1.7);
      const op = k > 0.75 ? Math.max(0, 1 - (k - 0.75) / 0.25) : 1;
      for (const mt of u.mats) mt.opacity = op;
      if (k >= 1) { scene.remove(fb); u.mats.forEach(mt => mt.dispose()); fb.children[0]?.geometry.dispose(); fireballs.splice(i, 1); }
    }

    applyCrop(dt);
    renderer.render(scene, camera);
    hud.face(nv.text(), nv.live() ? nv.exp : blend);
    hud.stat(fps, detMs, st, `${camMode()} · в работе ${W}×${H} · поворот ${rotDeg}°${rotMode === 'auto' ? ' (авто)' : ''}${segmenter && bgU.hasSeg.value && (gMode !== 'none' || mMix > 0) ? ` · фон ${segMs.toFixed(1)} мс` : ''}`);
  }

  // кадр по приходу нового кадра камеры, иначе по экрану
  if (source instanceof HTMLVideoElement && 'requestVideoFrameCallback' in source) {
    const tick = () => { frame(performance.now()); source.requestVideoFrameCallback(tick); };
    source.requestVideoFrameCallback(tick);
    // если камера встала (нет кадров), всё равно дорисовываем исчезновение маски
    setInterval(() => { if (performance.now() - lastFrame > 250) frame(performance.now()); }, 250);
  } else {
    // ошибка в одном кадре не должна останавливать страницу: кадр пропускается, цикл живёт
    let errAt = 0;
    const tick = now => {
      requestAnimationFrame(tick);
      try { frame(now); } catch (e) { if (now - errAt > 5000) { errAt = now; console.error('кадр:', e); } }
    };
    requestAnimationFrame(tick);
  }

  // ---------- клавиши и панель отладки ----------
  addEventListener('keydown', e => {
    if (e.target.closest?.('input')) return;
    const byKey = { 0: 'none', 1: 'clown', 2: 'eyes', 3: 'ball', 4: 'squish', 5: 'stretch', 6: 'mouth', 7: 'tiny', 8: 'santa', 9: 'dog' };
    if (byKey[e.key]) set(byKey[e.key]);
  });

  if (DEBUG) await hud.build(async id => {
    if (!(source instanceof HTMLVideoElement) || !source.srcObject) return;
    source.srcObject.getTracks().forEach(t => t.stop());
    source.srcObject = (await openCamera(id)).srcObject;
    await source.play();
  }, mode => {
    rotMode = mode;
    localStorage.setItem(ROT_MODE_KEY, mode);
    if (mode !== 'auto') setRot(+mode, false);
    else { rotOff = 0; rotLost = 0; }
    hud.url(obsUrl());
  }, rotMode, { view, ASPECTS, onChange() { saveView(); followT = null; hud.url(obsUrl()); } });
  hud.url(obsUrl());
  hud.sync = () => hud.mark(want, offAt);
  hud.sync();
}

// ---------- панель отладки (?debug) ----------
const hud = {
  el: document.getElementById('hud'),
  sync() {},
  mark(want, offAt) {
    if (!DEBUG) return;
    this.el.querySelectorAll('[data-mask]').forEach(b => b.classList.toggle('on', b.dataset.mask === want));
    this.offAt = offAt;
  },
  stat(fps, detMs, st, extra) {
    if (!DEBUG || !this.$stat) return;
    const now = performance.now();
    if (now - (this.t || 0) < 300) return; this.t = now;
    const left = this.offAt ? Math.max(0, Math.round((this.offAt - Date.now()) / 1000)) : 0;
    this.$stat.textContent = `${Math.round(fps)} к/с · трекинг ${detMs.toFixed(1)} мс · ${st === 'ok' ? 'лицо найдено' : 'лица нет'} · ${extra}${left ? ` · снимется через ${left} с` : ''}`;
  },
  // источник мимики и главные значения (0..1): видно, что трекер ловит моргание, рот, улыбку, взгляд, брови
  face(src, e) {
    if (!DEBUG || !this.$face) return;
    const now = performance.now();
    if (now - (this.tf || 0) < 100) return; this.tf = now;
    const g = n => (e && e[n]) || 0, f = v => v.toFixed(2);
    this.$src.textContent = src;
    this.$face.textContent = e ? `челюсть ${f(g('jawOpen'))} · губа ${f((g('mouthLowerDownLeft') + g('mouthLowerDownRight')) / 2)} · улыбка ${f((g('mouthSmileLeft') + g('mouthSmileRight')) / 2)}` +
      ` · взгляд ←${f(g('eyeLookInLeft') + g('eyeLookOutRight'))} →${f(g('eyeLookOutLeft') + g('eyeLookInRight'))} ↓${f((g('eyeLookDownLeft') + g('eyeLookDownRight')) / 2)}` +
      ` · брови L ${f((g('browInnerUpLeft') + g('browOuterUpLeft')) / 2)} R ${f((g('browInnerUpRight') + g('browOuterUpRight')) / 2)} · хмурые ${f((g('browDownLeft') + g('browDownRight')) / 2)}` +
      ` · «о» ${f(g('mouthFunnel'))} · «у» ${f(g('mouthPucker'))} · грусть ${f((g('mouthFrownLeft') + g('mouthFrownRight')) / 2)}` +
      ` · вбок ${f(g('mouthRight') - g('mouthLeft'))} · поджал ${f((g('mouthPressLeft') + g('mouthPressRight')) / 2)}` : 'лица нет';
  },
  url(u) { if (this.$url) this.$url.value = u; },
  size(w, h) { this.w = w; this.h = h; const s = this.el.querySelector("#hud-size"); if (s) s.textContent = `${w} × ${h}`; },
  async build(onCam, onRot, rotMode, fr) {
    const el = this.el; el.hidden = !HOVER ? false : true;
    if (HOVER) {
      el.classList.add('hud--obs');   // по центру и с отступом: края кадра в OBS часто обрезаны фильтром
      // В OBS мышь попадает на страницу только в окне «Взаимодействовать»: там панель и появляется.
      // Без мыши 4 секунды (и не над панелью) она прячется, на стриме её нет.
      let t = 0, over = false;
      const hideLater = ms => { clearTimeout(t); t = setTimeout(() => { if (!over) el.hidden = true; else hideLater(1500); }, ms); };
      const show = () => { el.hidden = false; hideLater(4000); };
      addEventListener('mousemove', show); addEventListener('pointerdown', show); addEventListener('keydown', show);
      el.addEventListener('mouseenter', () => { over = true; });
      el.addEventListener('mouseleave', () => { over = false; hideLater(2500); });
      document.addEventListener('mouseleave', () => { over = false; hideLater(800); });
    }
    const v = fr.view;
    const aspectNames = { cam: 'Как у камеры', '1:1': '1:1', '4:5': '4:5', '3:4': '3:4', '9:16': '9:16', '16:9': '16:9', '4:3': '4:3' };
    // Только кнопки: выпадающие списки в окне «Взаимодействовать» OBS не открываются
    const chips = (group, items, cur) => `<div class="hud__chips" data-group="${group}">${items.map(([val, t]) =>
      `<button data-chip="${val}"${val === cur ? ' class="on"' : ''}>${t}</button>`).join('')}</div>`;
    el.innerHTML = `
      <div class="hud__head"><span class="hud__title">Маски</span><button id="hud-more">Настройки</button><button id="hud-fold">Свернуть</button></div>
      <div class="hud__row hud__masks">${Object.entries(MASKS).map(([id, m]) => `<button data-mask="${id}">${m.title}</button>`).join('')}
        <button data-timed="clown">Клоун на 10 с</button></div>
      <div class="hud__line hud__bgline">Фон ${chips('bg', [['none', 'Как есть'], ['blur', 'Размытие'], ['clear', 'Прозрачный']]
        .concat(/^https?:/.test(v.bg) ? [[v.bg, 'Картинка']] : []), v.bg || 'none')}</div>
      <div class="hud__line"><b id="hud-src"></b> <button id="hud-calib">Нейтральное лицо</button></div>
      <div class="hud__line hud__face" id="hud-face"></div>
      <div class="hud__group">
        <div class="hud__title">Камера</div>
        <div id="hud-cams"></div>
        <div class="hud__line">Поворот ${chips('rot', [['auto', 'Авто'], ['0', '0°'], ['90', '90° по часовой'], ['180', '180°'], ['270', '90° против']], rotMode)}</div>
      </div>
      <div class="hud__group">
        <div class="hud__title">Кадр</div>
        <label class="hud__line">Приближение <input type="range" id="hud-zoom" min="1" max="3" step="0.05" value="${v.zoom}"><b id="hud-zoom-v"></b></label>
        <div class="hud__line">Пропорции ${chips('aspect', Object.keys(fr.ASPECTS).map(a => [a, aspectNames[a]]), v.aspect)}</div>
        <label class="hud__line"><input type="checkbox" id="hud-follow"${v.follow ? ' checked' : ''}> Следить за лицом</label>
        <label class="hud__line hud__pos">Влево-вправо <input type="range" id="hud-x" min="0" max="1" step="0.005" value="${v.x}"></label>
        <label class="hud__line hud__pos">Вверх-вниз <input type="range" id="hud-y" min="0" max="1" step="0.005" value="${v.y}"></label>
        <button id="hud-frame-reset">Весь кадр</button>
      </div>
      <div class="hud__group">
        <div class="hud__title">Ссылка для OBS</div>
        <div class="hud__row"><input id="hud-url" readonly><button id="hud-copy">Копировать</button></div>
        <div class="hud__line">Размер источника: <b id="hud-size"></b></div>
      </div>
      <div class="hud__stat" id="hud-stat"></div>`;
    this.$stat = el.querySelector('#hud-stat');
    this.$url = el.querySelector('#hud-url');
    this.$src = el.querySelector('#hud-src');
    this.$face = el.querySelector('#hud-face');
    if (this.w) this.size(this.w, this.h);
    const $ = id => el.querySelector('#hud-' + id);
    $('calib').onclick = async () => {
      const b = $('calib'); b.disabled = true; b.textContent = 'Сиди спокойно…';
      try { await window.masks.nvCalibrate(); b.textContent = 'Запомнил'; }
      catch (e) { b.textContent = 'Не вышло: ' + e.message; }
      setTimeout(() => { b.disabled = false; b.textContent = 'Нейтральное лицо'; }, 2500);
    };
    const pick = (group, val) => el.querySelectorAll(`[data-group="${group}"] [data-chip]`).forEach(b => b.classList.toggle('on', b.dataset.chip === val));
    const sync = () => {
      $('zoom-v').textContent = '×' + (+v.zoom).toFixed(2);
      el.querySelectorAll('.hud__pos').forEach(p => p.hidden = v.follow);
    };
    sync();
    // панель не загораживает кадр: настройки (камера, кадр, ссылка) скрыты, пока не нужны; «Свернуть» (или H) — одна шапка
    const HUD_KEY = 'masks.hud';
    let ui = { more: false, fold: false };
    try { Object.assign(ui, JSON.parse(localStorage.getItem(HUD_KEY))); } catch (e) {}
    const applyUi = () => {
      el.classList.toggle('hud--nomore', !ui.more); el.classList.toggle('hud--fold', ui.fold);
      $('more').classList.toggle('on', ui.more);
      $('fold').textContent = ui.fold ? 'Развернуть' : 'Свернуть';
      localStorage.setItem(HUD_KEY, JSON.stringify(ui));
    };
    applyUi();
    $('more').onclick = () => { ui.more = !ui.more; applyUi(); };
    $('fold').onclick = () => { ui.fold = !ui.fold; applyUi(); };
    addEventListener('keydown', e => { if ((e.key === 'h' || e.key === 'р' || e.key === 'H' || e.key === 'Р') && !e.target.closest?.('input')) { ui.fold = !ui.fold; applyUi(); } });
    $('zoom').oninput =() => { v.zoom = +$('zoom').value; sync(); fr.onChange(); };
    $('follow').onchange = () => { v.follow = $('follow').checked; sync(); fr.onChange(); };
    $('x').oninput = () => { v.x = +$('x').value; fr.onChange(); };
    $('y').oninput = () => { v.y = +$('y').value; fr.onChange(); };
    $('frame-reset').onclick = () => {
      Object.assign(v, { zoom: 1, aspect: 'cam', x: 0.5, y: 0.5, follow: false });
      $('zoom').value = 1; pick('aspect', 'cam'); $('follow').checked = false; $('x').value = 0.5; $('y').value = 0.5;
      sync(); fr.onChange();
    };
    $('copy').onclick = async () => {
      try { await navigator.clipboard.writeText(this.$url.value); $('copy').textContent = 'Скопировано'; }
      catch (e) { this.$url.select(); $('copy').textContent = 'Нажми Ctrl+C'; }
      setTimeout(() => { $('copy').textContent = 'Копировать'; }, 1500);
    };
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.mask) window.masks.set(b.dataset.mask);
      if (b.dataset.timed) window.masks.set(b.dataset.timed, 10);
      const group = b.dataset.chip !== undefined && b.parentElement.dataset.group;
      if (!group) return;
      pick(group, b.dataset.chip);
      if (group === 'rot') onRot(b.dataset.chip);
      else if (group === 'aspect') { v.aspect = b.dataset.chip; fr.onChange(); }
      else if (group === 'bg') { v.bg = b.dataset.chip; fr.onChange(); }
      else if (group === 'cam') onCam(b.dataset.chip);
    });
    try {
      const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      const curId = source_?.srcObject?.getVideoTracks?.()[0]?.getSettings().deviceId;
      // «Logitech StreamCam (046d:0893)» → «Logitech StreamCam»
      $('cams').innerHTML = cams.length
        ? chips('cam', cams.map((c, k) => [c.deviceId, esc((c.label || 'Камера ' + (k + 1)).replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, ''))]), curId)
        : '<span class="hud__stat">Камер нет</span>';
    } catch (e) { $('cams').hidden = true; }
  },
};

main().catch(err => {
  console.error(err);
  const t = String(err?.name || '') + ' ' + String(err?.message || err);
  const tech = ` (${t.trim()})`;
  if (/NotAllowed|Permission|nocam/i.test(t)) say('Нет доступа к камере. В OBS: запустить OBS с параметром --enable-media-stream. В браузере: разрешить камеру для страницы.' + tech);
  else if (/NotReadable|TrackStart|Could not start/i.test(t)) say('Камера занята другой программой. Выключи источник камеры в OBS или закрой программу, которая её держит.' + tech);
  else if (/NotFound|Overconstrained/i.test(t)) say('Камера не найдена.' + tech);
  else say('Не загрузилось: ' + (err?.message || err));
});

// Вебка с масками (masks.html). Прототип: трекинг MediaPipe Face Landmarker + рендер three.js.
// План и этапы: docs/MASKS.md
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js';
import { FaceLandmarker, FilesetResolver } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/vision_bundle.mjs';

const MP_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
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
};

// ---------- сообщения и отладка ----------
const $msg = document.getElementById('msg');
function say(text) { $msg.textContent = text; $msg.hidden = !text; }

// ---------- сглаживание дрожания: фильтр One Euro на все координаты ----------
class OneEuro {
  constructor(n, minCutoff = 1.6, beta = 0.015, dCutoff = 1.0) {
    Object.assign(this, { n, minCutoff, beta, dCutoff });
    this.x = new Float32Array(n); this.dx = new Float32Array(n); this.ready = false;
  }
  static alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(src, dt) {
    if (!this.ready || dt <= 0 || dt > 0.5) { this.x.set(src); this.dx.fill(0); this.ready = true; return this.x; }
    const ad = OneEuro.alpha(this.dCutoff, dt);
    for (let i = 0; i < this.n; i++) {
      const d = (src[i] - this.x[i]) / dt;
      const ed = this.dx[i] + ad * (d - this.dx[i]);
      this.dx[i] = ed;
      const a = OneEuro.alpha(this.minCutoff + this.beta * Math.abs(ed), dt);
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

// Язык: верх и низ — сетки по длине (v: 0 корень .. 1 кончик) и ширине (u: -1..1).
// Сверху продольная ложбинка, кончик круглый, язык загибается вниз и к камере, цвет темнее у корня.
function buildTongueGeo() {
  const NU = 28, NV = 36, L = 0.34, W = 0.16, T = 0.045, R = L / 0.9;
  const pos = [], col = [], idx = [];
  const cRoot = new THREE.Color(0xb23d4f), cTip = new THREE.Color(0xf4909e), cGroove = new THREE.Color(0x9c2f42), c = new THREE.Color();
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let j = 0; j <= NV; j++) {
      const v = j / NV, th = v * L / R;
      const tipR = v > 0.68 ? Math.sqrt(Math.max(0, 1 - ((v - 0.68) / 0.32) ** 2)) : 1;
      const w = W * (0.82 + 0.18 * Math.sin(Math.min(v / 0.68, 1) * Math.PI / 2)) * tipR;
      // середина языка на дуге и нормаль к ней
      const cy = -R * Math.sin(th), cz = R * (1 - Math.cos(th)), ny = Math.sin(th), nz = Math.cos(th);
      for (let i = 0; i <= NU; i++) {
        const u = i / NU * 2 - 1;
        const bulge = Math.sqrt(Math.max(0, 1 - u * u)) * Math.sqrt(tipR);
        const g = side > 0 ? 0.45 * Math.exp(-((u / 0.2) ** 2)) * (1 - v * 0.6) : 0;
        const t = side * T * bulge * (1 - g);
        pos.push(u * w, cy + ny * t, cz + nz * t);
        c.copy(cRoot).lerp(cTip, THREE.MathUtils.smoothstep(v, 0, 0.6)).lerp(cGroove, g * 1.1);
        if (side < 0) c.multiplyScalar(0.85);
        col.push(c.r, c.g, c.b);
      }
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      const a = base + j * (NU + 1) + i, b = a + NU + 1;
      if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function buildDog() {
  const g = new THREE.Group(), brown = furMat(0x7b4b2a), pink = furMat(0xd8998c);
  // висячие уши: ось вращения сверху, чтобы болтались
  g.userData.ears = [-1, 1].map(side => {
    const pivot = new THREE.Group();
    // ухо — сплюснутая капля: уже у основания, шире к низу
    const geo = fluffy(new THREE.SphereGeometry(1, 32, 24), 0.04);
    const ep = geo.attributes.position;
    for (let i = 0; i < ep.count; i++) { const k = 0.75 - 0.35 * ep.getY(i); ep.setX(i, ep.getX(i) * k); ep.setZ(i, ep.getZ(i) * k); }
    geo.computeVertexNormals();
    const ear = new THREE.Mesh(geo, brown);
    ear.scale.set(0.22, 0.42, 0.08); ear.position.set(0, -0.36, 0);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), pink);
    inner.scale.set(0.1, 0.26, 0.03); inner.position.set(-side * 0.02, -0.38, -0.05);   // светлая изнанка видна при повороте
    pivot.add(ear, inner);
    pivot.userData.side = side;
    g.add(pivot);
    return pivot;
  });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28),
    new THREE.MeshPhysicalMaterial({ color: 0x141414, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 }));
  nose.scale.set(0.15, 0.1, 0.1);
  g.userData.nose = nose; g.add(nose);
  // язык: ось у нижней губы, вываливается, когда открыт рот
  const tongue = new THREE.Group();
  const tm = new THREE.Mesh(buildTongueGeo(), new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2, side: THREE.DoubleSide,
  }));
  tongue.add(tm);
  g.userData.tongue = tongue; g.add(tongue);
  return g;
}

// ---------- шейдеры ----------
// Фон: картинка камеры, с деформацией «большие глаза»
const BG_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BG_FRAG = `
uniform sampler2D cam; uniform vec2 size; uniform float mirror;
uniform vec2 eye0; uniform vec2 eye1; uniform float eyeR; uniform float strength;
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
void main(){
  vec2 uv = vUv;
  if (mirror > 0.5) uv.x = 1.0 - uv.x;
  if (fmode > 0.5 && abs(fk) > 0.001) uv = faceWarp(uv);
  if (strength > 0.001) { uv = bulge(uv, eye0, eyeR, strength); uv = bulge(uv, eye1, eyeR, strength); }
  gl_FragColor = vec4(texture2D(cam, uv).rgb, 1.0);
}`;
// Грим: текстура по UV лица, свет и тени берутся с камеры.
// Участки, которые смотрят от камеры (дальняя щека при повороте головы), плавно гаснут.
const PAINT_VERT = `
uniform float nsign;
varying vec2 vUv; varying vec2 vPos; varying float vFacing;
void main(){
  vUv = uv; vPos = position.xy; vFacing = normal.z * nsign;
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
    // ?srcrot=90 — изобразить камеру, повешенную боком (для проверки авто-поворота)
    const sr = +qs.get('srcrot');
    if (!sr) return img;
    const c = document.createElement('canvas'), x = c.getContext('2d');
    [c.width, c.height] = sr % 180 ? [img.naturalHeight, img.naturalWidth] : [img.naturalWidth, img.naturalHeight];
    x.translate(c.width / 2, c.height / 2); x.rotate(sr * Math.PI / 180);
    x.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    return c;
  }
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam');
  let video = await openCamera();
  const want = (qs.get('cam') || '').toLowerCase();
  if (want) {
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    const hit = cams.find(d => d.label.toLowerCase().includes(want));
    if (hit) { video.srcObject.getTracks().forEach(t => t.stop()); video = await openCamera(hit.deviceId); }
  }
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
    outputFaceBlendshapes: false, outputFacialTransformationMatrixes: false,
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
  const URL_KEYS = ['rotate', 'zoom', 'aspect', 'fx', 'fy', 'follow'];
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
    eye0: { value: new THREE.Vector2() }, eye1: { value: new THREE.Vector2() }, eyeR: { value: 1 }, strength: { value: 0 },
    fc: { value: new THREE.Vector2() }, fu: { value: new THREE.Vector2(1, 0) }, fr: { value: new THREE.Vector2(1, 1) },
    fmode: { value: 0 }, fk: { value: 0 },
  };
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({ uniforms: bgU, vertexShader: BG_VERT, fragmentShader: BG_FRAG, depthTest: false, depthWrite: false }));
  bg.renderOrder = -1;
  scene.add(bg);

  // сетка лица под грим
  const pos = new Float32Array(N_MESH * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(mesh.uv, 2));
  geo.setIndex(mesh.index);
  geo.computeVertexNormals();
  const paints = { clown: new THREE.CanvasTexture(paintClown(mesh.uv)) };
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
  hole.frustumCulled = false; hole.renderOrder = 0; hole.visible = false;
  scene.add(hole);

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
  const props = { santa: buildSanta(), dog: buildDog() };
  for (const g of Object.values(props)) {
    g.visible = false; headG.add(g);
    g.traverse(o => { if (o.material) { o.material.transparent = true; o.material.depthWrite = true; } });
  }
  const hX = new THREE.Vector3(), hY = new THREE.Vector3(), hZ = new THREE.Vector3(), hMid = new THREE.Vector3();
  const hM = new THREE.Matrix4(), L = new THREE.Vector3(), prevMid = new THREE.Vector3();
  let earAng = 0, earVel = 0, tongueOut = 0;
  const setOpacity = (g, v) => g.traverse(o => { if (o.material) o.material.opacity = v; });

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
  window.masks = { set, list: () => Object.keys(MASKS), get current() { return want; }, _debug: () => ({ cur, fade, presence, rotMode, rotDeg, rotKnown, W, H, bg: bgU }) };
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

  // ---------- кадр ----------
  const filt = new OneEuro(478 * 3);
  const raw = new Float32Array(478 * 3);
  let pts = null, lastTs = 0, lastFrame = performance.now(), fps = 0, detMs = 0;
  const V = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  const pt = i => V.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);

  // ---------- кадрирование ----------
  // zoom — приближение (1 = весь кадр), aspect — пропорции, x/y — центр (0..1), follow — следить за лицом.
  // Хранится в localStorage этого браузера; для OBS всё уходит в ссылку (см. панель ?debug).
  const VIEW_KEY = 'masks.view';
  const ASPECTS = { cam: 0, '1:1': 1, '4:5': 4 / 5, '3:4': 3 / 4, '9:16': 9 / 16, '16:9': 16 / 9, '4:3': 4 / 3 };
  const VIEW_DEF = { zoom: 1, aspect: 'cam', x: 0.5, y: 0.5, follow: false };
  const view = Object.assign({}, VIEW_DEF,
    urlApply ? {} : (() => { try { return JSON.parse(localStorage.getItem(VIEW_KEY)) || {}; } catch (e) { return {}; } })());
  if (urlApply) {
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
    ctx.drawImage(source, 0, 0);
  }
  const rotSize = deg => { const [sw, sh] = srcSize(source); return deg % 180 ? [sh, sw] : [sw, sh]; };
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
    if (!lm) { searchRotation(dt, now); pts = pts && presence > 0.01 ? pts : null; return 'lost'; }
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
    return 'ok';
  }

  function frame(now) {
    const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
    if (dt > 0) fps += (1 / dt - fps) * 0.1;
    if (!drawFrame()) return;
    const st = detect(now, dt);
    presence += ((st === 'ok' ? 1 : 0) - presence) * Math.min(1, dt * (st === 'ok' ? 10 : 4));

    // смена маски: старая гаснет, новая проявляется
    if (cur !== want) { fade -= dt / 0.25; if (fade <= 0) { fade = 0; cur = want; } }
    else fade = Math.min(1, fade + dt / 0.35);
    const m = MASKS[cur], a = fade * presence;

    if (pts) {
      // куда смотрит лицо: нормаль и угол поворота от камеры (0° — анфас, 90° — профиль)
      A.set(pts[P_EAR_B * 3], pts[P_EAR_B * 3 + 1], pts[P_EAR_B * 3 + 2]).sub(pt(P_EAR_A));
      const faceW = A.length();
      B.set(pts[P_FOREHEAD * 3], pts[P_FOREHEAD * 3 + 1], pts[P_FOREHEAD * 3 + 2]).sub(pt(P_CHIN));
      const n = A.clone().cross(B).normalize(); if (n.z < 0) n.negate();
      const yaw = Math.acos(Math.min(1, n.z)) * 180 / Math.PI;
      // почти профиль: трекинг там уже угадывает, маска плавно гаснет, а не ломается
      const turn = 1 - THREE.MathUtils.smoothstep(yaw, 74, 88);

      // грим
      face.visible = hole.visible = !!m.paint && a * turn > 0.001;
      if (face.visible) {
        pos.set(pts.subarray(0, N_MESH * 3));
        geo.attributes.position.needsUpdate = true;
        geo.computeVertexNormals();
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
      }
      // нос
      nose.visible = !!m.nose && a * turn > 0.001;
      if (nose.visible) {
        const r = faceW * 0.1, an = a * turn;
        const pop = 1 + 0.25 * Math.sin(Math.min(1, a) * Math.PI);    // лёгкий «чпок» при появлении
        nose.position.copy(pt(P_NOSE)).addScaledVector(n, r * 0.35);
        nose.scale.set(r * an * pop, r * 0.93 * an * pop, r * 0.95 * an * pop);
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
        const ease = 1 - Math.pow(1 - Math.min(1, ap), 3);
        setOpacity(pr, Math.min(1, ap * 2));
        const top = loc(P_FOREHEAD).clone();
        if (m.props === 'santa') {
          // шапка падает сверху и садится на лоб, чуть сдвинута назад
          pr.position.set(0, top.y + 0.04 + (1 - ease) * 0.9, top.z - 0.6);
          pr.rotation.set(-0.18, 0, -0.06);
        } else if (m.props === 'dog') {
          const sd = Math.max(dt, 1 / 120);
          // уши висят вниз даже при наклоне головы и качаются от движения
          const roll = Math.atan2(hX.y, hX.x);
          const vx = (hMid.x - prevMid.x) / faceW / sd;
          const acc = -earAng * 60 - earVel * 7 + THREE.MathUtils.clamp(-vx, -6, 6) * 4;
          earVel += acc * sd; earAng = THREE.MathUtils.clamp(earAng + earVel * sd, -0.7, 0.7);
          for (const e of pr.userData.ears) {
            const s = e.userData.side;
            e.position.set(s * 0.4, top.y + 0.1, top.z - 0.38);
            e.rotation.set(0.1, s * 0.35, s * 0.5 * ease - roll * 0.8 + earAng);
            e.scale.setScalar(ease);
          }
          const nl = loc(P_NOSE);
          pr.userData.nose.position.set(nl.x, nl.y + 0.01, nl.z + 0.04);
          pr.userData.nose.scale.set(0.15 * ease, 0.1 * ease, 0.1 * ease);
          // открыт рот: отношение просвета губ к ширине рта
          const gap = Math.hypot(pts[13 * 3] - pts[14 * 3], pts[13 * 3 + 1] - pts[14 * 3 + 1]);
          const mwid = Math.hypot(pts[P_MOUTH_A * 3] - pts[P_MOUTH_B * 3], pts[P_MOUTH_A * 3 + 1] - pts[P_MOUTH_B * 3 + 1]) || 1;
          const tWant = THREE.MathUtils.smoothstep(DEBUG && window.masks.testMouth != null ? window.masks.testMouth : gap / mwid, 0.18, 0.42);
          tongueOut += (tWant - tongueOut) * Math.min(1, sd * 12);
          const ll = loc(14), tg = pr.userData.tongue;
          tg.position.set(ll.x, ll.y + 0.04, ll.z - 0.01);
          // высунут: дышит как собака (качается вверх-вниз и чуть вбок)
          tg.rotation.set(-0.1 * tongueOut + Math.sin(now / 110) * 0.07 * tongueOut, 0, Math.sin(now / 240) * 0.08 * tongueOut);
          tg.scale.set(0.75 + 0.25 * tongueOut, tongueOut, 0.8 + 0.2 * tongueOut);
          tg.visible = tongueOut > 0.02;
        }
        prevMid.copy(hMid);
      }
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
        if (fw && fw.mode === 3) {
          // центр черт лица: среднее глаз и рта (около носа)
          const e1 = toUv(33, new THREE.Vector2()), e2 = toUv(263, new THREE.Vector2()), mo = toUv(13, new THREE.Vector2());
          bgU.fc.value.copy(e1).add(e2).add(mo).multiplyScalar(1 / 3);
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
    } else { face.visible = hole.visible = nose.visible = false; bgU.strength.value = 0; bgU.fk.value = 0; headG.visible = false; }

    applyCrop(dt);
    renderer.render(scene, camera);
    hud.stat(fps, detMs, st, `${camMode()} · поворот ${rotDeg}°${rotMode === 'auto' ? ' (авто)' : ''}`);
  }

  // кадр по приходу нового кадра камеры, иначе по экрану
  if (source instanceof HTMLVideoElement && 'requestVideoFrameCallback' in source) {
    const tick = () => { frame(performance.now()); source.requestVideoFrameCallback(tick); };
    source.requestVideoFrameCallback(tick);
    // если камера встала (нет кадров), всё равно дорисовываем исчезновение маски
    setInterval(() => { if (performance.now() - lastFrame > 250) frame(performance.now()); }, 250);
  } else {
    const tick = now => { frame(now); requestAnimationFrame(tick); };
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
      <div class="hud__row">${Object.entries(MASKS).map(([id, m]) => `<button data-mask="${id}">${m.title}</button>`).join('')}
        <button data-timed="clown">Клоун на 10 с</button></div>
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
    if (this.w) this.size(this.w, this.h);
    const $ = id => el.querySelector('#hud-' + id);
    const pick = (group, val) => el.querySelectorAll(`[data-group="${group}"] [data-chip]`).forEach(b => b.classList.toggle('on', b.dataset.chip === val));
    const sync = () => {
      $('zoom-v').textContent = '×' + (+v.zoom).toFixed(2);
      el.querySelectorAll('.hud__pos').forEach(p => p.hidden = v.follow);
    };
    sync();
    $('zoom').oninput = () => { v.zoom = +$('zoom').value; sync(); fr.onChange(); };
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

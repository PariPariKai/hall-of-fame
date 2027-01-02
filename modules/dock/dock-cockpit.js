// Стыковка: кабина вокруг камеры. Отдельная сцена поверх космоса: окно, боковые стены, пульт, чай, красная кнопка, утка в невесомости.
// Координаты задаются в точках экрана 1920×1080 на глубине z (функция at), поэтому экраны пульта из HTML точно ложатся в рамки.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { canvasTexture } from './dock-space.js?v=3';

const GLASS = -1.2, DASH = -1.05, HALF_H = Math.tan(THREE.MathUtils.degToRad(25)), HALF_W = HALF_H * 16 / 9;
const at = (x, y, z = GLASS) => new THREE.Vector3((x / 960 - 1) * HALF_W * -z, (1 - y / 540) * HALF_H * -z, z);
const size = (px, z = GLASS) => px / 540 * HALF_H * -z;
const SIGN = '"Sofia Sans Extra Condensed", "Arial Narrow", sans-serif';

// Экраны пульта: [x, y, ширина, высота]. Те же числа в dock.page.css
export const SCREENS = { board: [520, 20, 880, 142], nav: [92, 842, 350, 212], keys: [506, 842, 908, 212], speed: [1478, 842, 350, 212] };
const WINDOW = [[204, 178], [296, 84], [1624, 84], [1716, 178], [1716, 690], [1634, 768], [286, 768], [204, 690]];

function poly(points, r, z, path = new THREE.Shape()) {   // многоугольник со скруглёнными углами
  const p = points.map(([x, y]) => at(x, y, z)), n = p.length, rr = size(r, z);
  p.forEach((c, i) => {
    const a = p[(i + n - 1) % n], b = p[(i + 1) % n];
    const from = c.clone().add(a.clone().sub(c).setLength(Math.min(rr, a.distanceTo(c) / 2))), to = c.clone().add(b.clone().sub(c).setLength(Math.min(rr, b.distanceTo(c) / 2)));
    i ? path.lineTo(from.x, from.y) : path.moveTo(from.x, from.y);
    path.quadraticCurveTo(c.x, c.y, to.x, to.y);
  });
  path.closePath();
  return path;
}
const rect = ([x, y, w, h], g = 0) => [[x - g, y - g], [x + w + g, y - g], [x + w + g, y + h + g], [x - g, y + h + g]];
const around = (pts, px) => pts.map(([x, y]) => { const dx = x - 960, dy = y - 426, l = Math.hypot(dx, dy); return [x + Math.sign(dx) * px * Math.min(1, Math.abs(dx) / l * 1.3), y + Math.sign(dy) * px * Math.min(1, Math.abs(dy) / l * 2.2)]; });

export function makeCockpit(renderer, rng = Math.random) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 20);
  const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture; pmrem.dispose();

  // ===================== материалы =====================
  // Крашеный металл: потёртости до железа, подтёки; рельеф — шагрень краски
  const grain = canvasTexture(512, 512, g => { const d = g.createImageData(512, 512); for (let i = 0; i < d.data.length; i += 4) { const v = 118 + rng() * 24; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); g.filter = 'blur(1.2px)'; g.drawImage(g.canvas, 0, 0); }, { srgb: false, repeat: [7, 7] });
  const paint = (base, wear) => canvasTexture(2048, 2048, g => {
    g.fillStyle = base; g.fillRect(0, 0, 2048, 2048);
    for (let i = 0; i < 40; i++) { const x = rng() * 2048, y = rng() * 2048, r = 120 + rng() * 380, dark = rng() < 0.6, s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, dark ? 'rgba(18,22,18,.2)' : 'rgba(210,220,205,.09)'); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); }
    for (let i = 0; i < wear; i++) { g.strokeStyle = `rgba(214,220,210,${0.06 + rng() * 0.2})`; g.lineWidth = 0.7 + rng() * 1.6; g.beginPath(); const x = rng() * 2048, y = rng() * 2048, a = rng() * 6.3, l = 10 + rng() ** 3 * 150; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    for (let i = 0; i < 90; i++) { const x = rng() * 2048, y = rng() * 2048; g.fillStyle = `rgba(190,194,186,${0.25 + rng() * 0.4})`; g.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * 6.3, r = 1 + rng() * 6; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7); } g.fill(); }
  });
  const metal = (base, wear, rough = 0.5) => new THREE.MeshStandardMaterial({ map: paint(base, wear), bumpMap: grain, bumpScale: 0.35, roughness: rough, metalness: 0.15 });
  const green = metal('#587a69', 260), deep = metal('#35493f', 200, 0.56), ivory = metal('#b5ad90', 180, 0.5);
  const std = (color, roughness = 0.5, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const black = std(0x121416, 0.55, 0.1), rubber = std(0x1a1c1d, 0.9), chrome = std(0xd2d6d4, 0.2, 1), steel = std(0x8d9492, 0.42, 1), brass = std(0xb98d45, 0.35, 1);

  const put = (geo, mat, pos, parent = scene, shadow = true) => { const m = new THREE.Mesh(geo, mat); if (pos) m.position.copy(pos); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m; };
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const slab = (shape, back, front, mat, bevel = 0.004, uv = 1.3) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: front - back, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 14 }), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * uv + 0.5, a.getY(i) * uv + 0.5);
    return put(g, mat, v3(0, 0, back));
  };
  const tube = (pts, r, mat, seg = 60) => put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 10), mat);
  const cyl = (r1, r2, h, mat, pos, parent, seg = 28) => put(new THREE.CylinderGeometry(r1, r2, h, seg), mat, pos, parent);

  // Наклейка или гравировка: текст на табличке шириной w метров
  const label = (text, w, h, { bg = '#15181a', fg = '#ece8da', edge = '', rough = 0.5 } = {}) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({
    map: canvasTexture(Math.round(w * 6000), Math.round(h * 6000), (g, W, H) => {
      g.fillStyle = bg; g.fillRect(0, 0, W, H); if (edge) { g.strokeStyle = edge; g.lineWidth = H * 0.06; g.strokeRect(H * 0.07, H * 0.07, W - H * 0.14, H - H * 0.14); }
      const lines = text.split('\n'), fs = H * 0.8 / lines.length; g.fillStyle = fg; g.font = `800 ${fs}px ${SIGN}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((t, i) => g.fillText(t, W / 2, H * (i + 0.5) / lines.length + fs * 0.05, W * 0.92));
    }), roughness: rough }));
  const stick = (m, pos, parent = scene) => { m.position.copy(pos); m.receiveShadow = true; parent.add(m); return m; };

  // ===================== окно =====================
  const plate = new THREE.Shape(); [[-1.3, -0.45], [1.3, -0.45], [1.3, 0.8], [-1.3, 0.8]].forEach(([x, y], i) => (i ? plate.lineTo(x, y) : plate.moveTo(x, y))); plate.closePath();
  plate.holes.push(poly(around(WINDOW, 14), 50, GLASS, new THREE.Path()));
  slab(plate, GLASS - 0.1, GLASS, green);
  const flange = poly(around(WINDOW, 30), 62, GLASS + 0.012); flange.holes.push(poly(WINDOW, 46, GLASS + 0.012, new THREE.Path())); slab(flange, GLASS - 0.02, GLASS + 0.008, ivory, 0.005);
  const seal = poly(around(WINDOW, 24), 50, GLASS - 0.09); seal.holes.push(poly(around(WINDOW, -12), 42, GLASS - 0.09, new THREE.Path())); slab(seal, GLASS - 0.11, GLASS - 0.085, rubber, 0.004);

  const screws = [];   // винты собираем в одну инстанс-сетку
  const screw = (pos, normal = v3(0, 0, 1), r = 0.0062) => screws.push([pos, normal, r]);
  const rim = around(WINDOW, 15);
  rim.forEach((a, i) => { const b = rim[(i + 1) % rim.length], n = Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 92)); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; if (!(y < 200 && x > 480 && x < 1440)) screw(at(x, y, GLASS + 0.013)); } });

  // стойки: труба с накладкой
  const struts = [[548, 150, 446, 780], [1372, 150, 1474, 780]].map(([x1, y1, x2, y2]) => {
    const g = new THREE.Group(), a = at(x1, y1, GLASS - 0.015), b = at(x2, y2, GLASS - 0.015), len = a.distanceTo(b); g.position.copy(a).lerp(b, 0.5); g.rotation.z = Math.atan2(a.y - b.y, a.x - b.x) - Math.PI / 2; scene.add(g);
    put(new RoundedBoxGeometry(size(42), len, 0.07, 4, 0.008), green, v3(0, 0, 0), g); put(new RoundedBoxGeometry(size(25), len, 0.016, 3, 0.005), ivory, v3(0, 0, 0.038), g);
    return g;
  });

  // стекло: едва заметные разводы и блик
  const smear = canvasTexture(1024, 512, g => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(255,255,255,${rng() * 0.05})`; g.lineWidth = rng() * 2; g.beginPath(); const x = rng() * 1024, y = rng() * 512; g.arc(x, y + 200, 120 + rng() * 260, 3.9, 4 + rng()); g.stroke(); }
    const s = g.createLinearGradient(0, 0, 640, 512); s.addColorStop(0.1, 'rgba(160,200,255,0)'); s.addColorStop(0.2, 'rgba(160,200,255,.13)'); s.addColorStop(0.27, 'rgba(160,200,255,.03)'); s.addColorStop(0.3, 'rgba(160,200,255,.08)'); s.addColorStop(0.34, 'rgba(160,200,255,0)'); g.fillStyle = s; g.fillRect(0, 0, 1024, 512);
  });
  const glass = put(new THREE.PlaneGeometry(size(1560), size(720)), new THREE.MeshBasicMaterial({ map: smear, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 }), at(960, 426, GLASS - 0.092), scene, false);

  // трещины от метеоритов
  const cracks = Array.from({ length: 3 }, () => {
    const t = canvasTexture(512, 512, g => {
      g.translate(256, 256); g.strokeStyle = '#fff'; g.lineCap = 'round';
      const rays = Array.from({ length: 13 }, (_, i) => (i + rng() * 0.7) / 13 * 6.283);
      rays.forEach(a => { let x = 0, y = 0, d = a; g.beginPath(); g.moveTo(0, 0); const n = 4 + rng() * 5; for (let k = 0; k < n; k++) { d += (rng() - 0.5) * 0.5; const l = 14 + rng() * 32; x += Math.cos(d) * l; y += Math.sin(d) * l; g.lineTo(x, y); } g.globalAlpha = 0.5 + rng() * 0.5; g.lineWidth = 0.8 + rng() * 1.5; g.stroke(); });
      [24, 52, 92].forEach(r => { for (let i = 0; i < rays.length; i++) { if (rng() < 0.35) continue; const a = rays[i], b = rays[(i + 1) % rays.length] + (i === rays.length - 1 ? 6.283 : 0); g.globalAlpha = 0.55; g.lineWidth = 1; g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(b) * r * 1.06, Math.sin(b) * r * 1.06); g.stroke(); } });
      const s = g.createRadialGradient(0, 0, 0, 0, 0, 34); s.addColorStop(0, 'rgba(255,255,255,.95)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.globalAlpha = 1; g.fillStyle = s; g.fillRect(-40, -40, 80, 80);
    });
    const m = put(new THREE.PlaneGeometry(size(430), size(430)), new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.75 }), null, scene, false); m.visible = false; return m;
  });
  let crackAt = 0;

  // ===================== полка и пульт =====================
  const shelf = put(new THREE.BoxGeometry(2.4, 0.03, 0.2), deep, v3(0, at(0, 770).y - 0.015, GLASS + 0.095)); shelf.castShadow = false;
  const lip = put(new RoundedBoxGeometry(2.4, 0.018, 0.02, 3, 0.006), rubber, v3(0, shelf.position.y + 0.012, DASH - 0.008));
  const front = poly([[-200, 812], [2120, 812], [2120, 1240], [-200, 1240]], 8, DASH); slab(front, DASH - 0.03, DASH - 0.002, green, 0.002);
  Object.entries(SCREENS).forEach(([id, r]) => {
    const z = id === 'board' ? GLASS + 0.09 : DASH + 0.018;
    slab(poly(rect(r, 15), 20, z), z - (id === 'board' ? 0.12 : 0.03), z - 0.01, black, 0.004);
    const b = poly(rect(r, 13), 18, z); b.holes.push(poly(rect(r, 1), 10, z, new THREE.Path())); slab(b, z - 0.01, z, std(0x23282a, 0.45, 0.3), 0.003);
    rect(r, 8).forEach(([x, y]) => screw(at(x, y, z + 0.003), undefined, 0.0042));
  });
  const boardTop = put(new RoundedBoxGeometry(size(960, GLASS + 0.05), size(190, GLASS + 0.05), 0.1, 5, 0.014), deep, at(960, 84, GLASS + 0.028)); boardTop.castShadow = true;

  // ===================== лампочки и тумблеры =====================
  const lamps = [], toggles = [];
  const bulb = (pos, color, parent = scene, r = 0.0085) => {
    const m = new THREE.MeshBasicMaterial({ color }); put(new THREE.SphereGeometry(r, 18, 12), m, pos, parent, false); put(new THREE.TorusGeometry(r * 1.25, r * 0.28, 10, 26), chrome, pos, parent);
    lamps.push({ m, color: new THREE.Color(color), ph: rng() * 9, sp: 0.3 + rng() * 1.6 });
  };
  const toggle = (pos, parent = scene) => {
    const base = cyl(0.009, 0.0105, 0.007, steel, pos, parent, 6); base.rotation.x = Math.PI / 2;
    const t = new THREE.Group(); t.position.copy(pos).add(v3(0, 0, 0.004)); parent.add(t); cyl(0.0042, 0.0028, 0.027, chrome, v3(0, 0.0135, 0), t, 14); put(new THREE.SphereGeometry(0.005, 14, 10), chrome, v3(0, 0.028, 0), t);
    t.rotation.x = rng() < 0.5 ? 0.8 : 2.3; toggles.push(t);
  };
  [474, 1446].forEach((x, s) => { [864, 902].forEach((y, i) => bulb(at(x, y, DASH + 0.004), [[0xffb340, 0x7dffb0], [0x7dffb0, 0xffb340]][s][i])); [960, 1030].forEach(y => toggle(at(x, y, DASH + 0.004))); });
  // верхние щитки по бокам от табло
  [[326, ['СВЕТ', 'РАДИО', 'ПЕЧКА']], [1594, ['ВОЗДУХ', 'МУЗЫКА', 'КОФЕ']]].forEach(([cx, names]) => {
    const z = GLASS + 0.05; put(new RoundedBoxGeometry(size(270, z), size(74, z), 0.05, 4, 0.008), ivory, at(cx, 30, z - 0.025));
    names.forEach((n, i) => { const x = cx + (i - 1) * 84; toggle(at(x + 16, 24, z + 0.004)); bulb(at(x - 16, 24, z + 0.002), [0x7dffb0, 0xffb340, 0xff5a3a][(i + (cx > 900 ? 1 : 0)) % 3], scene, 0.0062); stick(label(n, size(66, z), size(19, z)), at(x, 52, z + 0.0015)); });
  });

  // ===================== боковые стены =====================
  // Местные координаты стены: x — слева направо на экране, y — вверх, z — внутрь кабины
  const makeWall = side => {
    const far = at(side < 0 ? 186 : 1734, 540, GLASS), near = at(side < 0 ? -110 : 2030, 540, -0.9), from = side < 0 ? near : far, to = side < 0 ? far : near;
    const X = to.clone().sub(from).normalize(), Y = v3(0, 1, 0), g = new THREE.Group(); g.position.copy(from); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, X.clone().cross(Y))); scene.add(g);
    const W = from.distanceTo(to), back = put(new THREE.BoxGeometry(W + 0.02, 1.7, 0.02, 1, 1, 1), green, v3(W / 2, 0, -0.01), g), uv = back.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.3 + (side > 0 ? 0.5 : 0), uv.getY(i));
    // точка стены, которая видна на экране в (sx, sy), приподнятая на h
    const on = (sx, sy, h = 0) => { const k = (sx / 960 - 1) * HALF_W, t = (k * -from.z - from.x) / (X.x + k * X.z), z = from.z + X.z * t; return v3(t, (1 - sy / 540) * HALF_H * -z, h); };
    return { g, on, W };
  };
  const L = makeWall(-1), R = makeWall(1);
  const ribs = (w, ys) => ys.forEach(y => { put(new RoundedBoxGeometry(w.W, 0.016, 0.012, 3, 0.004), ivory, v3(w.W / 2, y, 0.004), w.g); });
  const wallScrews = (w, list) => list.forEach(([sx, sy]) => { const m = cyl(0.0055, 0.0055, 0.004, steel, w.on(sx, sy, 0.002), w.g, 12); m.rotation.x = Math.PI / 2; });
  ribs(L, [0.47, 0.13, -0.16]); ribs(R, [0.47, 0.1, -0.16]);
  wallScrews(L, [[24, 120], [160, 130], [24, 375], [160, 378], [24, 690], [160, 660]]); wallScrews(R, [[1896, 120], [1760, 130], [1896, 405], [1760, 402], [1896, 690], [1760, 660]]);

  // слева: два прибора, кнопки, поручень
  const gauges = [];
  const gauge = (pos, name) => {
    const g = new THREE.Group(); g.position.copy(pos); L.g.add(g); const r = 0.043;
    const face = canvasTexture(384, 384, c => {
      c.fillStyle = '#ece6cf'; c.fillRect(0, 0, 384, 384); c.translate(192, 192); c.lineWidth = 20; [['#3d8a5b', 2.36, 4.5], ['#d99a22', 4.5, 5.9], ['#c03a22', 5.9, 7.07]].forEach(([col, a, b]) => { c.strokeStyle = col; c.beginPath(); c.arc(0, 0, 158, a, b); c.stroke(); });
      c.strokeStyle = c.fillStyle = '#1d2021'; for (let i = 0; i <= 20; i++) { const a = 2.36 + i / 20 * 4.71; c.lineWidth = i % 5 ? 3 : 7; c.beginPath(); c.moveTo(Math.cos(a) * 146, Math.sin(a) * 146); c.lineTo(Math.cos(a) * (i % 5 ? 132 : 120), Math.sin(a) * (i % 5 ? 132 : 120)); c.stroke(); }
      c.textAlign = 'center'; c.font = `800 74px ${SIGN}`; c.fillText(name, 0, 152);
    });
    put(new THREE.CircleGeometry(r, 48), new THREE.MeshStandardMaterial({ map: face, roughness: 0.6, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.12 }), v3(0, 0, 0.008), g); put(new THREE.TorusGeometry(r * 1.03, 0.0062, 14, 56), chrome, v3(0, 0, 0.009), g); const body = cyl(r * 1.08, r * 1.14, 0.012, black, v3(0, 0, 0), g, 40); body.rotation.x = Math.PI / 2;
    const n = new THREE.Group(); n.position.z = 0.012; g.add(n); put(new THREE.BoxGeometry(0.003, 0.036, 0.0015), std(0xc03a22, 0.5), v3(0, 0.014, 0), n); const hub = cyl(0.005, 0.005, 0.005, black, v3(0, 0, 0), n, 16); hub.rotation.x = Math.PI / 2;
    gauges.push({ n, v: 0 });
  };
  gauge(L.on(96, 202, 0), 'ТЯГА'); gauge(L.on(96, 318, 0), 'НЕРВЫ');
  const keyGeo = new RoundedBoxGeometry(0.019, 0.015, 0.011, 3, 0.003), keyCols = [0xd9d4c0, 0xd9d4c0, 0xc9893a, 0x9a3526, 0x4f8f78];
  put(new RoundedBoxGeometry(0.112, 0.115, 0.01, 3, 0.005), black, L.on(96, 462, 0.002), L.g);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 4; x++) { const p = L.on(96, 462, 0.011).add(v3((x - 1.5) * 0.025, (2 - y) * 0.0205, 0)); put(keyGeo, std(keyCols[Math.floor(rng() * 5)], 0.45), p, L.g); }
  const rail = new THREE.CatmullRomCurve3([L.on(96, 552, 0), L.on(96, 552, 0.034), L.on(96, 574, 0.042), L.on(96, 740, 0.042), L.on(96, 762, 0.034), L.on(96, 762, 0)]); put(new THREE.TubeGeometry(rail, 60, 0.0095, 14), std(0x2d62a8, 0.35, 0.2), null, L.g);
  [552, 762].forEach(y => { const f = cyl(0.019, 0.021, 0.008, steel, L.on(96, y, 0.004), L.g); f.rotation.x = Math.PI / 2; });

  // справа: красная кнопка под откинутой крышкой
  const red = new THREE.MeshStandardMaterial({ color: 0xd01a0c, roughness: 0.28, emissive: 0xff1a08, emissiveIntensity: 0.25 });
  {
    const hazard = canvasTexture(512, 512, g => { g.fillStyle = '#e2a61c'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#16181a'; for (let i = -512; i < 512; i += 128) { g.beginPath(); g.moveTo(i, 512); g.lineTo(i + 64, 512); g.lineTo(i + 576, 0); g.lineTo(i + 512, 0); g.fill(); } });
    const c = R.on(1824, 268, 0), h = new THREE.Group(); h.position.copy(c); R.g.add(h);
    put(new RoundedBoxGeometry(0.128, 0.128, 0.012, 3, 0.005), std(0xffffff, 0.5, 0, { map: hazard }), v3(0, 0, 0.003), h); put(new RoundedBoxGeometry(0.094, 0.094, 0.014, 3, 0.005), black, v3(0, 0, 0.006), h);
    const ring = cyl(0.036, 0.038, 0.014, steel, v3(0, 0, 0.016), h, 40); ring.rotation.x = Math.PI / 2; const stem = cyl(0.022, 0.022, 0.02, red, v3(0, 0, 0.026), h, 30); stem.rotation.x = Math.PI / 2; const cap = put(new THREE.SphereGeometry(0.031, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2), red, v3(0, 0, 0.032), h); cap.rotation.x = Math.PI / 2; cap.scale.y = 0.6;
    const lid = new THREE.Group(); lid.position.set(0, 0.05, 0.014); lid.rotation.x = -2.55; h.add(lid); put(new RoundedBoxGeometry(0.094, 0.094, 0.034, 4, 0.006), std(0xff5a3c, 0.12, 0, { transparent: true, opacity: 0.3, depthWrite: false }), v3(0, -0.047, 0.017), lid); const hinge = cyl(0.005, 0.005, 0.1, chrome, v3(0, 0.05, 0.014), h, 14); hinge.rotation.z = Math.PI / 2;
    stick(label('НЕ ТРОГАТЬ', 0.128, 0.034, { bg: '#b3261a', fg: '#fff' }), v3(0, -0.086, 0.002), h);
  }
  // ниже — следы кота: царапины до металла и отпечатки лап
  {
    const mess = canvasTexture(768, 900, (g, W, H) => {
      g.clearRect(0, 0, W, H); g.lineCap = 'round';
      for (let i = 0; i < 4; i++) { const x = 150 + i * 92; [['rgba(20,24,22,.85)', 22], ['#dfe3dc', 13]].forEach(([c, w], k) => { g.strokeStyle = c; for (let t = 0; t < 1; t += 0.02) { g.lineWidth = w * Math.sin(Math.PI * (0.1 + t * 0.85)) + 1; g.beginPath(); g.moveTo(x + t * 120 - k * 3, 70 + i * 16 + t * 330); g.lineTo(x + (t + 0.02) * 120 - k * 3, 70 + i * 16 + (t + 0.02) * 330); g.stroke(); } }); }
      const paw = (x, y, s, a) => { g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); g.fillStyle = 'rgba(28,24,20,.8)'; g.beginPath(); g.ellipse(0, 20, 34, 27, 0, 0, 7); g.fill(); [[-40, -16], [-15, -38], [15, -38], [40, -16]].forEach(([px, py]) => { g.beginPath(); g.ellipse(px, py, 13, 18, px / 90, 0, 7); g.fill(); }); g.restore(); };
      paw(560, 560, 1.15, 0.5); paw(300, 680, 1.15, 0.3); paw(600, 800, 1.15, 0.6);
    });
    const m = put(new THREE.PlaneGeometry(0.15, 0.176), new THREE.MeshStandardMaterial({ map: mess, transparent: true, roughness: 0.35, metalness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }), R.on(1828, 500, 0.0012), R.g, false); m.castShadow = false;
    const t = stick(label('ТУТ БЫЛ КОТ', 0.118, 0.032, { bg: '#e0d9bd', fg: '#25282a', rough: 0.8 }), R.on(1828, 628, 0.0015), R.g); t.rotation.z = 0.06;
  }
  // гофрированный шланг и провода
  { const pts = [at(2010, 742, -0.9), at(1900, 742, -0.96), at(1836, 736, -1.02), at(1786, 742, -1.08), at(1752, 790, -1.12), at(1750, 850, -1.12)], curve = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(curve, 260, 0.021, 18), p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const k = Math.sin(Math.floor(i / 19) * 1.25) * 0.0032; p.setXYZ(i, p.getX(i) + n.getX(i) * k, p.getY(i) + n.getY(i) * k, p.getZ(i) + n.getZ(i) * k); } g.computeVertexNormals(); put(g, std(0xb9b7ab, 0.6), null); }
  [[0x9a3526, 0], [0x1d1f20, 9], [0xc9893a, 17], [0x2d62a8, 26]].forEach(([c, d]) => { tube([at(-60, 60 + d, -0.9), at(60, 62 + d, -1.02), at(150 - d * 0.4, 70 + d, -1.13), at(186 - d * 0.5, 150, -1.172), at(184 - d * 0.5, 420, -1.176), at(188 - d * 0.5, 720, -1.17), at(150, 800, -1.1)], 0.0046, std(c, 0.55)); });
  [130, 300, 470, 640].forEach(y => put(new RoundedBoxGeometry(0.046, 0.011, 0.016, 2, 0.004), steel, at(176, y, -1.168)));

  // ===================== ручка окна =====================
  {
    const g = new THREE.Group(); g.position.set(0, 0.06, 0.05); struts[0].add(g);
    const base = cyl(0.02, 0.022, 0.012, steel, v3(0, 0, 0), g, 30); base.rotation.x = Math.PI / 2; const pin = cyl(0.009, 0.009, 0.022, chrome, v3(0, 0, 0.012), g, 20); pin.rotation.x = Math.PI / 2;
    const lever = put(new RoundedBoxGeometry(0.017, 0.105, 0.011, 4, 0.005), chrome, v3(0.012, -0.04, 0.022), g); lever.rotation.z = 0.28; const knob = put(new THREE.SphereGeometry(0.0125, 22, 16), std(0xb3261a, 0.3), v3(0.0262, -0.09, 0.024), g); knob.scale.set(1, 1.4, 1);
    const t = label('ОКНО НЕ ОТКРЫВАТЬ', 0.2, 0.026, { bg: '#b3261a', fg: '#fff' }); t.rotation.z = Math.PI / 2; stick(t, v3(0, -0.175, 0.047), struts[0]);
  }

  // ===================== чай =====================
  const tea = new THREE.Group(), drops = [];
  {
    const top = shelf.position.y + 0.015; tea.position.set(at(1604, 540, -1.11).x, top, -1.11); scene.add(tea);
    const s = 1.12, silver = std(0xd9d5c8, 0.22, 1), liquid = new THREE.MeshStandardMaterial({ color: 0xa63c08, roughness: 0.08, transparent: true, opacity: 0.86, emissive: 0x6b1e02, emissiveIntensity: 0.5 }), clear = new THREE.MeshStandardMaterial({ color: 0xdfeeff, roughness: 0.03, transparent: true, opacity: 0.1, depthWrite: false, envMapIntensity: 2 }), edge = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false });
    tea.scale.setScalar(s); cyl(0.05, 0.054, 0.006, rubber, v3(0, 0.003, 0), tea, 44);
    put(new THREE.LatheGeometry([[0, 0.008], [0.032, 0.008], [0.036, 0.012], [0.031, 0.018], [0.034, 0.024], [0.0345, 0.062], [0.0365, 0.065], [0.0345, 0.067]].map(([x, y]) => new THREE.Vector2(x, y)), 48), silver, null, tea);
    const weave = new THREE.InstancedMesh(new THREE.TorusGeometry(0.0075, 0.0011, 8, 20), silver, 26), o = new THREE.Object3D(); for (let i = 0; i < 26; i++) { const a = i % 13 / 13 * 6.283 + (i > 12 ? 0.24 : 0); o.position.set(Math.cos(a) * 0.0352, i > 12 ? 0.05 : 0.036, Math.sin(a) * 0.0352); o.lookAt(0, o.position.y, 0); o.updateMatrix(); weave.setMatrixAt(i, o.matrix); } tea.add(weave);
    const ear = put(new THREE.TorusGeometry(0.017, 0.0032, 12, 32, Math.PI * 1.15), silver, v3(0.036, 0.044, 0), tea); ear.rotation.z = -Math.PI * 0.575;
    cyl(0.0315, 0.0305, 0.094, clear, v3(0, 0.065, 0), tea, 44).castShadow = false; const brim = put(new THREE.TorusGeometry(0.0313, 0.0011, 10, 48), edge, v3(0, 0.112, 0), tea, false); brim.rotation.x = Math.PI / 2;
    [[-0.9, 0.0016], [0.75, 0.0008]].forEach(([a, w]) => put(new THREE.BoxGeometry(w * 2, 0.036, 0.0004), edge, v3(Math.sin(a) * 0.0312, 0.09, Math.cos(a) * 0.0312), tea, false)); cyl(0.0295, 0.029, 0.052, liquid, v3(0, 0.045, 0), tea, 40);
    // чай в невесомости не сидит в стакане
    [[0.004, 0.128, 0, 0.0155], [0.034, 0.152, 0.01, 0.0085], [-0.03, 0.158, -0.005, 0.0062], [0.012, 0.182, 0, 0.0045]].forEach(([x, y, z, r], i) => { const m = put(new THREE.SphereGeometry(r, 32, 24), liquid, v3(x, y, z), tea); drops.push({ m, x, y, r, ph: i * 1.7 }); });
    const lemon = canvasTexture(256, 256, g => { g.fillStyle = '#f2c81e'; g.fillRect(0, 0, 256, 256); g.translate(128, 128); g.fillStyle = '#fff3bd'; g.beginPath(); g.arc(0, 0, 112, 0, 7); g.fill(); g.fillStyle = '#f7d94c'; for (let i = 0; i < 9; i++) { g.save(); g.rotate(i / 9 * 6.283); g.beginPath(); g.moveTo(12, 0); g.arc(0, 0, 100, -0.27, 0.27); g.fill(); g.restore(); } });
    const slice = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.004, 36), [std(0xf2c81e, 0.5), std(0xffffff, 0.45, 0, { map: lemon }), std(0xffffff, 0.45, 0, { map: lemon })]); slice.castShadow = true; slice.position.set(-0.05, 0.118, 0.01); tea.add(slice); drops.push({ m: slice, x: -0.05, y: 0.118, r: 0, ph: 4 });
    stick(label('ЧАЙ СТАВИТЬ СЮДА', 0.15, 0.023, { bg: '#e0d9bd', fg: '#25282a', rough: 0.8 }), v3(0, 0.0065, 0.0565), tea).rotation.x = -0.35;
  }

  // ===================== утка в невесомости =====================
  const duck = new THREE.Group(), body = new THREE.Group(); scene.add(duck); duck.add(body);
  {
    const yellow = new THREE.MeshPhysicalMaterial({ color: 0xffbf12, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.25 }), orange = new THREE.MeshPhysicalMaterial({ color: 0xff5d0c, roughness: 0.35, clearcoat: 0.5 }), white = std(0xffffff, 0.25), eye = std(0x0a0a0a, 0.1);
    const ball = (r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = put(new THREE.SphereGeometry(r, 36, 26), mat, v3(x, y, z), body); m.scale.set(sx, sy, sz); return m; };
    ball(0.04, yellow, 0, -0.018, 0, 1.25, 0.9, 1.02); ball(0.029, yellow, 0.026, 0.03, 0); const tail = ball(0.017, yellow, -0.05, 0, 0, 1.3, 0.75, 0.9); tail.rotation.z = -0.75; cyl(0.021, 0.027, 0.02, yellow, v3(0.02, 0.01, 0), body);
    ball(0.0135, orange, 0.055, 0.0265, 0, 1.25, 0.32, 1.05); ball(0.0125, orange, 0.053, 0.0225, 0, 1.05, 0.26, 0.92);
    [-1, 1].forEach(s => { ball(0.0062, white, 0.0455, 0.039, s * 0.0135, 0.7, 1.1, 1); ball(0.0042, eye, 0.0492, 0.039, s * 0.0142, 0.6, 1.1, 1); const w = ball(0.022, yellow, -0.008, -0.012, s * 0.037, 1.35, 0.8, 0.42); w.rotation.z = 0.25; });
    const scarf = put(new THREE.TorusGeometry(0.0245, 0.0052, 12, 36), std(0xb3261a, 0.8), v3(0.022, 0.008, 0), body); scarf.rotation.x = Math.PI / 2; scarf.rotation.y = -0.25;
  }
  const HOME = at(372, 268, -1.02), fly = { p: HOME.clone(), v: v3(0.01, 0.006, 0), w: v3(0.16, 0.24, 0.1) }, LOW = at(262, 720, -1.02), HIGH = at(1660, 168, -1.02);

  // ===================== винты разом =====================
  {
    const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.08, 0.7, 14), steel, screws.length), slot = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.05, 0.28), black, screws.length), o = new THREE.Object3D(), up = v3(0, 1, 0);
    screws.forEach(([p, n, r], i) => { o.position.copy(p); o.quaternion.setFromUnitVectors(up, n); o.scale.setScalar(r); o.rotateY(rng() * 3); o.updateMatrix(); m.setMatrixAt(i, o.matrix); o.translateY(r * 0.34); o.updateMatrix(); slot.setMatrixAt(i, o.matrix); });
    m.receiveShadow = true; scene.add(m, slot);
  }

  // ===================== свет =====================
  const key = new THREE.SpotLight(0xffe6c2, 3.2, 5, 1.05, 0.7, 1.5); key.position.set(-0.15, 0.62, -0.25); key.target.position.set(0.05, -0.25, -1.2); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 0.1; key.shadow.camera.far = 3; key.shadow.bias = -0.0004; key.shadow.radius = 5; scene.add(key, key.target);
  // солнце через боковой иллюминатор: пятно с переплётом ползёт по кабине, когда корабль качает
  const gobo = canvasTexture(512, 512, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); g.filter = 'blur(7px)'; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(70, 110, 372, 292, 90); g.fill(); g.fillStyle = '#000'; g.fillRect(246, 90, 20, 340); g.fillRect(60, 246, 400, 16); });
  const sun = new THREE.SpotLight(0xfff1d6, 11, 6, 0.3, 0.25, 1.1); sun.map = gobo; sun.position.set(0.95, 0.85, 0.75); sun.target.position.set(-0.62, 0.02, -1.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.near = 0.3; sun.shadow.camera.far = 5; sun.shadow.bias = -0.0005; scene.add(sun, sun.target);
  const amber = new THREE.PointLight(0xffa640, 0.16, 1.4, 1.8); amber.position.set(0, -0.28, -0.86); scene.add(amber);
  const boardGlow = new THREE.PointLight(0xffb340, 0.1, 1, 1.8); boardGlow.position.copy(at(960, 210, -1.02)); scene.add(boardGlow);
  const earth = new THREE.DirectionalLight(0x6ea8ff, 0.8); earth.position.set(-0.4, -0.5, -1); scene.add(earth);
  const siren = new THREE.PointLight(0xff2412, 0, 4, 1.1); siren.position.set(0.2, 0.3, -0.45); scene.add(siren);
  let power = 1;

  return {
    scene, camera,
    flip() { toggles[Math.floor(rng() * toggles.length)].rotation.x = rng() < 0.5 ? 0.8 : 2.3; },
    // Корабль толкнуло: всё, что не привинчено, остаётся на месте и в кабине летит в другую сторону
    kick(x, y) { fly.v.x -= x * 0.2; fly.v.y -= y * 0.2; fly.w.x += y * 1.4 + (rng() - 0.5) * 0.3 * Math.abs(x); fly.w.z += x * 1.6; },
    crack(x, y) { const c = cracks[crackAt++ % cracks.length]; c.position.copy(at(x, y, GLASS - 0.09)); c.rotation.z = rng() * 6; c.visible = true; },
    mend() { cracks.forEach(c => { c.visible = false; }); },
    tick(dt, t, { alarm = false, dark = false, roll = 0, yaw = 0, thrust = 0, nerves = 0 }) {
      power += ((dark ? 0.03 : 1) - power) * Math.min(1, dt * (dark ? 14 : 3));
      const flick = dark && Math.sin(t * 37) * Math.sin(t * 13) > 0.82 ? 0.5 : 0, p = Math.max(power, flick);
      scene.environmentIntensity = 0.03 + 0.15 * p; key.intensity = 1.7 * p; amber.intensity = 0.16 * p; boardGlow.intensity = 0.1 * p; sun.intensity = 2 + 5 * p;
      const s = Math.max(0, Math.sin(t * 5)) ** 2; siren.intensity = alarm || dark ? 1.3 * s : 0; red.emissiveIntensity = alarm ? 0.3 + 2.2 * s : 0.25 * p;
      sun.target.position.set(-0.62 + Math.sin(t * 0.11) * 0.16 + yaw * 2, 0.02 + Math.sin(t * 0.083) * 0.1 + roll * 1.5, -1.2);
      lamps.forEach(l => l.m.color.copy(l.color).multiplyScalar(p * (Math.sin(t * l.sp + l.ph) > -0.3 ? 2 : 0.12) + 0.03));
      [thrust, nerves].forEach((v, i) => { const g = gauges[i]; g.v += (Math.max(0, Math.min(1, v)) * p - g.v) * Math.min(1, dt * 2.5); g.n.rotation.z = 2.36 - g.v * 4.71 + Math.sin(t * (9 + i * 5)) * 0.02 * (1 + g.v * 2); });
      // утка: плывёт, отскакивает от стен, потихоньку возвращается на своё место
      const f = fly; f.v.addScaledVector(HOME.clone().sub(f.p), dt * 0.05); f.v.x += Math.sin(t * 0.21) * 0.0016 * dt * 10; f.v.y += Math.cos(t * 0.17) * 0.0014 * dt * 10; f.v.multiplyScalar(Math.exp(-dt * 0.16)); if (f.v.length() > 0.55) f.v.setLength(0.55);
      f.p.addScaledVector(f.v, dt); ['x', 'y'].forEach(k => { if (f.p[k] < LOW[k]) { f.p[k] = LOW[k]; f.v[k] = Math.abs(f.v[k]) * 0.6; f.w.z += f.v[k] * 3; } if (f.p[k] > HIGH[k]) { f.p[k] = HIGH[k]; f.v[k] = -Math.abs(f.v[k]) * 0.6; f.w.x += f.v[k] * 3; } });
      f.w.multiplyScalar(Math.exp(-dt * 0.1)); if (f.w.length() < 0.22) f.w.setLength(0.22); if (f.w.length() > 4) f.w.setLength(4);
      duck.position.copy(f.p); const a = f.w.length() * dt; body.rotateOnWorldAxis(f.w.clone().normalize(), a);
      drops.forEach(d => { d.m.position.y = d.y + Math.sin(t * 0.6 + d.ph) * 0.006; d.m.position.x = d.x + Math.sin(t * 0.43 + d.ph * 2) * 0.005; if (d.r) { const k = Math.sin(t * 2.1 + d.ph) * 0.07; d.m.scale.set(1 + k, 1 - k, 1 + k * 0.5); } else d.m.rotation.set(1.1 + Math.sin(t * 0.3) * 0.5, t * 0.4, 0.5); });
      glass.material.opacity = 0.35 + 0.25 * p;
    },
  };
}

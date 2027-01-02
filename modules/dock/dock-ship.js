// Стыковка: наш корабль снаружи. Нос (стыковочное кольцо) в z = 0, хвост уходит в плюс, верх — y.
// Детали одного материала склеены в одну геометрию: кораблей на сцене несколько, а рисуются они быстро.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture } from './dock-space.js?v=3';

const FONT = '"Sofia Sans Extra Condensed", "Arial Narrow", sans-serif';
const v2 = (x, y) => new THREE.Vector2(x, y);

function textures() {
  const pads = (base, seam, dots) => canvasTexture(512, 512, g => {   // стёганая теплоизоляция
    g.fillStyle = base; g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const cx = x * 128 + 64, cy = y * 128 + 64, s = g.createRadialGradient(cx, cy, 8, cx, cy, 88);
      s.addColorStop(0, 'rgba(255,255,255,.30)'); s.addColorStop(0.6, 'rgba(255,255,255,.06)'); s.addColorStop(1, 'rgba(0,0,0,.42)');
      g.fillStyle = s; g.fillRect(x * 128, y * 128, 128, 128);
      g.fillStyle = dots; g.beginPath(); g.arc(x * 128, y * 128, 7, 0, 7); g.fill();
    }
    g.strokeStyle = seam; g.lineWidth = 4; g.setLineDash([9, 6]);
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 512); g.moveTo(0, i * 128); g.lineTo(512, i * 128); g.stroke(); }
  }, { repeat: [5, 2] });
  const quilt = pads('#b9c0b0', 'rgba(20,26,20,.6)', '#39423a'), quiltBump = pads('#808080', '#222', '#111'); quiltBump.colorSpace = THREE.NoColorSpace;
  const sheet = (ground, line, rivet, grime) => canvasTexture(1024, 512, g => {   // листы обшивки с заклёпками и лючками
    g.fillStyle = ground; g.fillRect(0, 0, 1024, 512);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
      const X = x * 128 + (y % 2) * 64, Y = y * 128, n = (x * 7 + y * 13) % 9;
      if (grime) { g.fillStyle = `rgba(${n % 2 ? '90,70,40' : '40,50,60'},${0.03 + n * 0.012})`; g.fillRect(X, Y, 128, 128); }
      g.strokeStyle = line; g.lineWidth = 3; g.strokeRect(X, Y, 128, 128);
      g.fillStyle = rivet; for (let i = 10; i < 128; i += 18) [[i, 8], [i, 120], [8, i], [120, i]].forEach(([a, b]) => { g.beginPath(); g.arc(X + a, Y + b, 2, 0, 7); g.fill(); });
      if (n === 4) { g.strokeRect(X + 34, Y + 34, 60, 60); g.fillRect(X + 84, Y + 58, 6, 12); }
      if (n === 7) for (let i = 0; i < 6; i++) g.fillRect(X + 30, Y + 36 + i * 10, 68, 4);
    }
    if (grime) for (let i = 0; i < 60; i++) { const x = (i * 197) % 1024, y = (i * 83) % 512, s = g.createLinearGradient(0, y, 0, y + 90); s.addColorStop(0, 'rgba(70,52,30,.20)'); s.addColorStop(1, 'rgba(70,52,30,0)'); g.fillStyle = s; g.fillRect(x, y, 3 + i % 5, 90); }
  }, { repeat: [2, 1] });
  const panel = sheet('#e4e0d2', 'rgba(30,34,38,.55)', 'rgba(40,44,48,.6)', true), panelBump = sheet('#999', '#333', '#eee', false); panelBump.colorSpace = THREE.NoColorSpace;
  const foil = canvasTexture(512, 512, g => {   // мятая фольга
    g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 420; i++) { const x = (i * 163) % 512, y = (i * 271) % 512, a = i * 2.4, r = 20 + (i * 37) % 60, l = (i * 53) % 255; g.fillStyle = `rgba(${l},${l},${l},.35)`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.lineTo(x + Math.cos(a + 1) * r * 0.7, y + Math.sin(a + 1) * r * 0.7); g.fill(); }
  }, { srgb: false, repeat: [3, 1] });
  const cells = canvasTexture(512, 512, g => {
    g.fillStyle = '#9aa3b4'; g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) { const s = g.createLinearGradient(x * 85, y * 85, x * 85 + 85, y * 85 + 85); s.addColorStop(0, '#2c55ad'); s.addColorStop(0.5, '#16327a'); s.addColorStop(1, '#0c1c4c'); g.fillStyle = s; g.fillRect(x * 85.3 + 2, y * 85.3 + 2, 81, 81); }
    g.strokeStyle = 'rgba(210,220,240,.4)'; g.lineWidth = 1; for (let i = 0; i < 512; i += 14) { g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
  });
  const carpet = canvasTexture(256, 256, g => {
    g.fillStyle = '#8d1f1c'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#e0b45a'; g.lineWidth = 9; g.strokeRect(14, 14, 228, 228); g.fillStyle = '#1f3a5c';
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { g.save(); g.translate(64 + x * 64, 64 + y * 64); g.rotate(Math.PI / 4); g.fillRect(-17, -17, 34, 34); g.strokeStyle = '#e8d9b0'; g.lineWidth = 4; g.strokeRect(-17, -17, 34, 34); g.restore(); }
  }, { repeat: [2, 1] });
  return { quilt, quiltBump, panel, panelBump, foil, cells, carpet };
}

export function makeShip() {
  const ship = new THREE.Group(), tx = textures(), bins = new Map();
  const std = o => new THREE.MeshStandardMaterial(o), glow = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
  const M = {
    quilt: std({ color: 0x86a07c, map: tx.quilt, bumpMap: tx.quiltBump, bumpScale: 5, roughness: 0.82 }),
    white: std({ color: 0xdedacb, map: tx.panel, bumpMap: tx.panelBump, bumpScale: 2, roughness: 0.55, metalness: 0.15 }),
    scorched: std({ color: 0x6f6a5e, map: tx.panel, bumpMap: tx.panelBump, bumpScale: 2, roughness: 0.8, metalness: 0.2 }),
    steel: std({ color: 0xa9b0b2, roughness: 0.32, metalness: 0.9 }), dark: std({ color: 0x262b2e, roughness: 0.55, metalness: 0.6 }),
    gold: std({ color: 0xe0a63c, roughness: 0.3, metalness: 1, bumpMap: tx.foil, bumpScale: 6 }), red: std({ color: 0xb02d1c, roughness: 0.55 }),
    cells: std({ map: tx.cells, roughness: 0.2, metalness: 0.55, emissive: 0x0a1a44, emissiveIntensity: 0.4 }),
    rubber: std({ color: 0x15181a, roughness: 0.9 }), nozzle: std({ color: 0x8a6f5c, roughness: 0.35, metalness: 0.95, side: THREE.DoubleSide }),
    lit: glow(0xffd59a, 2.2), lampR: glow(0xff3322, 4), lampG: glow(0x33ff77, 4), head: glow(0xfff4dd, 3),
    duck: std({ color: 0xc98a08, roughness: 0.5, envMapIntensity: 0.4 }), leather: std({ color: 0x7a4526, roughness: 0.7 }), wood: std({ color: 0xb98a52, roughness: 0.75 }),
    carpet: std({ map: tx.carpet, roughness: 1 }), tape: std({ color: 0xa8acae, roughness: 0.45, metalness: 0.5 }),
  };
  const o = new THREE.Object3D();
  const part = (mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, parent) => {
    o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.updateMatrix();
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(o.matrix); if (parent) g.applyMatrix4(parent);
    Object.keys(g.attributes).forEach(k => { if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); });
    if (!bins.has(mat)) bins.set(mat, []); bins.get(mat).push(g);
  };
  const HALF = Math.PI / 2, spin = (mat, pts, seg = 96) => part(mat, new THREE.LatheGeometry(pts.map(p => v2(...p)), seg), 0, 0, 0, HALF);   // точки [радиус, z]
  const tube = (mat, pts, r, n = 48) => part(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n, r, 10));
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, n = 24) => new THREE.CylinderGeometry(a, b, h, n), ring = (r, t, n = 96) => new THREE.TorusGeometry(r, t, 14, n);
  const around = (n, r, f, a0 = 0) => { for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; f(Math.cos(a) * r, Math.sin(a) * r, a, i); } };

  // --- стыковочный узел
  spin(M.steel, [[2.15, 0.1], [2.95, 0.1], [3.2, 0.35], [3.2, 0.95], [2.85, 1.2], [2.85, 1.55], [2.55, 1.7], [2.55, 2.3]]);
  part(M.rubber, ring(2.6, 0.13), 0, 0, 0.12); around(12, 3.0, (x, y) => part(M.dark, cyl(0.17, 0.17, 0.5, 12), x, y, 0.75, HALF));
  around(3, 2.35, (x, y, a) => part(M.steel, box(0.9, 0.16, 0.9), x, y, 0.1, 0, 0, a + HALF), HALF);

  // --- бытовой отсек: стёганый шар с поясами, окном и фарами
  const ball = Array.from({ length: 41 }, (_, i) => { const t = i / 40 * Math.PI; return [Math.max(2.3, 3.72 * Math.sin(t) ** 0.72), 4.7 - 2.75 * Math.cos(t)]; }); spin(M.quilt, ball);
  [3.1, 6.3].forEach(z => part(M.steel, ring(3.42, 0.07), 0, 0, z)); part(M.red, ring(3.74, 0.09), 0, 0, 4.7);
  spin(M.dark, [[2.35, 7.25], [2.75, 7.35], [2.75, 7.75], [2.35, 7.9]]); around(16, 2.78, (x, y) => part(M.steel, cyl(0.07, 0.07, 0.5, 8), x, y, 7.55, HALF));
  const window_ = (r, a, z, tilt = 0, s = 1) => { const m = new THREE.Matrix4().makeRotationZ(a).multiply(new THREE.Matrix4().makeTranslation(r, 0, z)).multiply(new THREE.Matrix4().makeRotationY(HALF + tilt)); part(M.steel, ring(0.62 * s, 0.13 * s, 40), 0, 0, 0, 0, 0, 0, m); part(M.lit, new THREE.CircleGeometry(0.56 * s, 32), 0, 0, 0.02, 0, 0, 0, m); around(8, 0.62 * s, (x, y) => part(M.dark, new THREE.SphereGeometry(0.05, 8, 6), x, y, 0.13 * s, 0, 0, 0, m)); };
  [0.15, Math.PI - 0.15, -HALF].forEach(a => window_(3.74, a, 4.7));
  [-1, 1].forEach(s => { part(M.dark, cyl(0.42, 0.3, 0.6, 28), s * 2.9, 1.9, 1.9, HALF); part(M.head, new THREE.CircleGeometry(0.34, 28), s * 2.9, 1.9, 1.59, 0, Math.PI); });

  // --- фонарь кабины с уткой
  part(M.steel, ring(1.72, 0.14), 0, 3.35, 4.6, HALF); [0, HALF].forEach(a => part(M.steel, new THREE.TorusGeometry(1.64, 0.055, 10, 48, Math.PI), 0, 3.35, 4.6, 0, a));
  part(M.dark, cyl(1.6, 1.6, 0.1, 40), 0, 3.38, 4.6);
  part(M.duck, new THREE.SphereGeometry(0.62, 32, 22), 0, 3.98, 4.8); part(M.duck, new THREE.SphereGeometry(0.42, 32, 22), 0, 4.62, 4.35); part(M.red, new THREE.ConeGeometry(0.17, 0.36, 16), 0, 4.56, 3.9, -HALF); part(M.duck, new THREE.ConeGeometry(0.26, 0.6, 16), 0, 4.2, 5.4, 0.9);
  [-1, 1].forEach(s => part(M.rubber, new THREE.SphereGeometry(0.07, 12, 8), s * 0.22, 4.74, 4.02));
  const glass = new THREE.Mesh(new THREE.SphereGeometry(1.62, 48, 20, 0, Math.PI * 2, 0, HALF), std({ color: 0xbfe0ff, transparent: true, opacity: 0.1, roughness: 0.12, metalness: 0, envMapIntensity: 0.5, depthWrite: false })); glass.position.set(0, 3.35, 4.6);

  // --- спускаемый аппарат: обгоревший колокол
  spin(M.scorched, [[2.35, 7.85], [2.7, 8.1], [3.05, 8.7], [3.35, 9.4], [3.6, 10.1], [3.78, 10.8], [3.84, 11.2]]); part(M.dark, ring(3.86, 0.13), 0, 0, 11.25);
  [0.5, Math.PI - 0.5].forEach(a => window_(3.36, a, 9.3, -0.38, 0.85));

  // --- приборный отсек: белые листы, рёбра радиатора, золотая фольга, юбка
  spin(M.white, [[3.84, 11.3], [3.95, 11.45], [3.95, 13.2], [3.95, 15], [3.95, 16.6]]); [11.5, 13.25].forEach(z => part(M.steel, ring(3.97, 0.06), 0, 0, z));
  around(72, 4.02, (x, y, a) => { if (Math.abs(Math.sin(a)) > 0.58) part(M.white, box(0.3, 0.07, 2.9), x, y, 14.9, 0, 0, a); });
  spin(M.gold, [[3.95, 16.6], [4.05, 16.75], [4.0, 17.2], [4.1, 17.7], [4.0, 18.1]]); [16.6, 18.1].forEach(z => part(M.dark, ring(4.05, 0.1), 0, 0, z));
  spin(M.white, [[4.0, 18.1], [4.2, 18.7], [4.55, 19.3], [4.65, 19.6]]); part(M.red, ring(4.64, 0.13), 0, 0, 19.62); spin(M.dark, [[4.6, 19.65], [3.6, 19.5], [1.2, 19.5], [0.02, 19.5]]);

  // --- двигатели
  const bell = (r, len) => new THREE.LatheGeometry(Array.from({ length: 20 }, (_, i) => v2(r * (0.34 + 0.66 * Math.sqrt(i / 19)), len * i / 19)), 56);
  part(M.nozzle, bell(1.5, 2.6), 0, 0, 19.7, HALF); [0.5, 1.1, 1.7, 2.3].forEach(d => part(M.dark, ring(1.5 * (0.34 + 0.66 * Math.sqrt(d / 2.6)) + 0.03, 0.05, 56), 0, 0, 19.7 + d)); part(M.dark, cyl(0.7, 0.9, 0.7, 32), 0, 0, 19.7, HALF);
  around(4, 2.95, (x, y) => { part(M.nozzle, bell(0.55, 1.1), x, y, 19.6, HALF); part(M.steel, cyl(0.3, 0.42, 0.5, 20), x, y, 19.6, HALF); }, 0.785);
  around(4, 2.6, (x, y) => part(M.gold, new THREE.SphereGeometry(0.62, 28, 20), x, y, 19.75)); around(8, 1.9, (x, y, a) => tube(M.steel, [[x * 0.5, y * 0.5, 19.9], [x * 0.8, y * 0.8, 20.25], [x * 1.25, y * 1.25, 19.7]], 0.05, 14), 0.39);

  // --- маневровые двигатели, поручни, трубы, антенны
  around(4, 4.15, (x, y, a) => { const m = new THREE.Matrix4().makeRotationZ(a).setPosition(x, y, 12.4); part(M.dark, box(0.5, 0.9, 0.9), 0, 0, 0, 0, 0, 0, m); [[0, 0.6, 0, 0, 0], [0, -0.6, 0, Math.PI, 0], [0, 0, 0.6, HALF, 0], [0, 0, -0.6, -HALF, 0]].forEach(([X, Y, Z, rx]) => part(M.nozzle, bell(0.2, 0.34), X + 0.1, Y * 0.75, Z * 0.75, rx, 0, 0, m)); }, 0.785);
  [0.62, Math.PI - 0.62].forEach(a => { const c = Math.cos(a), s = Math.sin(a), p = (r, z) => [c * r, s * r, z]; tube(M.red, [p(3.9, 11.9), p(4.3, 12.0), p(4.35, 12.6), p(4.35, 15.6), p(4.3, 16.2), p(3.9, 16.3)], 0.06); });
  [-0.35, -0.5, -0.62].forEach((a, i) => [1, -1].forEach(s => { const p = (r, z) => [s * Math.cos(a) * r, Math.sin(a) * r, z]; tube([M.steel, M.dark, M.gold][i], [p(3.6, 6.2), p(3.3, 7.4), p(3.1, 8.2), p(3.75, 9.8), p(4.1, 11.2), p(4.12, 13), p(4.12, 16.4)], 0.07, 70); }));
  tube(M.steel, [[1.6, 2.8, 6], [2.3, 4.6, 6.2], [2.8, 6.2, 5.6]], 0.07, 20); part(M.steel, new THREE.LatheGeometry(Array.from({ length: 16 }, (_, i) => v2(i * 0.085, (i * 0.085) ** 2 * 0.36)), 40), 2.85, 6.3, 5.5, -1.0, 0, -0.35); part(M.dark, cyl(0.03, 0.03, 0.9, 8), 2.98, 6.5, 5.1, -1.0, 0, -0.35);
  [-1, 1].forEach(s => { part(M.steel, cyl(0.025, 0.05, 4.4, 8), s * 1.5, 5.6, 18.2, 0, 0, -s * 0.35); part(s > 0 ? M.lampG : M.lampR, new THREE.SphereGeometry(0.13, 14, 10), s * 2.25, 7.7, 18.2); });

  // --- солнечные крылья: по три рамы на шарнирах, с подкосами
  [-1, 1].forEach(s => {
    part(M.steel, cyl(0.16, 0.16, 2, 16), s * 4.9, 0, 15.2, 0, 0, HALF); part(M.dark, new THREE.SphereGeometry(0.38, 20, 14), s * 4.2, 0, 15.2);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Matrix4().makeTranslation(s * (8 + i * 4.75), 0, 15.2).multiply(new THREE.Matrix4().makeRotationX(-0.45)).multiply(new THREE.Matrix4().makeRotationY(i % 2 ? 0.07 : -0.07));
      part(M.dark, box(4.5, 0.06, 4.9), 0, -0.03, 0, 0, 0, 0, m); [-1.13, 1.13].forEach(x => [-1.2, 1.2].forEach(z => part(M.cells, new THREE.PlaneGeometry(2.14, 2.28), x, 0.012, z, -HALF, 0, 0, m)));
      [[0, 2.48, 4.6, 0.12], [0, -2.48, 4.6, 0.12], [2.27, 0, 0.12, 5], [-2.27, 0, 0.12, 5]].forEach(([x, z, w, d]) => part(M.steel, box(w, 0.16, d), x, 0, z, 0, 0, 0, m));
      [-1.7, 1.7].forEach(z => part(M.gold, cyl(0.1, 0.1, 0.5, 12), s * 2.37, 0, z, 0, 0, HALF, m)); part(M.steel, cyl(0.045, 0.045, 6.2, 8), 0, -0.14, 0, HALF, 0, 0.75, m);
    }
  });

  // --- багажник на крыше: чемодан, ковёр, табуретка
  [-1, 1].forEach(s => tube(M.dark, [[s * 1.7, 3.5, 11.9], [s * 1.7, 4.45, 12.1], [s * 1.7, 4.5, 13], [s * 1.7, 4.5, 15.6], [s * 1.7, 4.45, 16.1], [s * 1.7, 3.5, 16.3]], 0.075)); [12.3, 13.3, 14.3, 15.3, 16].forEach(z => part(M.dark, cyl(0.06, 0.06, 3.5, 10), 0, 4.48, z, 0, 0, HALF));
  part(M.leather, box(1.5, 0.75, 2.2), 0.75, 4.95, 13.3, 0, 0.1); [-0.6, 0.6].forEach(z => part(M.dark, box(1.56, 0.8, 0.14), 0.75 + z * 0.1, 4.95, 13.3 + z, 0, 0.1)); tube(M.dark, [[1.55, 4.95, 13], [1.75, 5.05, 13.1], [1.75, 5.05, 13.4], [1.55, 4.95, 13.5]], 0.05, 16);
  part(M.carpet, cyl(0.42, 0.42, 3.9, 32), -1.05, 4.97, 14.1, HALF, 0, 0.06); [12.9, 15.2].forEach(z => part(M.wood, ring(0.44, 0.04, 32), -1.05, 4.97, z));
  part(M.wood, box(1.25, 0.14, 1.25), 0.7, 4.65, 15.3, 0, 0.35); [-1, 1].forEach(a => [-1, 1].forEach(b => part(M.wood, cyl(0.07, 0.09, 1.15, 10), 0.7 + (a * Math.cos(0.35) + b * Math.sin(0.35)) * 0.47, 5.25, 15.3 + (b * Math.cos(0.35) - a * Math.sin(0.35)) * 0.47)));

  // --- надписи. Лист загибается по борту: L вдоль корабля, H по дуге, side — правый или левый борт
  const bend = (L, H, R, side, z0, a0) => { const g = new THREE.PlaneGeometry(L, H, 1, 24), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = a0 + p.getY(i) / R; p.setXYZ(i, side * Math.cos(a) * R, Math.sin(a) * R, z0 - side * p.getX(i)); } g.computeVertexNormals(); return g; };
  const decal = (w, h, draw) => std({ map: canvasTexture(w, h, g => { g.textAlign = 'center'; g.textBaseline = 'middle'; draw(g); }), transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
  const name = decal(1024, 320, g => { g.fillStyle = '#b02d1c'; g.font = `800 250px ${FONT}`; g.fillText('АВОСЬ', 512, 130, 960); g.fillStyle = '#23282a'; g.font = `700 104px ${FONT}`; g.fillText('прокат кораблей', 512, 272, 980); });
  const learner = decal(512, 512, g => { g.beginPath(); g.moveTo(256, 30); g.lineTo(492, 450); g.lineTo(20, 450); g.closePath(); g.lineJoin = 'round'; g.fillStyle = '#f4f1e6'; g.fill(); g.strokeStyle = '#c22a1a'; g.lineWidth = 44; g.stroke(); g.fillStyle = '#16181a'; g.font = `800 270px ${FONT}`; g.fillText('У', 256, 318); });
  const plaster = decal(512, 200, g => { g.fillStyle = '#d9a679'; g.beginPath(); g.roundRect(10, 20, 492, 160, 78); g.fill(); g.fillStyle = '#e9c49d'; g.fillRect(176, 26, 160, 148); g.fillStyle = 'rgba(110,70,40,.55)'; for (let i = 0; i < 24; i++) { g.beginPath(); g.arc(60 + (i % 4) * 28 + (i > 11 ? 308 : 0), 62 + Math.floor(i % 12 / 4) * 38, 5, 0, 7); g.fill(); } });
  const put = (mat, geo) => { if (!bins.has(mat)) bins.set(mat, []); bins.get(mat).push(geo.toNonIndexed()); };
  [1, -1].forEach(s => { put(name, bend(3.45, 1.08, 4.0, s, 14.85, 0.34)); put(plaster, bend(1.7, 0.66, 4.01, s, 12.3, -0.22)); put(learner, bend(1.5, 1.5, 3.99, s, 12.35, 0.34)); });

  // --- склейка
  bins.forEach((list, mat) => { const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = m.receiveShadow = !mat.transparent && !mat.isMeshBasicMaterial; ship.add(m); });
  ship.add(glass); ship.visible = false;
  return ship;
}

// Что вылетает из корабля при аварии: утка, чемодан, табуретка
export function makeLuggage() {
  const mat = (color, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, roughness }), mesh = (list, m) => list.map(([geo, x, y, z, rx = 0, rz = 0]) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.rotation.set(rx, 0, rz); return q; });
  const group = (...parts) => { const g = new THREE.Group(); g.add(...parts.flat()); return g; }, ball = r => new THREE.SphereGeometry(r, 32, 22), box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const duck = group(mesh([[ball(1), 0, 0, 0], [ball(0.66), 0, 1.05, 0.72], [new THREE.ConeGeometry(0.4, 1, 20), 0, 0.4, -1, -0.8]], mat(0xe0a010, 0.4)), mesh([[new THREE.ConeGeometry(0.27, 0.55, 18), 0, 0.97, 1.5, Math.PI / 2]], mat(0xd8481a)), mesh([[ball(0.1), 0.28, 1.25, 1.28], [ball(0.1), -0.28, 1.25, 1.28]], mat(0x111111, 0.2)));
  const suitcase = group(mesh([[box(2.4, 1.6, 0.7), 0, 0, 0]], mat(0x7a4526)), mesh([[box(0.2, 1.66, 0.76), -0.7, 0, 0], [box(0.2, 1.66, 0.76), 0.7, 0, 0], [new THREE.TorusGeometry(0.34, 0.07, 10, 24, Math.PI), 0, 0.8, 0]], mat(0x2a2320)));
  const stool = group(mesh([[box(1.5, 0.16, 1.5), 0, 0.7, 0], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => [new THREE.CylinderGeometry(0.08, 0.11, 1.4, 12), x * 0.58, 0, z * 0.58])], mat(0xb98a52, 0.75)));
  return [duck, suitcase, stool];
}

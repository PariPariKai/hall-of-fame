// Стыковка: кабина вокруг камеры. Отдельная сцена поверх космоса: рама окна, пульт, тумблеры, утка на верёвочке, струи двигателей.
// Координаты задаются в точках экрана 1920×1080 (функция at), поэтому экраны пульта из HTML точно ложатся в железные рамки.
import * as THREE from 'three';
import { canvasTexture, softDot } from './dock-space.js';

const D = 1.2, HALF_H = Math.tan(THREE.MathUtils.degToRad(25)), HALF_W = HALF_H * 16 / 9;
const at = (x, y, z = -D) => new THREE.Vector3((x / 960 - 1) * HALF_W * -z, (1 - y / 540) * HALF_H * -z, z);
const size = (px, z = -D) => px / 540 * HALF_H * -z;

// Экраны пульта: [x, y, ширина, высота]. Те же числа в dock.page.css
export const SCREENS = { board: [520, 20, 880, 142], nav: [92, 842, 350, 212], keys: [506, 842, 908, 212], speed: [1478, 842, 350, 212] };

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

export function makeCockpit(env, rng = Math.random) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 20);
  scene.environment = env; scene.environmentIntensity = 0.16;

  // крашеный металл, как внутри старых станций
  const paint = (base, wear) => canvasTexture(1024, 1024, g => {
    g.fillStyle = base; g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 26000; i++) { g.fillStyle = `rgba(${rng() < 0.5 ? '0,0,0' : '255,255,255'},${rng() * 0.05})`; g.fillRect(rng() * 1024, rng() * 1024, 1 + rng() * 3, 1 + rng() * 2); }
    for (let i = 0; i < wear; i++) { g.strokeStyle = `rgba(215,222,214,${0.05 + rng() * 0.14})`; g.lineWidth = 0.6 + rng(); g.beginPath(); const x = rng() * 1024, y = rng() * 1024; g.moveTo(x, y); g.lineTo(x + (rng() - 0.5) * 90, y + (rng() - 0.5) * 40); g.stroke(); }
    for (let i = 0; i < 14; i++) { const x = rng() * 1024, y = rng() * 1024, r = 40 + rng() * 130, s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, 'rgba(30,28,20,.16)'); s.addColorStop(1, 'rgba(30,28,20,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); }
  }, { repeat: [1.6, 1.6] });
  const green = new THREE.MeshStandardMaterial({ map: paint('#64796f', 190), roughness: 0.62, metalness: 0.25 });
  const panel = new THREE.MeshStandardMaterial({ map: paint('#4c5d57', 120), roughness: 0.66, metalness: 0.25 });
  const black = new THREE.MeshStandardMaterial({ color: 0x15181a, roughness: 0.5, metalness: 0.4 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xb9bfbd, roughness: 0.28, metalness: 1 });
  const add = (geo, mat, pos, parent = scene) => { const m = new THREE.Mesh(geo, mat); if (pos) m.position.copy(pos); parent.add(m); return m; };
  const slab = (shape, back, front, mat, bevel = 0.006) => add(new THREE.ExtrudeGeometry(shape, { depth: front - back, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 8 }), mat, new THREE.Vector3(0, 0, back));

  // --- рама с окном, стойки, резиновый уплотнитель
  const WINDOW = [[58, 150], [165, 46], [440, 46], [498, 184], [1422, 184], [1480, 46], [1755, 46], [1862, 150], [1862, 706], [1790, 792], [130, 792], [58, 706]];
  const frame = new THREE.Shape(); [[-1.5, -1], [1.5, -1], [1.5, 1], [-1.5, 1]].forEach(([x, y], i) => (i ? frame.lineTo(x, y) : frame.moveTo(x, y))); frame.closePath();
  frame.holes.push(poly(WINDOW, 46, -D, new THREE.Path()));
  slab(frame, -D - 0.075, -D, green, 0.008);
  const seal = poly(WINDOW.map(([x, y]) => [960 + (x - 960) * 1.02, 440 + (y - 440) * 1.02]), 46, -D - 0.08); seal.holes.push(poly(WINDOW.map(([x, y]) => [960 + (x - 960) * 0.975, 440 + (y - 440) * 0.965]), 40, -D - 0.08, new THREE.Path()));
  slab(seal, -D - 0.1, -D - 0.085, black, 0.004);
  [[498, 184, 392, 800], [1422, 184, 1528, 800]].forEach(([x1, y1, x2, y2]) => {
    const a = at(x1, y1, -D - 0.03), b = at(x2, y2, -D - 0.03), s = add(new THREE.BoxGeometry(size(30), a.distanceTo(b), 0.07), green, a.clone().lerp(b, 0.5)); s.rotation.z = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
  });

  // --- пульт снизу и табло сверху
  const dash = poly([[-60, 812], [1980, 812], [1980, 1180], [-60, 1180]], 10, -D + 0.05); slab(dash, -D, -D + 0.05, panel, 0.012);
  const lip = add(new THREE.CylinderGeometry(0.028, 0.028, 2.4, 24), black, at(960, 808, -D + 0.04)); lip.rotation.z = Math.PI / 2;
  Object.entries(SCREENS).forEach(([id, r]) => {
    const z = id === 'board' ? -D + 0.035 : -D + 0.075;
    const s = poly(rect(r, 17), 20, z); slab(s, z - 0.05, z - 0.012, black, 0.005);
    const b = poly(rect(r, 15), 18, z); b.holes.push(poly(rect(r, 1), 10, z, new THREE.Path())); slab(b, z - 0.012, z, black, 0.004);
  });

  // --- винты, тумблеры, лампочки, крутилки
  const screw = (x, y, z) => { const s = add(new THREE.CylinderGeometry(size(7), size(7), 0.006, 14), chrome, at(x, y, z)); s.rotation.x = Math.PI / 2; const k = add(new THREE.BoxGeometry(size(11), 0.002, size(2)), black, new THREE.Vector3(0, 0.0032, 0), s); k.rotation.y = rng() * 3; };
  [[30, 90], [30, 400], [30, 700], [1890, 90], [1890, 400], [1890, 700], [300, 24], [460, 24], [1460, 24], [1620, 24]].forEach(([x, y]) => screw(x, y, -D + 0.01));
  [[40, 840], [40, 1052], [1880, 840], [1880, 1052]].forEach(([x, y]) => screw(x, y, -D + 0.064));
  const lamps = [];
  const bulb = (x, y, color, z = -D + 0.068, r = 9) => { const m = new THREE.MeshBasicMaterial({ color }); add(new THREE.SphereGeometry(size(r), 14, 10), m, at(x, y, z)); const ring = add(new THREE.TorusGeometry(size(r + 2), size(2.5), 8, 20), chrome, at(x, y, z)); ring.renderOrder = 1; lamps.push({ m, color: new THREE.Color(color), ph: rng() * 9, sp: 0.3 + rng() * 1.6 }); };
  [[474, 862, 0xffb340], [474, 900, 0x7dffb0], [474, 938, 0xff4a2e], [1446, 862, 0x7dffb0], [1446, 900, 0xffb340], [1446, 938, 0xffb340]].forEach(a => bulb(...a));
  const toggles = [];
  const toggle = (x, y) => { const b = add(new THREE.CylinderGeometry(size(11), size(12), 0.01, 18), chrome, at(x, y, -D + 0.066)); b.rotation.x = Math.PI / 2; const t = new THREE.Group(); t.position.copy(at(x, y, -D + 0.07)); scene.add(t); add(new THREE.CylinderGeometry(size(5.5), size(3.5), 0.035, 12), chrome, new THREE.Vector3(0, 0.017, 0), t); add(new THREE.SphereGeometry(size(6), 12, 10), chrome, new THREE.Vector3(0, 0.035, 0), t); t.rotation.x = rng() < 0.5 ? 0.75 : 2.2; toggles.push(t); };
  [[474, 985], [474, 1036], [1446, 985], [1446, 1036], [56, 900], [56, 960], [1864, 900], [1864, 960]].forEach(a => toggle(...a));

  // --- наклейки
  const tape = (text, x, y, h, { bg = '#15181a', fg = '#e9e6da', rot = 0, z = -D + 0.064 } = {}) => {
    const w = text.length * h * 0.5 + h * 0.9, t = canvasTexture(Math.round(w * 6), Math.round(h * 6), (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = fg; g.font = `700 ${H * 0.74}px "Sofia Sans Extra Condensed", "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H * 0.54, W * 0.92); });
    const m = add(new THREE.PlaneGeometry(size(w), size(h)), new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 }), at(x, y, z)); m.rotation.z = rot;
  };
  const wall = -D + 0.0095;
  tape('НЕ ТРОГАТЬ', 29, 250, 24, { bg: '#a5301d', rot: Math.PI / 2, z: wall }); tape('ОКНО НЕ ОТКРЫВАТЬ', 1891, 250, 24, { bg: '#a5301d', rot: -Math.PI / 2, z: wall });
  tape('ТУТ БЫЛ КОТ', 1891, 560, 22, { bg: '#d8d3bd', fg: '#2a2c2a', rot: -Math.PI / 2 + 0.03, z: wall }); tape('ЧАЙ СТАВИТЬ СЮДА', 29, 560, 22, { bg: '#d8d3bd', fg: '#2a2c2a', rot: Math.PI / 2 - 0.02, z: wall });

  // --- утка: показывает, куда нас толкнуло
  const duck = new THREE.Group(), pivot = at(262, 30, -D + 0.06); duck.position.copy(pivot); scene.add(duck);
  const yellow = new THREE.MeshStandardMaterial({ color: 0xffc21a, roughness: 0.38 }), orange = new THREE.MeshStandardMaterial({ color: 0xff6a14, roughness: 0.45 });
  const L = 0.13, toy = new THREE.Group(); toy.position.y = -L; duck.add(toy);
  add(new THREE.CylinderGeometry(0.0011, 0.0011, L, 6), black, new THREE.Vector3(0, -L / 2, 0), duck);
  const ball = (r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = add(new THREE.SphereGeometry(r, 24, 18), mat, new THREE.Vector3(x, y, z), toy); m.scale.set(sx, sy, sz); return m; };
  ball(0.034, yellow, 0, -0.052, 0, 1.25, 0.9, 1); ball(0.024, yellow, 0.02, -0.014, 0); ball(0.014, yellow, -0.042, -0.04, 0, 1.1, 0.8, 0.8).rotation.z = -0.7;
  ball(0.011, orange, 0.045, -0.018, 0, 1.3, 0.45, 1); [-1, 1].forEach(s => { ball(0.0042, black, 0.036, -0.007, s * 0.013); ball(0.018, yellow, -0.006, -0.048, s * 0.03, 1.3, 0.8, 0.5); });
  toy.rotation.y = -0.5; toy.scale.setScalar(1.15);
  const swing = { a: 0.15, b: 0, va: 0, vb: 0 };

  // --- струи двигателей за окном
  const dot = softDot(), puffs = Array.from({ length: 110 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, transparent: true, depthWrite: false })); s.visible = false; s.userData = { v: new THREE.Vector3(), life: 0, max: 1, s: 1 }; scene.add(s); return s; });
  const nozzle = { left: [[1830, 300, -1, 0.1], [1830, 600, -1, -0.1]], right: [[90, 300, 1, 0.1], [90, 600, 1, -0.1]], up: [[560, 800, 0.1, 1], [1360, 800, -0.1, 1]], down: [[620, 190, 0.1, -1], [1300, 190, -0.1, -1]], plus: [[150, 770, 0.5, 0.2], [1770, 770, -0.5, 0.2]], minus: [[700, 790, 0, 0.25], [1220, 790, 0, 0.25]] };
  let puffAt = 0;

  // --- свет кабины
  const hemi = new THREE.HemisphereLight(0xcfe0e6, 0x5a4630, 1.9); scene.add(hemi);
  const lampTop = new THREE.PointLight(0xffe0b0, 0.9, 3, 1.6); lampTop.position.set(0, 0.35, -0.55); scene.add(lampTop);
  const amber = new THREE.PointLight(0xffa640, 0.35, 2, 1.8); amber.position.set(0, -0.36, -0.95); scene.add(amber);
  const blue = new THREE.DirectionalLight(0x7fb4ff, 0.7); blue.position.set(-0.4, -0.3, -1); scene.add(blue);
  const siren = new THREE.PointLight(0xff2412, 0, 4, 1.2); siren.position.set(0.2, 0.2, -0.5); scene.add(siren);
  let power = 1;

  return {
    scene, camera,
    puff(cmd, force = 1) {
      (nozzle[cmd] || []).forEach(([x, y, dx, dy]) => {
        for (let i = 0; i < 4 + force * 5; i++) {
          const s = puffs[puffAt = (puffAt + 1) % puffs.length], z = -1.5 - rng() * 0.5;
          s.position.copy(at(x, y, z)); s.userData.v.set(dx * (0.9 + rng()) + (rng() - 0.5) * 0.35, dy * (0.9 + rng()) + (rng() - 0.5) * 0.35, -rng() * 0.8);
          s.userData.life = 0; s.userData.max = 0.45 + rng() * 0.5; s.userData.s = 0.1 + rng() * 0.16; s.visible = true;
        }
      });
      toggles[Math.floor(rng() * toggles.length)].rotation.x = rng() < 0.5 ? 0.75 : 2.2;
    },
    kick(x, y) { swing.va -= x * 5; swing.vb += y * 4; },
    tick(dt, t, { alarm = false, dark = false, ax = 0 }) {
      power += ((dark ? 0.05 : 1) - power) * Math.min(1, dt * (dark ? 14 : 3));
      const flick = dark && Math.sin(t * 37) * Math.sin(t * 13) > 0.82 ? 0.5 : 0, p = Math.max(power, flick);
      hemi.intensity = 0.16 + 1.74 * p; lampTop.intensity = 1.9 * p; amber.intensity = 0.5 * p;
      siren.intensity = alarm || dark ? 1.5 * Math.max(0, Math.sin(t * 5)) ** 2 : 0;
      lamps.forEach(l => l.m.color.copy(l.color).multiplyScalar(p * (Math.sin(t * l.sp + l.ph) > -0.3 ? 2.2 : 0.12) + 0.03));
      swing.va += (-swing.a * 22 - swing.va * 0.5 - ax * 6) * dt; swing.a += swing.va * dt; swing.vb += (-swing.b * 22 - swing.vb * 0.6) * dt; swing.b += swing.vb * dt;
      swing.a = Math.max(-1, Math.min(1, swing.a)); swing.b = Math.max(-0.5, Math.min(0.5, swing.b));
      duck.rotation.set(swing.b, 0, swing.a + Math.sin(t * 0.8) * 0.03); toy.rotation.y = -0.5 + Math.sin(t * 0.35) * 0.5;
      puffs.forEach(s => {
        if (!s.visible) return; const u = s.userData; u.life += dt; const k = u.life / u.max; if (k >= 1) { s.visible = false; return; }
        s.position.addScaledVector(u.v, dt); s.scale.setScalar(u.s * (0.5 + k * 2.4)); s.material.opacity = 0.42 * (1 - k) ** 1.5; s.material.color.setRGB(0.9, 0.95, 1);
      });
    },
  };
}

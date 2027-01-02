// Стыковка: громада станции позади шлюза. Ступица с городом огней, два кольца, крылья на 400 метров, контейнеры и вывески.
// Ось станции — z, в плюс смотрит шлюз. Всё это дальше z = -110 и теней не бросает: карта теней занята шлюзом.
import * as THREE from 'three';
import { canvasTexture, truss } from './dock-space.js?v=3';

const FONT = '"Sofia Sans Extra Condensed", "Arial Narrow", sans-serif', TILE = 46;   // метров на одну плитку обшивки

export function makeMega(rng, tex) {
  const g = new THREE.Group(), o = new THREE.Object3D(), c = new THREE.Color(), blink = [];
  const windows = (n, share) => canvasTexture(512, 512, k => {   // светящиеся окна, этажами
    k.fillStyle = '#000'; k.fillRect(0, 0, 512, 512); const s = 512 / n;
    for (let y = 0; y < n; y++) { const busy = rng() < 0.3 ? 0.85 : share; for (let x = 0; x < n; x++) if (rng() < busy) { k.globalAlpha = 0.35 + rng() * 0.65; k.fillStyle = ['#ffce8a', '#ffba66', '#fff0d0', '#a8d2ff'][Math.floor(rng() * rng() * 4)]; k.fillRect((x + 0.24) * s, (y + 0.3) * s, s * 0.52, s * 0.36); } }
  });
  const night = windows(32, 0.16), tower = windows(10, 0.42);
  const hull = (u, v, lit = 1.5, tint = 0xb4b1a6) => {
    const m = new THREE.MeshStandardMaterial({ color: tint, map: tex.color.clone(), bumpMap: tex.bump.clone(), bumpScale: 3, roughness: 0.6, metalness: 0.3, emissive: 0xffffff, emissiveIntensity: lit, emissiveMap: night.clone() });
    [m.map, m.bumpMap, m.emissiveMap].forEach(t => { t.repeat.set(u, v); t.needsUpdate = true; }); return m;
  };
  const dark = new THREE.MeshStandardMaterial({ color: 0x30363a, roughness: 0.6, metalness: 0.6 }), steel = new THREE.MeshStandardMaterial({ color: 0x868f92, roughness: 0.5, metalness: 0.7 });
  const red = new THREE.MeshStandardMaterial({ color: 0xa8301c, roughness: 0.6 }), lamp = (col, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k) });
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; parent.add(m); return m; };
  // цилиндр вдоль оси: r1 — передний край, r2 — задний, z — где перёд
  const drum = (r1, r2, z, len, mat) => { const u = Math.round(6.28 * Math.max(r1, r2) / TILE), cap = 2 * r1 / TILE, m = add(new THREE.CylinderGeometry(r1, r2, len, 120), mat || [hull(u, len / TILE), hull(cap, cap), dark], 0, 0, z - len / 2); m.rotation.x = Math.PI / 2; return m; };

  // --- ступица уступами
  drum(20, 24, -106, 12); drum(36, 36, -117, 16); drum(38, 38, -133, 4, dark); drum(56, 56, -137, 62); drum(58.5, 58.5, -160, 6, red); drum(50, 50, -199, 30); drum(66, 66, -229, 90); drum(68, 68, -262, 8, dark); drum(44, 52, -319, 90); drum(24, 40, -409, 60);

  // --- город на ступице: башни наружу и навстречу нам
  const facade = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.35, emissive: 0xffffff, emissiveMap: tower, emissiveIntensity: 1.7 });
  const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), facade, 620);
  for (let i = 0; i < city.count; i++) {
    const a = rng() * Math.PI * 2, w = 3 + rng() * 6, tall = 4 + rng() ** 3 * 30; o.rotation.set(0, 0, a);
    if (i < 260) {   // на передних торцах
      const [lo, hi, z] = i < 90 ? [23, 33, -117] : i < 210 ? [41, 53, -137] : [59, 63, -229], r = lo + rng() * (hi - lo), h = tall * 0.5; o.position.set(Math.cos(a) * r, Math.sin(a) * r, z + h / 2 - 1); o.scale.set(w * 0.7, w * 0.8, h);
    } else {
      const [r, z0, len] = i < 430 ? [56, -140, 56] : i < 560 ? [66, -232, 84] : [47, -324, 80]; o.position.set(Math.cos(a) * (r + tall / 2 - 1), Math.sin(a) * (r + tall / 2 - 1), z0 - rng() * len); o.scale.set(tall, w, w);
    }
    o.updateMatrix(); city.setMatrixAt(i, o.matrix); city.setColorAt(i, c.setHSL(0.08 + rng() * 0.04, 0.05 + rng() * 0.08, 0.32 + rng() * 0.3));
  }
  city.receiveShadow = true; city.frustumCulled = false; g.add(city);

  // --- большое кольцо и малое, крутятся навстречу
  const wheel = (R, r, z, spokes, nodes) => {
    const w = new THREE.Group(); w.position.z = z; g.add(w);
    add(new THREE.TorusGeometry(R, r, 32, 260), hull(Math.round(6.28 * R / TILE), 2, 2), 0, 0, 0, w); add(new THREE.TorusGeometry(R, r * 1.06, 24, 260, 6.2832), steel, 0, 0, 0, w).scale.z = 0.16;
    for (let i = 0; i < nodes; i++) {
      const a = i / nodes * Math.PI * 2, x = Math.cos(a) * R, y = Math.sin(a) * R, n = add(new THREE.CylinderGeometry(r * 1.45, r * 1.45, r * 2.7, 40), [hull(4, 1, 2), hull(1, 1, 2), dark], x, y, 0, w); n.rotation.x = Math.PI / 2; n.rotation.y = a;
      const b = add(new THREE.SphereGeometry(1.5, 12, 8), lamp(0xff2a1a, 5), x, y, r * 1.6, w); blink.push([b, i / nodes * 2]);
      const band = add(new THREE.TorusGeometry(R, r * 1.03, 28, 6, 0.045), red, 0, 0, 0, w); band.rotation.z = a + Math.PI / nodes;
    }
    for (let i = 0; i < spokes; i++) { const a = (i + 0.5) / spokes * Math.PI * 2, len = R - 50, mid = R - len / 2; const s = add(new THREE.CylinderGeometry(r * 0.3, r * 0.42, len, 24), hull(1, 4, 2), Math.cos(a) * mid, Math.sin(a) * mid, 0, w); s.rotation.z = a - Math.PI / 2; const t = add(truss(len / 9, 1.3), steel, Math.cos(a) * mid, Math.sin(a) * mid, r * 0.5, w); t.scale.setScalar(9); t.rotation.z = a; }
    return w;
  };
  const big = wheel(212, 15, -178, 6, 12), small = wheel(142, 9, -345, 4, 8);

  // --- крылья и мачта на 800 метров, на них батареи, контейнеры и радиаторы
  const cells = canvasTexture(512, 512, k => { k.fillStyle = '#c99a4a'; k.fillRect(0, 0, 512, 512); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const s = k.createLinearGradient(x * 128, y * 128, x * 128 + 128, y * 128 + 128); s.addColorStop(0, '#2450a8'); s.addColorStop(1, '#0d1f52'); k.fillStyle = s; k.fillRect(x * 128 + 4, y * 128 + 4, 120, 120); } k.strokeStyle = 'rgba(190,205,235,.35)'; for (let i = 0; i < 512; i += 16) { k.beginPath(); k.moveTo(i, 0); k.lineTo(i, 512); k.stroke(); } }, { repeat: [5, 4] });
  const solar = new THREE.MeshStandardMaterial({ map: cells, roughness: 0.25, metalness: 0.55, emissive: 0x0a1a44, emissiveIntensity: 0.5, side: THREE.DoubleSide });
  const white = new THREE.MeshStandardMaterial({ color: 0xdfe2df, map: tex.color, roughness: 0.5, metalness: 0.2 });
  const crates = new THREE.InstancedMesh(new THREE.BoxGeometry(11, 4.6, 4.6), new THREE.MeshStandardMaterial({ map: canvasTexture(128, 64, k => { k.fillStyle = '#fff'; k.fillRect(0, 0, 128, 64); k.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 128; i += 8) k.fillRect(i, 0, 3, 64); }), roughness: 0.7 }), 440); let n = 0;
  const paint = [0xa83a24, 0x2f5f8a, 0xc98a2a, 0x4d6b48, 0xb9b4a4, 0x6d3a52];
  [0, Math.PI, Math.PI / 2, -Math.PI / 2].forEach((a, side) => {
    const arm = new THREE.Group(); arm.position.z = -274; arm.rotation.z = a; g.add(arm); const len = side < 2 ? 340 : 270;
    const t = add(truss(len / 11, 1.2), steel, 60 + len / 2, 0, 0, arm); t.scale.setScalar(11);
    const tip = add(new THREE.SphereGeometry(2.6, 16, 10), lamp(side === 1 ? 0xff2a1a : 0x2aff6a, 5), 62 + len, 0, 0, arm); blink.push([tip, side / 4]);
    for (let i = 0; i < 110; i++) { const col = Math.floor(i / 10), row = i % 10; o.position.set(78 + col * 11.6, [-1, 1][row % 2] * (9.5 + Math.floor(row / 2) * 4.9), 3); o.rotation.set(0, 0, 0); o.scale.setScalar(rng() < 0.14 ? 0 : 1); o.updateMatrix(); arm.updateMatrix(); crates.setMatrixAt(n, o.matrix.premultiply(arm.matrix)); crates.setColorAt(n++, c.set(paint[Math.floor(rng() * paint.length)])); }
    for (let i = 0; i < 2; i++) for (const up of [-1, 1]) side < 2 ? add(new THREE.BoxGeometry(76, 62, 1), solar, 252 + i * 84 + 20, up * 41, 0, arm) : add(new THREE.BoxGeometry(38, 44, 1), white, 246 + i * 46, up * 31, 0, arm);
  });
  crates.frustumCulled = false; g.add(crates);

  // --- вывески
  const neon = (text, color, w, x, y, z, k = 1.9) => {
    const W = 1024, H = 256, map = canvasTexture(W, H, q => { q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = `800 210px ${FONT}`; q.lineJoin = 'round'; q.shadowColor = '#fff'; q.shadowBlur = 26; q.fillStyle = '#fff'; q.fillText(text, W / 2, H / 2 + 14, W - 70); });
    const s = new THREE.Group(), h = w * H / W; s.position.set(x, y, z); g.add(s);
    add(new THREE.BoxGeometry(w, h, 1.4), dark, 0, 0, -1.6, s); [-1, 1].forEach(i => { add(new THREE.BoxGeometry(w + 2, 0.9, 2.4), steel, 0, i * h / 2, -1.2, s); add(new THREE.BoxGeometry(0.9, h, 2.4), steel, i * w / 2, 0, -1.2, s); });
    const len = Math.hypot(x, y), leg = add(truss(len / 4, 1), steel, x / 2, y / 2, z - 5); leg.scale.setScalar(4); leg.rotation.z = Math.atan2(y, x);
    const m = new THREE.MeshBasicMaterial({ map, transparent: true, color: new THREE.Color(color).multiplyScalar(k), depthWrite: false }); add(new THREE.PlaneGeometry(w, h), m, 0, 0, 0.2, s); return [m, m.color.clone()];
  };
  neon('ПРИЧАЛ-7', 0xffb45a, 150, 0, 98, -150, 1.45); neon('ШИНОМОНТАЖ', 0x59c8ff, 92, -112, 54, -152); const food = neon('ШАУРМА 24', 0xff4a3a, 92, 112, -52, -152);

  // --- челноки снуют туда-сюда
  const taxi = Array.from({ length: 9 }, (_, i) => { const m = add(new THREE.SphereGeometry(0.9, 10, 8), lamp(i % 3 ? 0xfff0cc : 0x8fd0ff, 4)), body = add(new THREE.CapsuleGeometry(1.5, 5, 6, 14), white, 0, 0, 0); return { m, body, r: 90 + rng() * 190, z: -60 - rng() * 220, s: (0.02 + rng() * 0.04) * (i % 2 ? 1 : -1), a: rng() * 7, tilt: rng() * 0.8 }; });
  const at = (p, a, v) => v.set(Math.cos(a) * p.r, Math.sin(a) * p.r * Math.cos(p.tilt), p.z + Math.sin(a) * p.r * Math.sin(p.tilt)), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), w = new THREE.Vector3();

  g.userData.tick = (dt, t) => {
    big.rotation.z += dt * 0.012; small.rotation.z -= dt * 0.02;
    blink.forEach(([m, ph]) => { m.visible = ((t * 0.6 + ph) % 1) < 0.2; });
    const bad = Math.sin(t * 23) * Math.sin(t * 7.3) > 0.55 && t % 9 < 2.2; food[0].color.copy(food[1]).multiplyScalar(bad ? 0.15 : 1);   // шаурма моргает, как положено
    taxi.forEach(p => { p.a += dt * p.s; at(p, p.a, v); at(p, p.a + 0.01 * Math.sign(p.s), w); p.body.position.copy(v); w.sub(v).normalize(); p.body.quaternion.setFromUnitVectors(up, w); p.m.position.copy(v).addScaledVector(w, 4.4); });
  };
  return g;
}

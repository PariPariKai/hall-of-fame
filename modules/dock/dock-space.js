// Стыковка: космос снаружи. Звёзды, планета, станция, маяки коридора, взрыв. Всё рисуется кодом, картинок нет.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeShip, makeLuggage } from './dock-ship.js?v=3';
import { makeMega } from './dock-mega.js?v=3';

export const SUN = new THREE.Vector3(0.72, 0.42, 0.55).normalize();   // откуда светит солнце

const NOISE = /* glsl */`
  float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
    return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm(vec3 p, int n){ float a = .5, s = 0.; for (int i = 0; i < 9; i++) { if (i >= n) break; s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
`;

// Тяжёлый шум считаем один раз в текстуру-развёртку сферы, дальше карта рисует её почти бесплатно
function bake(renderer, width, body) {
  const target = new THREE.WebGLRenderTarget(width, width / 2, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, anisotropy: 8, depthBuffer: false });
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 vUv; ${NOISE}
      void main(){ float lon = vUv.x * 6.2831853, lat = (vUv.y - .5) * 3.14159265;
        vec3 d = vec3(-cos(lon) * cos(lat), sin(lat), sin(lon) * cos(lat)); ${body} }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(quad);
  const old = renderer.getRenderTarget();
  renderer.setRenderTarget(target); renderer.render(scene, new THREE.Camera()); renderer.setRenderTarget(old);
  mat.dispose(); quad.geometry.dispose();
  return target.texture;
}

// ===================== небо =====================
function makeSky(renderer, rng) {
  const group = new THREE.Group();
  const milky = bake(renderer, 2048, `
    float band = exp(-pow(dot(d, normalize(vec3(.35, .8, .45))) * 3.4, 2.));
    float cloud = fbm(d * 3.2 + 4., 7), dust = smoothstep(.42, .62, fbm(d * 5. + 20., 7));
    vec3 c = mix(vec3(.16, .2, .34), vec3(.42, .31, .25), fbm(d * 1.6 + 9., 4));
    gl_FragColor = vec4(c * band * pow(cloud, 1.6) * (1. - dust * .8) * 1.5, 1.);`);
  group.add(new THREE.Mesh(new THREE.SphereGeometry(30000, 48, 32), new THREE.MeshBasicMaterial({ map: milky, side: THREE.BackSide, depthWrite: false, color: 0x8a8a8a })));

  const N = 7000, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), v = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    v.set(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1).normalize().multiplyScalar(28000).toArray(pos, i * 3);
    const big = rng() ** 9;
    c.setHSL(rng() < 0.5 ? 0.6 : 0.08, 0.5 * rng(), 0.75).multiplyScalar(0.25 + big * 3.2).toArray(col, i * 3);
    size[i] = 1.5 + big * 3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  group.add(new THREE.Points(geo, new THREE.ShaderMaterial({
    vertexShader: 'attribute float size; attribute vec3 color; varying vec3 vC; void main(){ vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_PointSize = size; }',
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * smoothstep(1., .2, r), 1.); }',
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  })));
  return group;
}

// ===================== планета =====================
function makePlanet(renderer) {
  const R = 9000;
  const map = bake(renderer, Math.min(8192, renderer.capabilities.maxTextureSize), `
    vec3 w = d + .35 * vec3(fbm(d * 2. + 3., 6), fbm(d * 2. + 11., 6), fbm(d * 2. + 31., 6));
    float h = fbm(w * 2.1 + 1.7, 10);
    vec3 q = d * vec3(1., 1.7, 1.), k = vec3(fbm(q * 1.7 + 40., 5), fbm(q * 1.7 + 50., 5), fbm(q * 1.7 + 60., 5));
    q += .95 * k; q += .16 * vec3(fbm(q * 7. + 4., 5), fbm(q * 7. + 14., 5), fbm(q * 7. + 24., 5));
    float cloud = fbm(q * 3.4, 10) * .78 + fbm(d * 46. + k * 9., 5) * .22;
    float city = pow(noise(d * 420.), 5.) * smoothstep(.45, .7, fbm(d * 14. + 5., 4)) * 2.5;
    gl_FragColor = vec4(h, cloud, city, 1.);`);
  const group = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, sun: { value: SUN }, t: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN, vP, vE, vU; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal);
      vec3 e = normalize(vec3(normal.z, 0., -normal.x) + vec3(1e-5)); vE = mat3(modelMatrix) * e; vU = mat3(modelMatrix) * cross(normal, e);
      vec4 p = modelMatrix * vec4(position,1.); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 sun; uniform float t; varying vec2 vUv; varying vec3 vN, vP, vE, vU;
      float puff(float c){ return smoothstep(.47, .7, c); }
      void main(){
        vec3 N = normalize(vN), V = normalize(cameraPosition - vP);
        vec2 toSun = vec2(dot(sun, vE), dot(sun, vU) * 2.), cu = vUv + vec2(t, 0.);      // куда по развёртке светит солнце
        vec3 s = texture2D(map, vUv).rgb; float raw = texture2D(map, cu).g, clouds = puff(raw);
        float relief = raw - texture2D(map, cu + toSun * .0011).g, hill = s.r - texture2D(map, vUv + toSun * .0006).r;
        float shade = puff(texture2D(map, cu + toSun * .0022).g);                         // тень облака на земле
        float land = smoothstep(.527, .535, s.r), lat = abs(vUv.y - .5) * 2.;
        vec3 sea = mix(vec3(.004, .018, .06), vec3(.015, .12, .17), smoothstep(.455, .53, s.r));
        vec3 ground = mix(vec3(.045, .075, .025), vec3(.23, .165, .09), smoothstep(.54, .66, s.r + lat * .03));
        ground = mix(ground, vec3(.66, .7, .74), smoothstep(.72, .86, lat + (s.r - .5)));
        ground *= 1. + clamp(hill * 26., -.6, .8);
        vec3 base = mix(sea, ground, land);
        float l = dot(N, sun), day = smoothstep(-.06, .32, l);
        float spec = pow(max(dot(reflect(-sun, N), V), 0.), 46.) * (1. - land) * (1. - clouds);
        vec3 c = base * (1. - shade * .55) * day * 2.1 + vec3(1., .78, .5) * spec * .8;
        vec3 cc = mix(vec3(.52, .6, .72), vec3(.98, .98, .97), clamp(.55 + relief * 11., 0., 1.));
        c = mix(c, cc * (day * .8 + .003), clouds * (.5 + .48 * smoothstep(.5, .78, raw)));
        c += vec3(1., .55, .2) * s.b * land * (1. - day) * (1. - clouds * .8) * .9;
        float rim = pow(1. - max(dot(N, V), 0.), 3.4);
        c += mix(vec3(.9, .35, .12), vec3(.2, .48, 1.), smoothstep(-.05, .25, l)) * rim * smoothstep(-.18, .2, l) * 1.05;
        gl_FragColor = vec4(c, 1.); }`,
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 160, 100), mat);
  ball.rotation.set(0.5, 2.2, 0.35);
  const air = new THREE.Mesh(new THREE.SphereGeometry(R * 1.022, 160, 100), new THREE.ShaderMaterial({
    uniforms: { sun: { value: SUN } }, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vN, vP; void main(){ vN = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position,1.); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `uniform vec3 sun; varying vec3 vN, vP; void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vP);
      float e = clamp(-dot(N, V) / .21, 0., 1.), l = dot(N, sun);
      gl_FragColor = vec4(mix(vec3(.9, .3, .1), vec3(.25, .55, 1.), smoothstep(-.05, .3, l)) * pow(e, 2.6) * smoothstep(-.2, .25, l) * 1.3, 1.); }`,
  }));
  group.add(ball, air);
  const d = R * 1.5, down = THREE.MathUtils.degToRad(51);
  group.position.set(-R * 0.25, -Math.sin(down) * d, -Math.cos(down) * d);
  group.userData.tick = (dt) => { ball.rotation.y += dt * 0.0022; mat.uniforms.t.value += dt * 0.00012; };
  return group;
}

// ===================== текстуры станции =====================
export function canvasTexture(w, h, draw, { srgb = true, repeat } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (repeat) t.repeat.set(...repeat);
  return t;
}
function hullTextures(rng) {   // листы обшивки: цвет и рельеф по одной раскладке
  const cells = [];
  for (let y = 0; y < 1024; y += 128) for (let x = 0; x < 1024;) { const w = [64, 128, 128, 192, 256][Math.floor(rng() * 5)]; cells.push([x, y, Math.min(w, 1024 - x), 128, rng()]); x += w; }
  const color = canvasTexture(1024, 1024, g => {
    cells.forEach(([x, y, w, h, r]) => {
      const l = 77 + r * 8; g.fillStyle = r > 0.975 ? '#a8703f' : r < 0.025 ? '#7d8683' : `hsl(${40 + r * 20}, 7%, ${l}%)`; g.fillRect(x, y, w, h);
      g.strokeStyle = 'rgba(20,24,28,.55)'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
      const s = g.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, 'rgba(60,45,30,0)'); s.addColorStop(1, 'rgba(60,45,30,.16)'); g.fillStyle = s; g.fillRect(x, y, w, h);
    });
  });
  const bump = canvasTexture(1024, 1024, g => {
    g.fillStyle = '#999'; g.fillRect(0, 0, 1024, 1024);
    cells.forEach(([x, y, w, h, r]) => {
      g.fillStyle = `hsl(0,0%,${52 + r * 18}%)`; g.fillRect(x + 3, y + 3, w - 6, h - 6);
      g.fillStyle = '#ddd'; for (let i = 12; i < w - 6; i += 20) { g.fillRect(x + i, y + 8, 3, 3); g.fillRect(x + i, y + h - 11, 3, 3); }
      if (r > 0.55 && r < 0.75) { g.fillStyle = '#444'; for (let i = 0; i < 6; i++) g.fillRect(x + 20, y + 28 + i * 12, w - 40, 5); }
    });
  }, { srgb: false });
  return { color, bump };
}

// Ферма: четыре пояса и раскосы, одной геометрией
export function truss(len, w) {
  const bars = [], bar = (a, b, r) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(...a.clone().lerp(b, 0.5).toArray()); bars.push(g); };
  const corner = (x, i) => new THREE.Vector3(x, [1, 1, -1, -1][i % 4] * w / 2, [1, -1, -1, 1][i % 4] * w / 2), n = Math.round(len / w / 1.3), step = len / n;
  for (let i = 0; i < 4; i++) bar(corner(-len / 2, i), corner(len / 2, i), 0.11);
  for (let k = 0; k <= n; k++) for (let i = 0; i < 4; i++) { const x = -len / 2 + k * step; bar(corner(x, i), corner(x, i + 1), 0.06); if (k < n) bar(corner(x, i + k % 2), corner(x + step, i + 1 - k % 2), 0.06); }
  return mergeGeometries(bars);
}

// ===================== станция =====================
function makeStation(rng) {
  const st = new THREE.Group(), tex = hullTextures(rng);
  const hullMat = (rx, ry) => {
    const m = new THREE.MeshStandardMaterial({ color: 0xbdbab0, map: tex.color.clone(), bumpMap: tex.bump.clone(), bumpScale: 2.5, roughness: 0.52, metalness: 0.35 });
    [m.map, m.bumpMap].forEach(t => { t.repeat.set(rx, ry); t.needsUpdate = true; });
    return m;
  };
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c3236, roughness: 0.55, metalness: 0.7 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x7f898c, roughness: 0.55, metalness: 0.7 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.34, metalness: 1, bumpMap: tex.bump, bumpScale: 4 });
  const lamp = (color, k = 4) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = st) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const alongZ = (r1, r2, len, mat, z, seg = 48, open = false) => { const m = add(new THREE.CylinderGeometry(r1, r2, len, seg, 1, open), mat, 0, 0, z); m.rotation.x = Math.PI / 2; return m; };
  const blink = [];

  // --- лицевая плита с проёмом шлюза
  const face = new THREE.Shape(); face.absarc(0, 0, 13, 0, Math.PI * 2);
  const hole = new THREE.Path(); hole.absarc(0, 0, 3, 0, Math.PI * 2, true); face.holes.push(hole);
  const faceGeo = new THREE.ExtrudeGeometry(face, { depth: 1.6, bevelSize: 0.35, bevelThickness: 0.35, bevelSegments: 3, curveSegments: 72 });
  const faceMat = hullMat(0.08, 0.08); add(faceGeo, faceMat, 0, 0, -2.6);
  alongZ(13.2, 11, 5, hullMat(6, 0.6), -5.2, 64, true);
  // стыковочное кольцо, лепестки, посадочные огни
  add(new THREE.TorusGeometry(3.25, 0.34, 20, 72), steel, 0, 0, -0.4);
  add(new THREE.TorusGeometry(3.95, 0.16, 12, 72), dark, 0, 0, -0.6);
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + Math.PI / 2, p = add(new THREE.BoxGeometry(1.5, 0.22, 1.5), steel, Math.cos(a) * 3.3, Math.sin(a) * 3.3, 0.1);
    p.rotation.z = a + Math.PI / 2; p.rotateX(0.35);
  }
  const ringLamps = [];
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2, m = add(new THREE.SphereGeometry(0.16, 10, 8), lamp(0xffb347, 3), Math.cos(a) * 4.75, Math.sin(a) * 4.75, -0.6);
    m.castShadow = false; ringLamps.push(m.material);
  }
  // полосатая разметка вокруг шлюза и надписи
  const marks = canvasTexture(2048, 2048, (g, w) => {
    g.translate(w / 2, w / 2); const k = w / 26;
    for (let i = 0; i < 48; i++) { g.fillStyle = i % 2 ? '#1c1d1c' : '#c98a17'; g.beginPath(); g.arc(0, 0, 6.5 * k, i / 48 * 6.2832, (i + 1) / 48 * 6.2832); g.arc(0, 0, 5.5 * k, (i + 1) / 48 * 6.2832, i / 48 * 6.2832, true); g.fill(); }
    g.strokeStyle = '#a8321f'; g.lineWidth = 10; for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2); g.beginPath(); g.moveTo(7 * k, 0); g.lineTo(11.6 * k, 0); g.stroke(); g.restore(); }
    g.fillStyle = '#23282a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${1.7 * k}px "Sofia Sans Extra Condensed", "Arial Narrow", sans-serif`;
    [['ШЛЮЗ 01', -Math.PI / 4], ['НЕ ЦАРАПАТЬ', Math.PI / 4]].forEach(([t, a]) => { g.save(); g.rotate(a); g.translate(0, -9.3 * k); g.fillText(t, 0, 0, 9 * k); g.restore(); });
    [['ВЫТИРАЙТЕ НОГИ', -Math.PI / 4], ['ВЕЖЛИВЫЕ ЛЮДИ СТУЧАТ', Math.PI / 4]].forEach(([t, a]) => { g.save(); g.rotate(a); g.translate(0, 9.3 * k); g.fillText(t, 0, 0, 10 * k); g.restore(); });
  });
  const decal = add(new THREE.RingGeometry(4.2, 12.9, 72), new THREE.MeshStandardMaterial({ map: marks, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }), 0, 0, -0.62);
  decal.castShadow = false;

  // створки и тоннель за ними
  const doors = [-1, 1].map(side => {
    const s = new THREE.Shape(); s.absarc(0, 0, 3.02, side < 0 ? Math.PI / 2 : -Math.PI / 2, side < 0 ? Math.PI * 1.5 : Math.PI / 2); s.closePath();
    const d = add(new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false, curveSegments: 40 }), new THREE.MeshStandardMaterial({ color: 0x77807f, roughness: 0.4, metalness: 0.8 }), 0, 0, -1.5);
    for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(2.1 - Math.abs(i - 1.5) * 0.5, 0.14, 0.12), dark, side * 1.25, (i - 1.5) * 1.05, 0.34, d);
    return d;
  });
  const cross = new THREE.Group(); st.add(cross); cross.position.z = -1.1;
  add(new THREE.BoxGeometry(2.4, 0.13, 0.08), lamp(0xffffff, 1.5), 0, 0, 0, cross); add(new THREE.BoxGeometry(0.13, 2.4, 0.08), lamp(0xffffff, 1.5), 0, 0, 0, cross);
  add(new THREE.TorusGeometry(0.75, 0.06, 8, 40), lamp(0xff5533, 2), 0, 0, 0, cross);
  const tunnel = alongZ(3, 3, 26, new THREE.MeshStandardMaterial({ map: tex.color, color: 0xfff2dd, roughness: 0.6, side: THREE.BackSide }), -15.8, 48, true); tunnel.castShadow = false;
  const warm = lamp(0xffd9a0, 0);
  for (let i = 0; i < 7; i++) add(new THREE.TorusGeometry(2.9, 0.1, 8, 48), warm, 0, 0, -4 - i * 3.6).castShadow = false;
  const glow = add(new THREE.CircleGeometry(3, 40), lamp(0xfff0d8, 0), 0, 0, -28);
  const inside = new THREE.PointLight(0xffe2b8, 0, 40, 1.4); inside.position.z = -6; st.add(inside);

  // --- корпус
  alongZ(8.5, 8.5, 34, hullMat(5, 3), -24); alongZ(9.3, 9.3, 2, dark, -14); alongZ(9.3, 9.3, 2, dark, -38);
  alongZ(6.2, 8.5, 6, gold, -44); alongZ(6.2, 6.2, 40, hullMat(4, 4), -67); alongZ(9, 6.2, 5, dark, -89); alongZ(10, 9, 9, hullMat(5, 1), -96);
  alongZ(3, 7, 6, dark, -103);
  // мелочь на корпусе
  const box = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.5 }), 420), o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < box.count; i++) {
    const front = i < 90, a = rng() * Math.PI * 2, r = front ? 7 + rng() * 5 : (i < 280 ? 8.6 : 6.3);
    const z = front ? -0.6 : i < 280 ? -10 - rng() * 30 : -48 - rng() * 38;
    o.position.set(Math.cos(a) * r, Math.sin(a) * r, z); o.rotation.set(0, 0, a);
    front ? o.scale.set(0.25 + rng() * 0.9, 0.25 + rng() * 0.9, 0.15 + rng() * 0.5) : o.scale.set(0.3 + rng() * 1.1, 0.4 + rng() * 1.8, 0.5 + rng() * 3.4);
    if (front && Math.abs(Math.sin(a * 2)) > 0.55) o.scale.setScalar(0);   // под надписями чисто
    o.updateMatrix(); box.setMatrixAt(i, o.matrix); box.setColorAt(i, c.setHSL(0.1, 0.05 + rng() * 0.08, 0.3 + rng() * 0.5));
  }
  box.castShadow = box.receiveShadow = true; st.add(box);
  // окна
  const win = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.62, 0.9), lamp(0xffd08a, 1.7), 170);
  for (let i = 0; i < win.count; i++) {
    const row = i % 5, a = row / 5 * Math.PI * 2 + 0.35, big = i < 100;
    o.position.set(Math.cos(a) * (big ? 8.5 : 6.2), Math.sin(a) * (big ? 8.5 : 6.2), big ? -11 - Math.floor(i / 5) * 1.35 : -50 - Math.floor((i - 100) / 5) * 2.4);
    o.rotation.set(0, 0, a); o.scale.setScalar(rng() < 0.22 ? 0 : 1); o.updateMatrix(); win.setMatrixAt(i, o.matrix);
  }
  st.add(win);

  // --- жилое кольцо, крутится
  const wheel = new THREE.Group(); wheel.position.z = -31; st.add(wheel);
  add(new THREE.TorusGeometry(40, 4.2, 28, 140), hullMat(26, 2), 0, 0, 0, wheel);
  add(new THREE.TorusGeometry(44.1, 0.5, 8, 140), gold, 0, 0, 0, wheel);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2, s = add(new THREE.CylinderGeometry(1.3, 1.3, 30, 16), i % 2 ? steel : hullMat(1, 4), Math.cos(a) * 22.5, Math.sin(a) * 22.5, 0, wheel); s.rotation.z = a + Math.PI / 2;
    const n = add(new THREE.CylinderGeometry(5, 5, 9, 24), hullMat(3, 1), Math.cos(a) * 40, Math.sin(a) * 40, 0, wheel); n.rotation.x = Math.PI / 2;
  }
  const portholes = new THREE.InstancedMesh(new THREE.CircleGeometry(0.55, 14), lamp(0xffd9a0, 2), 180);
  for (let i = 0; i < 180; i++) { const a = i / 180 * Math.PI * 2; o.position.set(Math.cos(a) * 40, Math.sin(a) * 40, 4.27); o.rotation.set(0, 0, 0); o.scale.setScalar(rng() < 0.3 || (i % 30 < 5 || i % 30 > 25) ? 0 : 1); o.updateMatrix(); portholes.setMatrixAt(i, o.matrix); }
  wheel.add(portholes);

  // --- солнечные батареи
  const cells = canvasTexture(512, 512, g => {
    g.fillStyle = '#0a1534'; g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const s = g.createLinearGradient(x * 64, y * 64, x * 64 + 64, y * 64 + 64); s.addColorStop(0, '#1b3a86'); s.addColorStop(1, '#0d1d4b'); g.fillStyle = s; g.fillRect(x * 64 + 3, y * 64 + 3, 58, 58); }
    g.strokeStyle = 'rgba(190,200,220,.35)'; g.lineWidth = 1.5; for (let i = 0; i < 512; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke(); }
    g.fillStyle = '#c99a4a'; g.fillRect(0, 252, 512, 8);
  }, { repeat: [7, 2] });
  const solar = new THREE.MeshStandardMaterial({ map: cells, roughness: 0.22, metalness: 0.65, emissive: 0x0a1a44, emissiveIntensity: 0.35, side: THREE.DoubleSide });
  [-62, -80].forEach(z => [-1, 1].forEach(side => {
    const arm = add(truss(76, 1.5), steel, side * 44, 0, z);
    for (const up of [-1, 1]) { const p = add(new THREE.BoxGeometry(66, 15, 0.25), solar, side * 5, up * 8.6, 0, arm); p.receiveShadow = true; }
    arm.rotation.x = -0.35;
    const tip = add(new THREE.SphereGeometry(0.7, 10, 8), lamp(side < 0 ? 0xff2a1a : 0x2aff6a, 5), side * 38.5, 0, 0, arm); blink.push([tip, side < 0 ? 0 : 0.5]);
  }));
  // --- радиаторы, красные полосы на кольце, имя станции
  const fins = canvasTexture(512, 256, g => { g.fillStyle = '#dfe3e2'; g.fillRect(0, 0, 512, 256); g.fillStyle = 'rgba(70,84,92,.5)'; for (let i = 0; i < 512; i += 16) g.fillRect(i, 0, 3, 256); g.fillRect(0, 124, 512, 7); });
  [1, -1].forEach(up => { const arm = add(truss(30, 1), steel, 0, up * 21, -52); arm.rotation.z = Math.PI / 2; for (const sx of [-1, 1]) { const p = add(new THREE.BoxGeometry(9, 24, 0.22), new THREE.MeshStandardMaterial({ map: fins, roughness: 0.5, metalness: 0.2 }), sx * 5.6, up * 23, -52); p.rotation.y = sx * 0.22; } });
  for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI * 2, band = add(new THREE.TorusGeometry(40, 4.28, 28, 5, 0.07), new THREE.MeshStandardMaterial({ color: 0xa8301c, roughness: 0.55, metalness: 0.2 }), 0, 0, 0, wheel); band.rotation.z = a; }
  const name = canvasTexture(1024, 256, g => { g.clearRect(0, 0, 1024, 256); g.fillStyle = '#8f2a1a'; g.font = '800 230px "Sofia Sans Extra Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ПРИЧАЛ-7', 512, 140); });
  [0, Math.PI].forEach(a => { const m = new THREE.Mesh(new THREE.CylinderGeometry(8.56, 8.56, 5.4, 40, 1, true, a - 0.62 + Math.PI / 2, 1.24), new THREE.MeshStandardMaterial({ map: name, transparent: true, roughness: 0.6 })); m.rotation.x = Math.PI / 2; m.position.z = -20; st.add(m); });
  // --- грузовики у боковых причалов
  const cargo = makeShip(); cargo.visible = true;
  [0.9, 2.5, 4.4].forEach((a, i) => { const s = cargo.clone(); s.scale.setScalar(0.62); s.position.set(Math.cos(a) * 10.4, Math.sin(a) * 10.4, -96 + i); s.lookAt(s.position.x * 3, s.position.y * 3, s.position.z); st.add(s); });
  // --- антенны
  const dish = new THREE.LatheGeometry(Array.from({ length: 14 }, (_, i) => new THREE.Vector2(i * 0.42, (i * 0.42) ** 2 * 0.075)), 40);
  [[11, 9, -12, 0.9, -0.6], [-12, 8, -16, 1.1, 0.7], [3, -13, -20, 2.4, 0.2]].forEach(([x, y, z, rx, rz]) => {
    const arm = add(new THREE.CylinderGeometry(0.25, 0.25, 9, 10), steel, x * 0.72, y * 0.72, z); arm.lookAt(0, 0, z); arm.rotateX(Math.PI / 2);
    const d = add(dish, new THREE.MeshStandardMaterial({ color: 0xe6e3da, roughness: 0.5, metalness: 0.2, side: THREE.DoubleSide }), x, y, z); d.rotation.set(rx, 0, rz);
    add(new THREE.CylinderGeometry(0.08, 0.08, 3, 6), dark, 0, 1.5, 0, d);
  });
  for (let i = 0; i < 5; i++) { const a = 0.5 + i * 1.3, m = add(new THREE.CylinderGeometry(0.06, 0.12, 12, 6), steel, Math.cos(a) * 15, Math.sin(a) * 15, -8 - i); m.rotation.z = a + Math.PI / 2; const t = add(new THREE.SphereGeometry(0.3, 8, 6), lamp(0xff3020, 6), Math.cos(a) * 21, Math.sin(a) * 21, -8 - i); blink.push([t, i / 5]); }
  // прожекторы на шлюз
  [[-10, 10], [10, 10]].forEach(([x, y]) => { add(new THREE.CylinderGeometry(0.5, 0.8, 1.4, 16), dark, x, y, 0.6).lookAt(0, 0, 4); });
  const flood = new THREE.PointLight(0xfff0d8, 260, 60, 1.8); flood.position.set(0, 11, 10); st.add(flood);

  const mega = makeMega(rng, tex); st.add(mega);

  let open = 0, goal = 0;
  st.userData = {
    tex,
    doors(to) { goal = to; }, reset() { open = goal = 0; cross.visible = true; },
    tick(dt, t, z) {
      wheel.rotation.z += dt * 0.05; mega.userData.tick(dt, t);
      blink.forEach(([m, ph]) => { m.visible = ((t * 0.7 + ph) % 1) < 0.16; });
      ringLamps.forEach((m, i) => { const on = ((t * 0.9 - i / 24 * 3) % 1 + 1) % 1; m.color.set(0xffb347).multiplyScalar(0.5 + 6 * Math.max(0, 1 - on * 4)); });
      open += (goal - open) * Math.min(1, dt * 1.1);
      doors[0].position.x = -open * 3.15; doors[1].position.x = open * 3.15; cross.visible = open < 0.03;
      warm.color.set(0xffd9a0).multiplyScalar(open * 3); glow.material.color.set(0xfff0d8).multiplyScalar(open * 2.6); inside.intensity = open * 260;
    },
  };
  return st;
}

// ===================== маяки коридора: по ним видно скорость и ось =====================
function makeBuoys(spread) {
  const N = 26, g = new THREE.Group(), o = new THREE.Object3D(), c = new THREE.Color();
  const parts = [new THREE.CylinderGeometry(0.34, 0.34, 0.9, 14), new THREE.CylinderGeometry(0.5, 0.5, 0.16, 14), new THREE.BoxGeometry(2.9, 0.05, 0.62), new THREE.BoxGeometry(0.07, 2.1, 0.07)];
  parts[3].translate(0, -0.9, 0);
  const shell = new THREE.InstancedMesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: 0xb9b6a8, roughness: 0.5, metalness: 0.5 }), N * 4);
  const lamp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 14, 10), new THREE.MeshBasicMaterial(), N * 4), halo = [], dot = softDot();
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) {
    const z = 30 + i * 62, r = 6.5 * spread(z) * 0.72, a = k * Math.PI / 2 + Math.PI / 4, s = 1 + z / 520;
    o.position.set(Math.cos(a) * r, Math.sin(a) * r, z); o.scale.setScalar(s); o.rotation.set(0.2, 0.3 * (k % 2 ? 1 : -1), a - Math.PI / 2); o.updateMatrix(); shell.setMatrixAt(i * 4 + k, o.matrix);
    o.translateY(0.62 * s); o.updateMatrix(); lamp.setMatrixAt(i * 4 + k, o.matrix); lamp.setColorAt(i * 4 + k, c.set(0));
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); h.position.copy(o.position); h.scale.setScalar(3.4 * s); g.add(h); halo.push(h);
  }
  shell.frustumCulled = lamp.frustumCulled = false; g.add(shell, lamp);
  g.userData.tick = t => {   // огоньки бегут к станции
    for (let i = 0; i < N; i++) { const p = ((t * 0.85 + i * 0.16) % 1), k = Math.max(0, 1 - p * 4); c.set(i % 4 ? 0xffa030 : 0xff3a20); for (let j = 0; j < 4; j++) { halo[i * 4 + j].material.color.copy(c).multiplyScalar(k * 1.1 + 0.05); lamp.setColorAt(i * 4 + j, c.clone().multiplyScalar(0.5 + 5 * k)); } }
    lamp.instanceColor.needsUpdate = true;
  };
  return g;
}

// ===================== пыль вокруг корабля, солнечный ветер и метеориты =====================
function makeDust(rng) {
  const N = 420, L = 120, pos = new Float32Array(N * 6), base = Array.from({ length: N }, () => [(rng() - 0.5) * L, (rng() - 0.5) * L * 0.7, -rng() * L]);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false });
  const m = new THREE.LineSegments(geo, mat); m.frustumCulled = false;
  const vel = new THREE.Vector3(), wind = new THREE.Vector3();
  m.userData.tick = (dt, speed, dir) => {
    wind.lerp(dir ? new THREE.Vector3(dir[0] * 46, dir[1] * 46, 0) : new THREE.Vector3(), Math.min(1, dt * 1.5));
    vel.set(wind.x, wind.y, speed * 1.6);
    const gust = wind.length() / 46; mat.opacity = 0.16 + gust * 0.6; mat.color.setRGB(1, 1 - gust * 0.35, 1 - gust * 0.75);
    base.forEach((p, i) => {
      for (let k = 0; k < 3; k++) p[k] += vel.getComponent(k) * dt;
      if (p[2] > 2) p[2] -= L; if (p[0] > L / 2) p[0] -= L; if (p[0] < -L / 2) p[0] += L; if (p[1] > L * 0.35) p[1] -= L * 0.7; if (p[1] < -L * 0.35) p[1] += L * 0.7;
      pos.set([p[0], p[1], p[2], p[0] - vel.x * 0.05, p[1] - vel.y * 0.05, p[2] - Math.max(0.12, vel.z * 0.03)], i * 6);
    });
    geo.attributes.position.needsUpdate = true;
  };
  return m;
}
function makeRocks(rng) {
  // шар, помятый шумом: крупные вмятины, мелкая крошка и несколько кратеров
  const h = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }, mix = (a, b, t) => a + (b - a) * t;
  const noise = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), e = (a, b, c) => h(i + a, j + b, k + c); return mix(mix(mix(e(0, 0, 0), e(1, 0, 0), u), mix(e(0, 1, 0), e(1, 1, 0), u), v), mix(mix(e(0, 0, 1), e(1, 0, 1), u), mix(e(0, 1, 1), e(1, 1, 1), u), v), w); };
  const geo = mergeVertices(new THREE.IcosahedronGeometry(1, 22).deleteAttribute('uv').deleteAttribute('normal')), p = geo.attributes.position, v = new THREE.Vector3(), tint = new Float32Array(p.count * 3);
  const pits = Array.from({ length: 9 }, () => [new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(), 0.16 + rng() * 0.3]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); let k = 0.62, a = 0.46, f = 1.7; for (let o = 0; o < 6; o++) { k += a * noise(v.x * f + 9, v.y * f + 5, v.z * f + 3); a *= 0.48; f *= 2.1; }
    pits.forEach(([c, r]) => { const d = v.distanceTo(c) / r; if (d < 1.25) k += d < 1 ? -0.1 * r / 0.3 * (1 - d * d) : 0.05 * (1.25 - d); });
    p.setXYZ(i, v.x * k, v.y * k * 0.82, v.z * k * 0.92); const c = 0.55 + 0.6 * noise(v.x * 7, v.y * 7, v.z * 7); tint.set([c, c * 0.95, c * 0.9], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(tint, 3)); geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0x84705f, roughness: 0.95, vertexColors: true }), g = new THREE.Group();
  const rocks = Array.from({ length: 26 }, () => { const m = new THREE.Mesh(geo, mat); m.visible = false; m.userData = { v: new THREE.Vector3(), s: new THREE.Vector3() }; g.add(m); return m; });
  let spawn = 0; const big = new THREE.Mesh(geo, mat), chips = Array.from({ length: 22 }, () => { const m = new THREE.Mesh(geo, mat); m.visible = false; m.userData.v = new THREE.Vector3(); g.add(m); return m; }), aim = new THREE.Vector3(), from = new THREE.Vector3(); let fly = -1, sec = 1, chipT = 9; big.visible = false; g.add(big);
  // dir — куда нас толкнёт, значит, камень прилетает с другой стороны
  g.userData.throw = (dir, time) => { aim.set(-dir[0] * 2.2, -dir[1] * 0.95 + 0.15, -4); from.set(-dir[0] * 46 + (rng() - 0.5) * 20, -dir[1] * 24 + (rng() - 0.5) * 10, -170); fly = 0; sec = time; big.visible = true; };
  g.userData.tick = (dt, on) => {
    if (fly >= 0) {
      fly += dt / sec; big.position.lerpVectors(from, aim, Math.min(1, fly)); big.scale.setScalar(0.85); big.rotation.set(fly * 7, fly * 4, 1);
      if (fly >= 1) { fly = -1; big.visible = false; chipT = 0; chips.forEach(m => { m.visible = true; m.position.copy(aim); m.scale.setScalar(0.04 + rng() ** 2 * 0.2); m.userData.v.set((rng() - 0.5) * 7, (rng() - 0.5) * 7, -rng() * 5); }); }
    }
    if (chipT < 2.2) { chipT += dt; chips.forEach(m => { m.position.addScaledVector(m.userData.v, dt); m.rotation.x += dt * 5; m.visible = chipT < 2.2; }); }
    spawn -= dt;
    if (on && spawn <= 0) {
      const m = rocks.find(r => !r.visible);
      if (m) { m.visible = true; m.position.set((rng() - 0.5) * 120, (rng() - 0.3) * 60, -230); m.scale.setScalar(0.5 + rng() ** 3 * 4); const near = new THREE.Vector3((rng() < 0.5 ? -1 : 1) * (6 + rng() * 22), (rng() - 0.35) * 24, 0); m.userData.v.copy(near).sub(m.position).multiplyScalar(0.4 + rng() * 0.25); m.userData.s.set(rng() * 3, rng() * 3, rng() * 3); }
      spawn = 0.22 + rng() * 0.3;
    }
    rocks.forEach(m => { if (!m.visible) return; m.position.addScaledVector(m.userData.v, dt); m.rotation.x += m.userData.s.x * dt; m.rotation.y += m.userData.s.y * dt; if (m.position.z > 6) m.visible = false; });
  };
  return g;
}

// ===================== взрыв =====================
export const softDot = () => canvasTexture(128, 128, g => { const s = g.createRadialGradient(64, 64, 0, 64, 64, 64); s.addColorStop(0, '#fff'); s.addColorStop(0.35, 'rgba(255,255,255,.5)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(0, 0, 128, 128); });
function makeBlast(rng, tex) {
  const g = new THREE.Group(), dot = softDot(); g.visible = false;
  const fire = Array.from({ length: 80 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); g.add(s); return s; });
  // обломки: гнутые листы обшивки, куски труб с фланцами и рваные осколки
  const sheet = new THREE.Shape(); sheet.absarc(0, 0, 1.5, -0.5, 0.5, false); sheet.lineTo(1.22, 0.62); sheet.absarc(0, 0, 1.42, 0.42, -0.36, true);
  const plate = new THREE.ExtrudeGeometry(sheet, { depth: 1.3, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1, curveSegments: 14 }); plate.translate(-1.4, 0, -0.65);
  const pipe = mergeGeometries([new THREE.CylinderGeometry(0.09, 0.09, 1.9, 14), new THREE.CylinderGeometry(0.2, 0.2, 0.1, 14).translate(0, 0.9, 0), new THREE.CylinderGeometry(0.2, 0.2, 0.1, 14).translate(0, -0.9, 0), new THREE.TorusGeometry(0.4, 0.07, 8, 16, 2.4).translate(0.4, 0.2, 0)]);
  const shard = new THREE.IcosahedronGeometry(0.6, 2), sp = shard.attributes.position; for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), k = 0.7 + 0.5 * Math.sin(x * 9 + 2) * Math.cos(y * 8 + z * 7); sp.setXYZ(i, x * k, y * k * 0.35, z * k); } shard.computeVertexNormals();
  const skin = new THREE.MeshStandardMaterial({ color: 0xb5b8aa, map: tex.color, bumpMap: tex.bump, bumpScale: 2, roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide }), burnt = new THREE.MeshStandardMaterial({ color: 0x4a443c, roughness: 0.75, metalness: 0.5, flatShading: true }), metal = new THREE.MeshStandardMaterial({ color: 0x9aa2a4, roughness: 0.35, metalness: 0.9 });
  const bits = [[plate, skin], [pipe, metal], [shard, burnt]].map(([geo, mat]) => { const m = new THREE.InstancedMesh(geo, mat, 60); m.frustumCulled = false; g.add(m); return m; });
  const luggage = makeLuggage(), fly = [[7, 4.5, 15, 1.1], [11, -1.5, 9, 1.5], [-5, 5, 12, 1.3]]; g.add(...luggage);
  const wave = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 96), new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); g.add(wave);
  const light = new THREE.PointLight(0xffa050, 0, 200, 1.2); g.add(light);
  const rnd = () => new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() * 0.9 - 0.15).normalize(), o = new THREE.Object3D(), c = new THREE.Color(), hot = new THREE.Color(0xfff3d0), red = new THREE.Color(0xff4a10);
  let t = -1, parts = [], chunks = [];
  g.userData = {
    start() { t = 0; g.visible = true; parts = fire.map(() => ({ v: rnd().multiplyScalar(2 + rng() * 13), d: rng() * 0.7, s: 3 + rng() * 8 })); chunks = Array.from({ length: 180 }, () => ({ v: rnd().multiplyScalar(5 + rng() * 26), w: rnd().multiplyScalar(6), s: 0.15 + rng() ** 3 * 2.2 })); },
    stop() { t = -1; g.visible = false; },
    tick(dt) {
      if (t < 0) return; t += dt;
      fire.forEach((s, i) => { const p = parts[i], a = t - p.d, k = a / 2.6; s.visible = a > 0 && k < 1; if (!s.visible) return; s.position.copy(p.v).multiplyScalar(1 - Math.exp(-a * 1.3)); s.scale.setScalar(p.s * (0.3 + 1.6 * Math.sqrt(k))); s.material.color.copy(hot).lerp(red, Math.min(1, k * 1.7)).multiplyScalar(3.2 * (1 - k) ** 2); });
      chunks.forEach((p, i) => { o.position.copy(p.v).multiplyScalar(t); o.rotation.set(p.w.x * t, p.w.y * t, p.w.z * t); o.scale.setScalar(p.s); o.updateMatrix(); bits[i % 3].setMatrixAt(Math.floor(i / 3), o.matrix); }); bits.forEach(b => { b.instanceMatrix.needsUpdate = true; });
      luggage.forEach((m, i) => { const [x, y, z, s] = fly[i], k = 1.6 * (1 - Math.exp(-t * 0.8)); m.position.set(x * k, y * k, 2 + z * k); m.rotation.set(t * (0.9 + i * 0.3), t * 0.7, t * 0.5); m.scale.setScalar(s * 1.3); });
      wave.scale.setScalar(1 + t * 42); wave.material.opacity = Math.max(0, 0.8 - t * 0.7); wave.rotation.set(0.5, 0.3, 0);
      light.intensity = 9000 * Math.exp(-t * 2.2);
    },
  };
  return g;
}

// ===================== всё вместе =====================
export function makeSpace(renderer, spread, rng = Math.random) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.4, 40000);
  const far = new THREE.Group(), sky = makeSky(renderer, rng), planet = makePlanet(renderer); far.add(sky, planet); scene.add(far);

  // отражения: чёрный космос, голубой свет планеты снизу, солнце
  const env = new THREE.Scene(); env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { sun: { value: SUN } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 sun; varying vec3 d; void main(){ vec3 n = normalize(d); gl_FragColor = vec4(mix(vec3(.02,.025,.035), vec3(.16,.27,.42), smoothstep(-.15,-.75,n.y)) + vec3(30.,27.,22.) * smoothstep(.985,.995,dot(n,sun)), 1.); }' })));
  const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(env, 0.02).texture; pmrem.dispose();

  const sun = new THREE.DirectionalLight(0xfff2e0, 3.1); sun.position.copy(SUN).multiplyScalar(160).add(new THREE.Vector3(0, 0, -45)); sun.target.position.set(0, 0, -45);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 75, bottom: -75, near: 20, far: 330 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.12;
  const fill = new THREE.DirectionalLight(0x5f8fd0, 0.55); fill.position.set(-0.3, -1, 0.3);
  const station = makeStation(rng), ship = makeShip(), buoys = makeBuoys(spread), dust = makeDust(rng), rocks = makeRocks(rng), blast = makeBlast(rng, station.userData.tex);
  const near = new THREE.Group(); near.add(dust, rocks);
  scene.add(sun, sun.target, fill, station, ship, buoys, near, blast);

  return {
    scene, camera, station, ship, blast, buoys, rock: rocks.userData.throw,
    tick(dt, t, { speed = 0, wind = null, meteors = false, cockpit = true } = {}) {
      far.position.copy(camera.position); near.position.copy(camera.position); near.quaternion.copy(camera.quaternion); near.visible = cockpit;
      planet.userData.tick(dt); station.userData.tick(dt, t); buoys.userData.tick(t); dust.userData.tick(dt, speed, wind); rocks.userData.tick(dt, meteors); blast.userData.tick(dt);
    },
  };
}

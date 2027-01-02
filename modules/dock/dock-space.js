// Стыковка: космос снаружи. Звёзды, планета, станция, маяки коридора, взрыв. Всё рисуется кодом, картинок нет.
import * as THREE from 'three';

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
  const map = bake(renderer, 4096, `
    vec3 w = d + .35 * vec3(fbm(d * 2. + 3., 5), fbm(d * 2. + 11., 5), fbm(d * 2. + 31., 5));
    float h = fbm(w * 2.1 + 1.7, 9);
    vec3 q = d * vec3(1., 1.8, 1.); q += .5 * vec3(fbm(q * 2.4 + 40., 6), fbm(q * 2.4 + 50., 6), fbm(q * 2.4 + 60., 6));
    float cloud = fbm(q * 3.1, 9);
    float city = pow(noise(d * 420.), 5.) * smoothstep(.45, .7, fbm(d * 14. + 5., 4)) * 2.5;
    gl_FragColor = vec4(h, cloud, city, 1.);`);
  const group = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, sun: { value: SUN }, t: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN, vP; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position,1.); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 sun; uniform float t; varying vec2 vUv; varying vec3 vN, vP;
      void main(){
        vec3 N = normalize(vN), V = normalize(cameraPosition - vP);
        vec3 s = texture2D(map, vUv).rgb; float clouds = smoothstep(.5, .74, texture2D(map, vUv + vec2(t, 0.)).g);
        float shade = smoothstep(.5, .74, texture2D(map, vUv + vec2(t + .0016, .0012)).g);
        float land = smoothstep(.525, .54, s.r), lat = abs(vUv.y - .5) * 2.;
        vec3 sea = mix(vec3(.006, .03, .085), vec3(.02, .16, .2), smoothstep(.44, .53, s.r));
        vec3 ground = mix(vec3(.05, .09, .03), vec3(.26, .19, .1), smoothstep(.54, .68, s.r + lat * .03));
        ground = mix(ground, vec3(.7, .74, .78), smoothstep(.74, .9, lat + (s.r - .5)));
        vec3 base = mix(sea, ground, land);
        float l = dot(N, sun), day = smoothstep(-.06, .3, l);
        float spec = pow(max(dot(reflect(-sun, N), V), 0.), 40.) * (1. - land) * (1. - clouds);
        vec3 c = base * (1. - shade * .45) * day * 1.9 + vec3(1., .75, .45) * spec * .9;
        c = mix(c, vec3(.9, .94, 1.) * (day * .78 + .004), clouds * .92);
        c += vec3(1., .55, .2) * s.b * land * (1. - day) * (1. - clouds * .8) * .9;
        float rim = pow(1. - max(dot(N, V), 0.), 3.2);
        c += mix(vec3(.9, .35, .12), vec3(.2, .5, 1.), smoothstep(-.05, .25, l)) * rim * smoothstep(-.18, .2, l) * 1.25;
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
      const l = 74 + r * 14; g.fillStyle = r > 0.93 ? '#b9783c' : r < 0.06 ? '#56605f' : `hsl(${40 + r * 20}, 8%, ${l}%)`; g.fillRect(x, y, w, h);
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

// ===================== станция =====================
function makeStation(rng) {
  const st = new THREE.Group(), tex = hullTextures(rng);
  const hullMat = (rx, ry) => {
    const m = new THREE.MeshStandardMaterial({ color: 0xbdbab0, map: tex.color.clone(), bumpMap: tex.bump.clone(), bumpScale: 2.5, roughness: 0.52, metalness: 0.35 });
    [m.map, m.bumpMap].forEach(t => { t.repeat.set(rx, ry); t.needsUpdate = true; });
    return m;
  };
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c3236, roughness: 0.55, metalness: 0.7 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa3a5, roughness: 0.32, metalness: 0.9 });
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
    const arm = add(new THREE.BoxGeometry(76, 0.9, 0.9), steel, side * 44, 0, z);
    for (const up of [-1, 1]) { const p = add(new THREE.BoxGeometry(66, 15, 0.25), solar, side * 5, up * 8.6, 0, arm); p.receiveShadow = true; }
    arm.rotation.x = -0.35;
    const tip = add(new THREE.SphereGeometry(0.7, 10, 8), lamp(side < 0 ? 0xff2a1a : 0x2aff6a, 5), side * 38.5, 0, 0, arm); blink.push([tip, side < 0 ? 0 : 0.5]);
  }));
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

  let open = 0, goal = 0;
  st.userData = {
    doors(to) { goal = to; }, reset() { open = goal = 0; cross.visible = true; },
    tick(dt, t, z) {
      wheel.rotation.z += dt * 0.05;
      blink.forEach(([m, ph]) => { m.visible = ((t * 0.7 + ph) % 1) < 0.16; });
      ringLamps.forEach((m, i) => { const on = ((t * 0.9 - i / 24 * 3) % 1 + 1) % 1; m.color.set(0xffb347).multiplyScalar(0.5 + 6 * Math.max(0, 1 - on * 4)); });
      open += (goal - open) * Math.min(1, dt * 1.1);
      doors[0].position.x = -open * 3.15; doors[1].position.x = open * 3.15; cross.visible = open < 0.03;
      warm.color.set(0xffd9a0).multiplyScalar(open * 3); glow.material.color.set(0xfff0d8).multiplyScalar(open * 2.6); inside.intensity = open * 260;
    },
  };
  return st;
}

// ===================== корабль снаружи (для титров) =====================
function makeShip() {
  const g = new THREE.Group();
  const green = new THREE.MeshStandardMaterial({ color: 0x6d7f6c, roughness: 0.85 }), pale = new THREE.MeshStandardMaterial({ color: 0xc9c6b8, roughness: 0.7 }), dark = new THREE.MeshStandardMaterial({ color: 0x23282a, roughness: 0.6, metalness: 0.5 });
  const cyl = (r1, r2, len, z, m) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 36), m); c.rotation.x = Math.PI / 2; c.position.z = z; g.add(c); };
  cyl(3.2, 3.2, 0.8, 0.5, dark); cyl(3, 2.2, 1.4, 1.5, pale);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(3.6, 32, 24), green); ball.position.z = 4.6; g.add(ball);
  cyl(3.9, 2.4, 4.4, 9, green); cyl(3.9, 3.9, 6, 14.2, pale); cyl(4.4, 3.9, 2, 18.2, dark); cyl(2.2, 1.2, 1.6, 20, dark);
  const solar = new THREE.MeshStandardMaterial({ color: 0x16307a, roughness: 0.25, metalness: 0.6 });
  [-1, 1].forEach(s => { const p = new THREE.Mesh(new THREE.BoxGeometry(13, 4.4, 0.15), solar); p.position.set(s * 10.6, 0, 14.5); g.add(p); });
  g.traverse(m => { m.castShadow = m.receiveShadow = true; });
  g.visible = false;
  return g;
}

// ===================== маяки коридора: по ним видно скорость и ось =====================
function makeBuoys(spread) {
  const N = 26, mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.42), new THREE.MeshBasicMaterial(), N * 4), o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) {
    const z = 30 + i * 62, r = 6.5 * spread(z) * 0.72, a = k * Math.PI / 2 + Math.PI / 4;
    o.position.set(Math.cos(a) * r, Math.sin(a) * r, z); o.scale.setScalar(1 + z / 420); o.updateMatrix(); mesh.setMatrixAt(i * 4 + k, o.matrix); mesh.setColorAt(i * 4 + k, c.set(0));
  }
  mesh.frustumCulled = false;
  mesh.userData.tick = t => {
    for (let i = 0; i < N; i++) { const p = ((t * 0.85 + i * 0.16) % 1), k = 0.35 + 5 * Math.max(0, 1 - p * 5); c.set(i % 4 ? 0xffa030 : 0xff4a28).multiplyScalar(k); for (let j = 0; j < 4; j++) mesh.setColorAt(i * 4 + j, c); }
    mesh.instanceColor.needsUpdate = true;
  };
  return mesh;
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
  const geo = new THREE.IcosahedronGeometry(1, 2), p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.78 + 0.3 * Math.sin(v.x * 4 + 1) * Math.cos(v.y * 5) + 0.1 * Math.sin(v.z * 11); p.setXYZ(i, v.x * k, v.y * k * 0.8, v.z * k); }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0x6b5c50, roughness: 1, flatShading: true }), g = new THREE.Group();
  const rocks = Array.from({ length: 26 }, () => { const m = new THREE.Mesh(geo, mat); m.visible = false; m.userData = { v: new THREE.Vector3(), s: new THREE.Vector3() }; g.add(m); return m; });
  let spawn = 0;
  g.userData.tick = (dt, on) => {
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
function makeBlast(rng) {
  const g = new THREE.Group(), dot = softDot(); g.visible = false;
  const fire = Array.from({ length: 80 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); g.add(s); return s; });
  const bits = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x8d9288, roughness: 0.6, metalness: 0.5 }), 160); bits.frustumCulled = false; g.add(bits);
  const wave = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 96), new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); g.add(wave);
  const light = new THREE.PointLight(0xffa050, 0, 200, 1.2); g.add(light);
  const rnd = () => new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() * 0.9 - 0.15).normalize(), o = new THREE.Object3D(), c = new THREE.Color(), hot = new THREE.Color(0xfff3d0), red = new THREE.Color(0xff4a10);
  let t = -1, parts = [], chunks = [];
  g.userData = {
    start() { t = 0; g.visible = true; parts = fire.map(() => ({ v: rnd().multiplyScalar(2 + rng() * 13), d: rng() * 0.7, s: 3 + rng() * 8 })); chunks = Array.from({ length: 160 }, () => ({ v: rnd().multiplyScalar(5 + rng() * 26), w: rnd().multiplyScalar(6), s: 0.15 + rng() ** 3 * 2.2 })); },
    stop() { t = -1; g.visible = false; },
    tick(dt) {
      if (t < 0) return; t += dt;
      fire.forEach((s, i) => { const p = parts[i], a = t - p.d, k = a / 2.6; s.visible = a > 0 && k < 1; if (!s.visible) return; s.position.copy(p.v).multiplyScalar(1 - Math.exp(-a * 1.3)); s.scale.setScalar(p.s * (0.3 + 1.6 * Math.sqrt(k))); s.material.color.copy(hot).lerp(red, Math.min(1, k * 1.7)).multiplyScalar(3.2 * (1 - k) ** 2); });
      chunks.forEach((p, i) => { o.position.copy(p.v).multiplyScalar(t); o.rotation.set(p.w.x * t, p.w.y * t, p.w.z * t); o.scale.set(p.s, p.s * 0.4, p.s * 1.3); o.updateMatrix(); bits.setMatrixAt(i, o.matrix); }); bits.instanceMatrix.needsUpdate = true;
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
  const station = makeStation(rng), ship = makeShip(), buoys = makeBuoys(spread), dust = makeDust(rng), rocks = makeRocks(rng), blast = makeBlast(rng);
  const near = new THREE.Group(); near.add(dust, rocks);
  scene.add(sun, sun.target, fill, station, ship, buoys, near, blast);

  return {
    scene, camera, station, ship, blast, buoys,
    tick(dt, t, { speed = 0, wind = null, meteors = false, cockpit = true } = {}) {
      far.position.copy(camera.position); near.position.copy(camera.position); near.quaternion.copy(camera.quaternion); near.visible = cockpit;
      planet.userData.tick(dt); station.userData.tick(dt, t); buoys.userData.tick(t); dust.userData.tick(dt, speed, wind); rocks.userData.tick(dt, meteors); blast.userData.tick(dt);
    },
  };
}

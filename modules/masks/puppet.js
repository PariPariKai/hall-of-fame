// Персонаж-марионетка для masks.html: свой 2D-движок в духе Live2D, без сторонних программ.
// Персонаж — папка characters/<id>/: character.json (риг) + картинки. Основа — одна картинка персонажа,
// её сетка гнётся по повороту головы (параллакс по глубине лица), антенны и волосы качаются пружинами,
// моргание и рот — накладки из вариантов той же картинки (глаза закрыты, рот открыт).
// Интерфейс как у avatar.js: createPuppet({ scene, url, mirror, size }) → { root, update({ pts, blend, dt, on }), dispose() }.
// Координаты рига — пиксели картинки (X вправо, Y вниз); в сцене masks.html Y вверх.
import * as THREE from 'three';

// точки лица MediaPipe
const EAR_A = 234, EAR_B = 454, FOREHEAD = 10, CHIN = 152, IRIS_A = 468, IRIS_B = 473;

const clamp01 = v => Math.min(1, Math.max(0, v));
const remap = (v, a, b) => clamp01((v - a) / (b - a));
const smooth = (a, b, v) => { const t = remap(v, a, b); return t * t * (3 - 2 * t); };
const ease = (cur, target, k) => cur + (target - cur) * k;

export async function createPuppet({ scene, url, mirror = false, size = 1 }) {
  const baseUrl = new URL(url, location.href);
  const res = await fetch(baseUrl, { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status + ' ' + url);
  const def = await res.json();
  const R = def.rig;
  const loader = new THREE.TextureLoader();
  const loadTex = src => loader.loadAsync(new URL(src, baseUrl).href).then(t => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; return t;
  });

  // точка привязки — середина между глаз персонажа
  const [ax, ay] = R.eyes;
  const toLocal = (x, y) => [x - ax, ay - y];           // пиксели картинки → локальные (Y вверх)
  const neck = toLocal(...R.neck);
  const face = { c: toLocal(...R.face.c), r: R.face.r, falloff: R.face.falloff ?? 0.5 };
  const chinY = ay - R.chinY, shoulderY = ay - R.shoulderY, bottomY = ay - (R.bottomY ?? def.size[1]);
  const antennae = (R.antennae || []).map(a => ({ base: toLocal(...a.base), tip: toLocal(...a.tip), width: a.width, th: 0, om: 0 }));

  // веса рига в точке (локальные координаты) для слоя роли role:
  //   head — голова целиком (лицо, волосы, антенны): выше подбородка жёстко, ниже волосы постепенно свисают;
  //   body — шея и тело позади головы: стоят, верх шеи чуть следует за головой.
  // head/rot — доля сдвига и наклона головы, depth — глубина для поворота, ant — антенны, sway — качание волос
  function weights(x, y, role) {
    const side = smooth(R.neckHalfW, face.r[0] * 1.05, Math.abs(x - face.c[0]));   // 0 у шеи, 1 сбоку (волосы)
    if (role === 'body') {
      const nt = smooth(chinY - 160, chinY, y);
      return { head: 0.3 * nt, rot: 0.12 * nt, depth: 0, ant: [], sway: 0, body: 1 };
    }
    const hang = smooth(chinY - 40, chinY - 420, y);
    // глубина, как в Live2D: черты лица (глаза, нос, рот — овал face) едут целиком, не сплющиваясь;
    // сжимается только полоса от черт до края лица и волос (face.falloff), нос чуть ближе, волосы сзади — позади
    const r = Math.hypot((x - face.c[0]) / face.r[0], (y - face.c[1]) / face.r[1]);
    let depth = 1 - smooth(1, 1 + face.falloff, r);
    depth += 0.2 * (1 - smooth(0, 0.4, r));
    depth -= 0.2 * smooth(1 + face.falloff, 1 + face.falloff * 2, r);
    // антенны: капсула от основания к кончику, t — доля длины
    const ant = [];
    antennae.forEach((a, i) => {
      const dx = a.tip[0] - a.base[0], dy = a.tip[1] - a.base[1], L2 = dx * dx + dy * dy;
      const t = ((x - a.base[0]) * dx + (y - a.base[1]) * dy) / L2;
      if (t <= 0 || t > 1.25) return;
      const px = a.base[0] + dx * Math.min(t, 1), py = a.base[1] + dy * Math.min(t, 1);
      const d = Math.hypot(x - px, y - py);
      const w = 1 - smooth(a.width * 0.75, a.width, d);
      if (w > 0) ant.push({ i, w: w * smooth(0, 0.12, t), t: Math.min(t, 1.25) });
    });
    // качание длинных волос: ниже плеч
    const sway = side * (1 - smooth(bottomY, shoulderY, y));
    return { head: 1 - 0.55 * hang, rot: 1 - 0.85 * hang, depth: depth * (1 - hang), ant, sway, body: 0 };
  }

  // слой: сетка над прямоугольником картинки; вершины гнутся общей функцией деформации
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);
  const layers = [];
  function addMesh(L, tex, [rx, ry, rw, rh], order) {
    const [cols, rows] = L.grid || [Math.max(2, Math.round(rw / 24)), Math.max(2, Math.round(rh / 24))];
    const g = new THREE.PlaneGeometry(1, 1, cols, rows);
    const pos = g.attributes.position, uv = g.attributes.uv, n = pos.count;
    const rest = new Float32Array(n * 2), W = [];
    // fadeBottom: низ картинки плавно растворяется, чтобы бюст не обрывался резкой линией
    const col = L.fadeBottom ? new Float32Array(n * 4) : null;
    for (let i = 0; i < n; i++) {
      const u = uv.getX(i), v = uv.getY(i);                // v = 1 сверху
      const iy = ry + (1 - v) * rh;
      const [lx, ly] = toLocal(rx + u * rw, iy);
      rest[i * 2] = lx; rest[i * 2 + 1] = ly;
      W.push(weights(lx, ly, L.role || 'head'));
      if (col) { col.set([1, 1, 1, 1 - smooth(def.size[1] - L.fadeBottom, def.size[1], iy)], i * 4); }
    }
    if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, vertexColors: !!col });
    const mesh = new THREE.Mesh(g, mat);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    root.add(mesh);
    layers.push({ L, mesh, mat, pos, rest, W, n });
  }
  async function addLayer(L, order) {
    const tex = await loadTex(L.src);
    addMesh(L, tex, L.rect || [0, 0, def.size[0], def.size[1]], 100 + order);
  }
  await Promise.all((def.layers || []).map((L, i) => addLayer(L, i)));
  layers.sort((a, b) => a.mesh.renderOrder - b.mesh.renderOrder);

  const anchorW = weights(0, 0, 'head');

  // состояние
  const qT = new THREE.Quaternion(), qHead = new THREE.Quaternion(), M = new THREE.Matrix4(), E = new THREE.Euler();
  const hX = new THREE.Vector3(), hY = new THREE.Vector3(), hZ = new THREE.Vector3(), p = new THREE.Vector3(), p2 = new THREE.Vector3();
  const pose = { yaw: 0, pitch: 0, roll: 0 };
  const drv = { blinkL: 0, blinkR: 0, jaw: 0, smile: 0, oh: 0 };
  let scale = 0, placed = false, t = 0, eyeX = 0, eyeY = 0, prevX = 0, vx = 0, vy = 0, prevY = 0;
  const hair = { x: 0, v: 0 };
  // насколько сдвигаются черты лица и вся голова при полном повороте (доля радиуса овала черт)
  const TURN = R.turn ?? 0.18;
  const TURN_FEAT_X = face.r[0] * TURN, TURN_ALL_X = face.r[0] * 0.06;
  const TURN_FEAT_Y = face.r[1] * TURN * 0.7, TURN_ALL_Y = face.r[1] * 0.04;
  let turnX = 0, turnY = 0;

  function readHead(pts) {
    const pt = (i, out) => out.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
    hX.copy(pt(EAR_B, p)).sub(pt(EAR_A, p2));
    const faceW = hX.length();
    hX.normalize();
    hY.copy(pt(FOREHEAD, p)).sub(pt(CHIN, p2));
    hY.addScaledVector(hX, -hY.dot(hX)).normalize();
    hZ.crossVectors(hX, hY);
    if (hZ.z < 0) { hX.negate(); hZ.negate(); }
    qT.setFromRotationMatrix(M.makeBasis(hX, hY, hZ));
    return faceW;
  }

  // деформация одной точки (локальные координаты) → out[0..1]
  const out = [0, 0];
  function deform(x, y, w) {
    let X = x, Y = y;
    // антенны: изгиб вокруг основания, сильнее к кончику
    for (const a of w.ant) {
      const A = antennae[a.i], th = A.th * Math.pow(a.t, 1.3) * a.w;
      const c = Math.cos(th), s = Math.sin(th), dx = X - A.base[0], dy = Y - A.base[1];
      X = A.base[0] + dx * c - dy * s; Y = A.base[1] + dx * s + dy * c;
    }
    // волосы качаются
    X += hair.x * w.sway;
    // голова: поворот как Angle X/Y в Live2D (черты едут сильнее края), наклон вокруг шеи
    const h = w.head;
    if (h > 0) {
      X += turnX * (w.depth * TURN_FEAT_X + TURN_ALL_X) * h;
      Y -= turnY * (w.depth * TURN_FEAT_Y + TURN_ALL_Y) * h;
      // лицо в повороте чуть уже (дальняя щека уходит)
      const cx = face.c[0] + turnX * (TURN_FEAT_X + TURN_ALL_X);
      X = cx + (X - cx) * (1 - Math.abs(turnX) * 0.04 * w.depth);
    }
    if (w.rot > 0) {
      const r = pose.roll * w.rot, c = Math.cos(r), s = Math.sin(r), dx = X - neck[0], dy = Y - neck[1];
      X = neck[0] + dx * c - dy * s; Y = neck[1] + dx * s + dy * c;
    }
    // тело чуть разворачивается за головой; всё вместе дышит
    X += w.body * turnX * TURN_ALL_X * 0.3;
    Y += Math.sin(t * 1.6) * 1.5;
    out[0] = X; out[1] = Y;
    return out;
  }

  // уровень открытого глаза: быстро опускается к минимуму, медленно поднимается (если человек долго щурится)
  const eyeOpen = { L: 0.1, R: 0.1 };
  function blinkFrom(v, k, dt) {
    const b = eyeOpen[k];
    if (v < b) eyeOpen[k] = ease(b, v, 1 - Math.exp(-dt * 6));
    else if (v - b < 0.2) eyeOpen[k] = ease(b, v, 1 - Math.exp(-dt * 0.05));
    return remap(v, eyeOpen[k] + 0.14, eyeOpen[k] + 0.4);
  }

  function driverValue(name) {
    if (name === 'blinkImgL') return drv.blinkL;
    if (name === 'blinkImgR') return drv.blinkR;
    return drv[name] ?? 0;
  }

  const api = {
    root, def, test: null,
    update({ pts, blend, dt, on }) {
      t += dt;
      root.visible = on > 0.001;
      if (!root.visible) { placed = false; return; }
      if (pts) {
        const faceW = readHead(pts);
        qHead.slerp(qT, placed ? 1 - Math.exp(-dt * 18) : 1);
        const ex = (pts[IRIS_A * 3] + pts[IRIS_B * 3]) / 2, ey = (pts[IRIS_A * 3 + 1] + pts[IRIS_B * 3 + 1]) / 2;
        const k = placed ? 1 - Math.exp(-dt * 25) : 1;
        eyeX = ease(eyeX, ex, k); eyeY = ease(eyeY, ey, k);
        const s = faceW / R.faceW * size;
        scale = placed ? ease(scale, s, 1 - Math.exp(-dt * 4)) : s;
      }
      if (!scale) { root.visible = false; return; }
      E.setFromQuaternion(qHead, 'YXZ');
      const lim = (v, m) => Math.max(-m, Math.min(m, v));
      pose.yaw = lim(E.y, 0.7); pose.pitch = lim(E.x, 0.5); pose.roll = lim(E.z, 0.6);
      if (api.test) Object.assign(pose, api.test.pose), Object.assign(drv, api.test.drv);   // проверка без камеры: masks._debug().avatar.test
      // мягкое насыщение: 30° поворота человека ≈ полный поворот персонажа, дальше почти не растёт
      turnX = Math.tanh(pose.yaw / 0.5); turnY = Math.tanh(pose.pitch / 0.4);

      // скорость головы на экране (для пружин), в пикселях картинки в секунду
      if (dt > 0 && placed) {
        vx = ease(vx, (eyeX - prevX) / dt / scale, 0.5);
        vy = ease(vy, (eyeY - prevY) / dt / scale, 0.5);
      }
      prevX = eyeX; prevY = eyeY;

      // пружины: антенны отстают от движения головы и покачиваются
      const st = Math.min(dt, 1 / 30);
      antennae.forEach((A, i) => {
        const target = -vx * 0.0009 * (A.tip[1] - A.base[1] > 0 ? 1 : -1) - vy * 0.0004 * Math.sign(A.tip[0] - A.base[0])
          + Math.sin(t * 1.7 + i * 2.1) * 0.035;
        const acc = 70 * (target - A.th) - 7 * A.om;
        A.om += acc * st; A.th += A.om * st;
        A.th = lim(A.th, 0.5);
      });
      { const target = -vx * 0.04 + pose.roll * 30, acc = 40 * (target - hair.x) - 6 * hair.v;
        hair.v += acc * st; hair.x = lim(hair.x + hair.v * st, 60); }

      // лицо
      if (blend) {
        const g = n => blend[n] || 0;
        // моргание от своего уровня открытых глаз: у очков с бликами MediaPipe даже открытые глаза видит «полуприкрытыми»
        let bl = blinkFrom(g('eyeBlinkLeft'), 'L', dt), br = blinkFrom(g('eyeBlinkRight'), 'R', dt);
        // глаза моргают вместе (блик на одном стекле не должен закрывать один глаз); подмигивание — только явное
        if (Math.abs(bl - br) < 0.55) bl = br = (bl + br) / 2 > 0.5 ? Math.max(bl, br) : Math.min(bl, br);
        // eyeBlinkLeft — левый глаз человека; без зеркала он справа на картинке
        const imgR = mirror ? br : bl, imgL = mirror ? bl : br;
        const kf = 1 - Math.exp(-dt * 30);
        drv.blinkL = ease(drv.blinkL, imgL, kf); drv.blinkR = ease(drv.blinkR, imgR, kf);
        drv.jaw = ease(drv.jaw, remap(g('jawOpen'), 0.04, 0.45), kf);
        drv.smile = ease(drv.smile, remap((g('mouthSmileLeft') + g('mouthSmileRight')) / 2, 0.3, 0.75), kf);
        drv.oh = ease(drv.oh, remap(g('mouthFunnel') + g('mouthPucker') * 0.5, 0.15, 0.6), kf);
      } else {
        const auto = (t % 4.2) < 0.13 ? 1 : 0;
        drv.blinkL = drv.blinkR = ease(drv.blinkL, auto, 0.4);
        for (const n of ['jaw', 'smile', 'oh']) drv[n] = ease(drv[n], 0, 0.2);
      }

      if (api.test?.drv) Object.assign(drv, api.test.drv);

      // сетки слоёв
      for (const Ly of layers) {
        const { L, pos, rest, W, n, mat } = Ly;
        let op = 1, sy = 1, pivot = 0;
        if (L.driver) {
          const v = driverValue(L.driver);
          op = smooth(L.from ?? 0.3, L.to ?? 0.7, v);
          if (L.not) op *= 1 - smooth(L.not.from ?? 0.3, L.not.to ?? 0.7, driverValue(L.not.driver));
        }
        if (L.stretch) {                                    // рот: открытая накладка тянется вниз от верхней губы
          const v = driverValue(L.stretch.driver);
          sy = L.stretch.min + (1 - L.stretch.min) * v;
          pivot = ay - L.stretch.pivotY;
        }
        mat.opacity = op * Math.min(1, on);
        Ly.mesh.visible = mat.opacity > 0.003;
        if (!Ly.mesh.visible) continue;
        for (let i = 0; i < n; i++) {
          let x = rest[i * 2], y = rest[i * 2 + 1];
          if (sy !== 1) y = pivot + (y - pivot) * sy;
          deform(x, y, W[i]);
          pos.setXY(i, out[0], out[1]);
        }
        pos.needsUpdate = true;
      }

      // место: глаза персонажа на глазах человека (с учётом того, куда их увела деформация головы)
      const sc = scale * (0.85 + 0.15 * Math.min(1, on));
      deform(0, 0, anchorW);
      root.scale.setScalar(sc);
      root.position.set(eyeX - out[0] * sc, eyeY - out[1] * sc, 5);
      placed = true;
    },
    dispose() {
      scene.remove(root);
      for (const Ly of layers) { Ly.mesh.geometry.dispose(); Ly.mat.map?.dispose(); Ly.mat.dispose(); }
    },
  };
  return api;
}

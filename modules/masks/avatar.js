// Аватар-витубер для masks.html: VRM-модель (например, из VRoid Studio) повторяет голову, моргание, рот и взгляд.
// Грузится только когда выбрана маска с аватаром. three.js — тот же модуль, что у masks.page.js (через import map в masks.html).
// Координаты сцены masks.html: пиксели кадра, X вправо, Y вверх, Z на камеру; камера ортографическая.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from 'https://cdn.jsdelivr.net/npm/@pixiv/three-vrm@3.6.1/lib/three-vrm.module.min.js';

// точки лица MediaPipe
const EAR_A = 234, EAR_B = 454, FOREHEAD = 10, CHIN = 152, IRIS_A = 468, IRIS_B = 473;
// Размер: у человека от основания шеи до глаз примерно 0.93 ширины лица (от уха до уха, точки 234–454).
// Кости глаз у моделей VRoid сидят глубоко и близко друг к другу, по ним размер не считается
const NECK_EYE_PER_FACE = 0.93;

export async function createAvatar({ scene, url, mirror = false, size = 1.1 }) {
  const loader = new GLTFLoader();
  loader.register(parser => new VRMLoaderPlugin(parser));
  const gltf = await loader.loadAsync(url);
  const vrm = gltf.userData.vrm;
  if (!vrm) throw new Error('это не VRM-модель: ' + url);
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons?.(gltf.scene);
  VRMUtils.rotateVRM0(vrm);                       // старые VRM 0.x смотрят в -Z, разворачиваем к камере
  vrm.scene.traverse(o => { o.frustumCulled = false; });

  const root = new THREE.Group();
  root.add(vrm.scene);
  root.visible = false;
  scene.add(root);

  const bone = name => vrm.humanoid?.getNormalizedBoneNode(name) || null;
  const B = Object.fromEntries(['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', 'leftEye', 'rightEye',
    'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm', 'leftHand', 'rightHand'].map(n => [n, bone(n)]));

  // руки из T-позы вниз, чуть согнуты в локтях
  const pose = () => {
    B.leftUpperArm?.rotation.set(0, 0, -1.2);
    B.rightUpperArm?.rotation.set(0, 0, 1.2);
    B.leftLowerArm?.rotation.set(0, -0.25, -0.12);
    B.rightLowerArm?.rotation.set(0, 0.25, 0.12);
  };
  pose();
  vrm.update(0);
  vrm.scene.updateMatrixWorld(true);

  // опорные точки модели в покое: шея и середина между глаз
  const wp = (o, out = new THREE.Vector3()) => o ? o.getWorldPosition(out) : null;
  const neckP = wp(B.neck) || wp(B.head);
  const headP = wp(B.head);
  const eyeP = B.leftEye && B.rightEye ? wp(B.leftEye).add(wp(B.rightEye)).multiplyScalar(0.5)
    : headP.clone().add(new THREE.Vector3(0, 0.06, 0.07));
  const eyeFromNeck = eyeP.clone().sub(neckP);
  const neckEye = Math.max(0.05, eyeFromNeck.length());

  // состояние
  const qHead = new THREE.Quaternion(), qT = new THREE.Quaternion(), qId = new THREE.Quaternion();
  const hX = new THREE.Vector3(), hY = new THREE.Vector3(), hZ = new THREE.Vector3(), M = new THREE.Matrix4();
  const eyeMid = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const ex = { blinkLeft: 0, blinkRight: 0, aa: 0, oh: 0, ou: 0, ih: 0, happy: 0 };
  let scale = 0, placed = false, look = { yaw: 0, pitch: 0 }, t = 0;
  const em = vrm.expressionManager;
  if (vrm.lookAt) vrm.lookAt.autoUpdate = false;
  const ease = (cur, target, k) => cur + (target - cur) * k;
  const remap = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));

  function headRotation(pts) {
    const p = i => tmp.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
    hX.copy(p(EAR_B)).sub(tmp2.copy(p(EAR_A)));
    const faceW = hX.length();
    hX.normalize();
    hY.copy(p(FOREHEAD)).sub(tmp2.copy(p(CHIN)));
    hY.addScaledVector(hX, -hY.dot(hX)).normalize();
    hZ.crossVectors(hX, hY);
    if (hZ.z < 0) { hX.negate(); hZ.negate(); }
    qT.setFromRotationMatrix(M.makeBasis(hX, hY, hZ));
    return faceW;
  }

  return {
    vrm, root,
    // pts — точки лица (Float32Array, 478×3, координаты сцены) или null; blend — коэффициенты лица MediaPipe по имени
    update({ pts, blend, dt, on }) {
      t += dt;
      root.visible = on > 0.001;
      if (!root.visible) { placed = false; return; }
      const k = 1 - Math.exp(-dt * 18);
      if (pts) {
        const faceW = headRotation(pts);
        qHead.slerp(qT, placed ? k : 1);
        eyeMid.set((pts[IRIS_A * 3] + pts[IRIS_B * 3]) / 2, (pts[IRIS_A * 3 + 1] + pts[IRIS_B * 3 + 1]) / 2, 0);
        const s = faceW * NECK_EYE_PER_FACE / neckEye * size;
        scale = placed ? ease(scale, s, 1 - Math.exp(-dt * 4)) : s;
      }
      if (!scale) { root.visible = false; return; }

      // голова: поворот делят шея и голова, корпус слегка за ними
      B.neck?.quaternion.slerpQuaternions(qId, qHead, 0.4);
      B.head?.quaternion.slerpQuaternions(qId, qHead, B.neck ? 0.6 : 1);
      tmp.set(0, 0, 0);
      const e = new THREE.Euler().setFromQuaternion(qHead, 'YXZ');
      const breath = Math.sin(t * 1.6) * 0.012;
      B.spine?.rotation.set(e.x * 0.12 + breath, e.y * 0.2, e.z * 0.25);
      B.chest?.rotation.set(-breath * 0.5, e.y * 0.1, e.z * 0.1);
      pose();

      // лицо
      if (blend) {
        const g = n => blend[n] || 0;
        let bl = remap(g('eyeBlinkLeft'), 0.32, 0.62), br = remap(g('eyeBlinkRight'), 0.32, 0.62);
        if (mirror) [bl, br] = [br, bl];
        // глаза моргают вместе, если разница маленькая (трекинг шумит)
        if (Math.abs(bl - br) < 0.25) bl = br = Math.max(bl, br);
        const smile = (g('mouthSmileLeft') + g('mouthSmileRight')) / 2;
        const tgt = {
          blinkLeft: bl, blinkRight: br,
          aa: remap(g('jawOpen'), 0.05, 0.5),
          oh: remap(g('mouthFunnel'), 0.1, 0.5),
          ou: remap(g('mouthPucker'), 0.25, 0.8),
          ih: remap(g('mouthStretchLeft') + g('mouthStretchRight'), 0.1, 0.6) * 0.6,
          happy: remap(smile, 0.35, 0.8) * 0.8,
        };
        const kf = 1 - Math.exp(-dt * 30);
        for (const n in ex) ex[n] = ease(ex[n], tgt[n], kf);
        // взгляд
        const yaw = ((g('eyeLookOutLeft') - g('eyeLookInLeft')) + (g('eyeLookInRight') - g('eyeLookOutRight'))) / 2 * 28 * (mirror ? -1 : 1);
        const pitch = ((g('eyeLookUpLeft') + g('eyeLookUpRight')) - (g('eyeLookDownLeft') + g('eyeLookDownRight'))) / 2 * 20;
        look.yaw = ease(look.yaw, yaw, kf); look.pitch = ease(look.pitch, pitch, kf);
      } else {
        // лица не видно: рот закрыт, моргание само раз в несколько секунд
        const auto = (t % 4.2) < 0.13 ? 1 : 0;
        for (const n in ex) ex[n] = ease(ex[n], n.startsWith('blink') ? auto : 0, 0.3);
        look.yaw = ease(look.yaw, 0, 0.1); look.pitch = ease(look.pitch, 0, 0.1);
      }
      if (em) {
        // улыбка в VRoid сама закрывает глаза: моргание при улыбке не добавляем сверху
        for (const n in ex) em.setValue(n, n.startsWith('blink') ? ex[n] * (1 - ex.happy) : ex[n]);
      }
      if (vrm.lookAt) { vrm.lookAt.yaw = look.yaw; vrm.lookAt.pitch = look.pitch; }

      // место: глаза модели на глазах человека; шея — точка вращения, тело висит под ней
      root.scale.setScalar(scale * (0.75 + 0.25 * Math.min(1, on)));
      const eyeNow = tmp.copy(eyeFromNeck).applyQuaternion(qHead).add(neckP).multiplyScalar(root.scale.x);
      root.position.set(eyeMid.x - eyeNow.x, eyeMid.y - eyeNow.y, 0);

      vrm.update(dt);
      if (!placed) { vrm.springBoneManager?.reset(); placed = true; }
    },
    dispose() {
      scene.remove(root);
      VRMUtils.deepDispose(vrm.scene);
    },
  };
}

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const msg = document.getElementById('msg');

const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, 0.1, 30);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// cahaya sekitar: atas agak kebiruan, pantulan bawah agak hangat
scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x8a6f66, 1.1));
// cahaya utama hangat dari depan samping
const sun = new THREE.DirectionalLight(0xffe8d2, 1.7);
sun.position.set(-1.2, 2.6, 1.6);
sun.target.position.set(0, 1, 0);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.radius = 4;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.5, far: 6 });
// cahaya tepi dari belakang supaya rambut dan bahu "keluar"
const rim = new THREE.DirectionalLight(0xa9c4ff, 1.4);
rim.position.set(1.5, 2, -1.8);
scene.add(sun, sun.target, rim);

const pressed = [];
const mouse = { x: 0.5, y: 0.5, click: false };
let tap = null, tapUntil = 0;
window.api.onInput((type, v) => {
  if (type === 'down' && !pressed.includes(v)) { pressed.push(v); tap = v; tapUntil = performance.now() + 120; }
  if (type === 'up' && pressed.includes(v)) pressed.splice(pressed.indexOf(v), 1);
  if (type === 'mouse') Object.assign(mouse, v);
  if (type === 'click') mouse.click = v;
});

function box(parent, w, h, d, color, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// Putar tulang supaya anaknya mengarah ke target
function aim(bone, child, target) {
  const origin = bone.getWorldPosition(V());
  const from = child.getWorldPosition(V()).sub(origin).normalize();
  const to = target.clone().sub(origin).normalize();
  const world = new THREE.Quaternion().setFromUnitVectors(from, to)
    .multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
  bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
  bone.updateWorldMatrix(false, true);
}

// IK dua tulang: bahu -> siku -> pergelangan
function reach(arm, target, nap = 0) {
  const s = arm.upper.getWorldPosition(V());
  const dir = target.clone().sub(s);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(arm.a - arm.b) + 0.01, arm.a + arm.b - 0.001);
  dir.normalize();
  const along = (arm.a * arm.a - arm.b * arm.b + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(arm.a * arm.a - along * along, 0));
  const pole = V(arm.side, -0.8 + 0.6 * nap, -0.4 + 0.8 * nap);
  pole.addScaledVector(dir, -pole.dot(dir)).normalize();
  const elbow = s.clone().addScaledVector(dir, along).addScaledVector(pole, out);
  aim(arm.upper, arm.lower, elbow);
  aim(arm.lower, arm.hand, s.addScaledVector(dir, d));
}

async function main() {
  const data = await window.api.model();
  const loader = new GLTFLoader();
  loader.register(p => new VRMLoaderPlugin(p));
  const gltf = await loader.parseAsync(new Uint8Array(data).buffer, '');
  const vrm = gltf.userData.vrm;
  VRMUtils.rotateVRM0(vrm);
  scene.add(vrm.scene);
  vrm.scene.traverse(o => { o.frustumCulled = false; });
  scene.updateMatrixWorld(true);

  const bone = n => vrm.humanoid.getNormalizedBoneNode(n);
  const pos = n => bone(n).getWorldPosition(V());
  const makeArm = (prefix, side) => {
    const [upper, lower, hand] = ['UpperArm', 'LowerArm', 'Hand'].map(n => bone(prefix + n));
    const p = [upper, lower, hand].map(b => b.getWorldPosition(V()));
    return { upper, lower, hand, side, a: p[0].distanceTo(p[1]), b: p[1].distanceTo(p[2]), now: null };
  };
  const left = makeArm('left', 1), right = makeArm('right', -1);   // kiri karakter = kanan layar
  const R = left.a + left.b, shoulder = pos('leftUpperArm'), head = pos('head');
  const top = shoulder.y - R * 0.55, front = shoulder.z + R * 0.65, k = R / 0.45;

  // meja
  box(scene, 1.1 * k, 0.04, 0.34 * k, 0xf2d5a7, 0, top - 0.02, front);
  box(scene, 1.1 * k, 0.5, 0.02, 0xd9b583, 0, top - 0.29, front + 0.16 * k);

  // keyboard, dilihat dari sisi karakter: q di kiri karakter, spasi dekat badan
const board = new THREE.Group();
board.position.set(R * 0.4, top, front);
board.scale.setScalar(k);
scene.add(board);

// Layout keyboard 65% + F1-F12
// Format: nama atau nama:lebar
const keys = {};
const U = 0.021;

const LAYOUT = [
  'escape f1 f2 f3 f4 f5 f6 f7 f8 f9 f10 f11 f12',
  '1 2 3 4 5 6 7 8 9 0 minus equal backspace:2 delete',
  'tab:1.5 q w e r t y u i o p bracketleft bracketright backslash:1.5 pageup',
  'capslock:1.75 a s d f g h j k l semicolon quote enter:2.25 pagedown',
  'shift:2.25 z x c v b n m comma period slash shiftright:1.75 arrowup end',
  'ctrl:1.25 meta:1.25 alt:1.25 space:6.25 altright fn ctrlright arrowleft arrowdown arrowright'
];

// Alas keyboard
box(
  board,
  16 * U + 0.012,
  0.012,
  6 * U + 0.012,
  0x4a4560,
  0,
  0.006,
  0
);

// Membuat tombol
LAYOUT.forEach((row, r) => {
  let x = 0;

  for (const item of row.split(' ')) {
    const [key, width = 1] = item.split(':');
    const w = Number(width);

    const color =
      key.length === 1 || key === 'space'
        ? 0xffffff
        : 0xb9b4d6;

    const mesh = box(
      board,
      w * U - 0.003,
      0.012,
      U - 0.003,
      color,
      (8 - x - w / 2) * U,
      0.018,
      (2.5 - r) * U
    );

    mesh.userData.color = color;
    keys[key] = mesh;

    x += w;
  }
});

  // mouse dan alasnya
  const padX = -R * 0.45;
  box(scene, 0.19 * k, 0.006, 0.17 * k, 0xa8dadc, padX, top + 0.003, front);
  // mouse: depan (tombol) menjauhi karakter (+z), punggung di belakang lebih tinggi
  const mouseMesh = new THREE.Group();
  const A = 0.024 * k, B = 0.04 * k, H = 0.032 * k, BASE = -0.018 * k;
  const bulge = z => H * (1 - 0.18 * z / B);
  const surf = (x, z) => BASE + bulge(z) * Math.sqrt(Math.max(1 - (x / A) ** 2 - (z / B) ** 2, 0));
  const part = (geo, color) => {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.4 }));
    mouseMesh.add(m);
    return m;
  };
  const dome = new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = dome.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) * B;
    p.setXYZ(i, p.getX(i) * A, BASE + p.getY(i) * bulge(z), z);
  }
  dome.computeVertexNormals();
  part(dome, 0x33333d);
  part(new THREE.CylinderGeometry(1, 1, 1, 32), 0x1d1d24).scale.set(A, 0.004 * k, B);
  mouseMesh.children[1].position.y = BASE - 0.002 * k;
  const seam = pts => part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(
    pts.map(([x, z]) => V(x, surf(x, z) + 0.0004 * k, z))), 24, 0.0007 * k, 6), 0x0e0e12);
  seam([0, 1, 2, 3, 4].map(i => [0, B * (0.05 + i * 0.22)]));                    // belah tombol
  seam([-2, -1, 0, 1, 2].map(i => [i * A * 0.42, B * (0.05 - 0.02 * i * i)]));   // batas tombol
  const wheel = part(new THREE.CylinderGeometry(0.0065 * k, 0.0065 * k, 0.005 * k, 20), 0x7c6cf0);
  wheel.rotation.z = Math.PI / 2;
  wheel.position.set(0, surf(0, B * 0.5) - 0.003 * k, B * 0.5);
  mouseMesh.scale.set(1.7, 1.4, 1.5);
  scene.add(mouseMesh);

  // tekuk jari (radian, dari pangkal ke ujung)
  const f = vrm.meta?.metaVersion === '0' ? -1 : 1;   // VRM 0.x sumbunya terbalik
  function curl(prefix, side, finger, angles) {
    ['Proximal', 'Intermediate', 'Distal'].forEach((part, i) => {
      const b = bone(prefix + finger + part);
      if (b) b.rotation.z = -side * f * angles[i];
    });
  }
  function thumb(prefix, side, bend, fold) {
    for (const part of ['Metacarpal', 'Proximal', 'Distal']) {
      const b = bone(prefix + 'Thumb' + part);
      if (b) b.rotation.set(0, side * fold, -side * f * bend);
    }
  }
  const GENGGAM = [1.4, 1.6, 1.2];
  curl('left', 1, 'Index', [0.1, 0.2, 0.15]);
  for (const n of ['Middle', 'Ring', 'Little']) curl('left', 1, n, GENGGAM);
  thumb('left', 1, 0.3, 0.4);
  for (const n of ['Index', 'Middle', 'Ring', 'Little']) curl('right', -1, n, [0.05, 0.15, 0.1]);
  thumb('right', -1, 0, 0.1);
  scene.updateMatrixWorld(true);
  const fingers = [];
  for (const prefix of ['left', 'right']) {
    for (const n of ['Index', 'Middle', 'Ring', 'Little']) {
      ['Proximal', 'Intermediate', 'Distal'].forEach((part, i) => {
        const b = bone(prefix + n + part);
        const side = prefix === 'left' ? 1 : -1;
        if (b) fingers.push({ b, awake: b.rotation.z, rest: -side * f * [0.2, 0.3, 0.2][i] });
      });
    }
  }

  // arah tangan (jari ke depan, agak menunduk) dan letak ujung jari dari pergelangan
  function setHand(arm, finger, pitch) {
    const q = (x, y) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, 0, 'XYZ'));
    arm.rot = q(pitch, 0).multiply(q(0, -arm.side * Math.PI / 2))
      .multiply(arm.hand.getWorldQuaternion(new THREE.Quaternion()));
    const prefix = arm.side > 0 ? 'left' : 'right';
    const mid = bone(prefix + finger + 'Intermediate'), end = bone(prefix + finger + 'Distal');
    let tip = pos(prefix + 'Hand').add(V(arm.side * 0.15, 0, 0));
    if (mid && end) {
      const e = end.getWorldPosition(V());
      tip = e.clone().add(e.clone().sub(mid.getWorldPosition(V())).multiplyScalar(0.9));
    }
    const local = arm.hand.worldToLocal(tip);
    arm.offset = local.applyQuaternion(arm.rot);
  }
  setHand(left, 'Index', 0.5);
  setHand(right, 'Middle', 0.05);
  // tangan mouse: patokannya pangkal jari (telapak), bukan ujung jari
  const knuckle = bone('rightMiddleProximal');
  if (knuckle) right.offset = right.hand.worldToLocal(knuckle.getWorldPosition(V())).applyQuaternion(right.rot);

  const ymax = new THREE.Box3().setFromObject(vrm.scene).max.y + 0.1;
  const ymin = top - 0.2;
  // karakter dan benda menjatuhkan bayangan; hanya meja dan benda yang menerimanya
  scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  vrm.scene.traverse(o => { if (o.isMesh) o.receiveShadow = false; });

  const mid = (ymax + ymin) / 2, half = (ymax - ymin) / 2;
  const dist = half / Math.tan(THREE.MathUtils.degToRad(14));
  camera.position.set(0, mid + dist * 0.36, head.z + dist);
  camera.lookAt(0, mid, head.z);
  msg.textContent = '';

  // pandangan: mata cepat, kepala menyusul pelan
  const gaze = new THREE.Object3D();
  gaze.position.copy(camera.position);
  scene.add(gaze);
  if (vrm.lookAt) vrm.lookAt.target = gaze;
  const headBone = bone('head');
  let lastType = -10, yaw = 0, pitch = 0;
  const lastKey = V();

  // tidur
  const TIDUR_SETELAH = 60;   // detik tanpa keyboard dan mouse
  let asleep = false, nap = 0, lastAct = 0, wokeAt = -10, lastMouse = '';
  const bubble = (text, size) => {
    const el = document.createElement('div');
    el.textContent = text;
    el.style.cssText = `position:fixed;left:0;top:0;opacity:0;pointer-events:none;
      font:bold ${size}px sans-serif;color:#6b5bd2;text-shadow:0 0 3px #fff,0 0 3px #fff`;
    document.body.appendChild(el);
    return el;
  };
  const zzz = [bubble('Z', 16), bubble('z', 20), bubble('Z', 26)], bang = bubble('!', 34);

  const clock = new THREE.Clock();
  let blinkAt = 2;
  setInterval(() => {   // 30 fps supaya ringan
    const dt = clock.getDelta(), t = clock.elapsedTime;
    const name = pressed.at(-1) ?? (performance.now() < tapUntil ? tap : null);
    for (const [n, mesh] of Object.entries(keys)) {
      const on = pressed.includes(n) || n === name;
      mesh.position.y = on ? 0.012 : 0.018;
      mesh.material.color.set(on ? 0xffd166 : mesh.userData.color);
    }

    let goal;
    if (keys[name]) goal = keys[name].getWorldPosition(V()).add(V(0, 0.008 * k, 0));
    else goal = board.localToWorld(V(0, name ? 0.025 : 0.06, 0));

    if (name) {
      lastType = t;
      if (keys[name]) keys[name].getWorldPosition(lastKey);
      else board.getWorldPosition(lastKey);
    }
    const typing = t - lastType < 3;   // detik sebelum kembali menatap depan
    gaze.position.lerp(typing ? lastKey : camera.position, 1 - Math.exp(-18 * dt));
    const wantYaw = typing ? Math.atan2(lastKey.x - head.x, lastKey.z - head.z) * 0.35 : 0;
    const slow = 1 - Math.exp(-4 * dt);
    yaw += (wantYaw - yaw) * slow;
    pitch += ((typing ? 0.22 : 0) - pitch) * slow;
    headBone.rotation.set(pitch * f, yaw, 0, 'YXZ');

    // mouse dibalik karena dilihat dari sisi karakter
    mouseMesh.position.set(padX + (0.5 - mouse.x) * 0.11 * k, top + 0.031 * k,
                           front + (0.5 - mouse.y) * 0.09 * k);
    const goalR = mouseMesh.position.clone().add(V(0, (mouse.click ? 0.026 : 0.029) * k, -0.025 * k));

    const smooth = 1 - Math.exp(-25 * dt);
    const now = `${mouse.x} ${mouse.y} ${mouse.click}`;
    const moved = now !== lastMouse;
    lastMouse = now;
    if (name) {                       // hanya ketikan yang membangunkan
      if (asleep) { asleep = false; wokeAt = t; }
      lastAct = t;
    } else if (!asleep) {
      if (moved) lastAct = t;
      else if (t - lastAct > TIDUR_SETELAH) asleep = true;
    }
    // tertidur pelan, bangun cepat
    nap += ((asleep ? 1 : 0) - nap) * (1 - Math.exp(-(asleep ? 1.5 : 14) * dt));
    bone('spine').rotation.x = 0.45 * nap * f;
    if (bone('chest')) bone('chest').rotation.x = 0.2 * nap * f;
    headBone.rotation.x += 0.3 * nap * f;
    headBone.rotation.z = 0.3 * nap;
    const since = t - wokeAt;
    vrm.scene.position.y = since < 0.35 ? Math.sin(since / 0.35 * Math.PI) * 0.04 * k : 0;

    for (const x of fingers) x.b.rotation.z = THREE.MathUtils.lerp(x.awake, x.rest, nap);

    for (const [arm, g] of [[left, goal], [right, goalR]]) {
      arm.now = arm.now ? arm.now.lerp(g, smooth) : g.clone();
      // tidur: tangan menyilang di tengah meja, yang kanan menumpuk di atas
      const onTop = arm.side < 0;
      const bed = V(arm.side * R * 0.18, top + (onTop ? 0.075 : 0.045) * k,
                    front - (onTop ? 0.04 : 0.08) * k);
      const wrist = arm.now.clone().sub(arm.offset).lerp(bed, nap);
      reach(arm, wrist, nap);
      const turn = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -arm.side * Math.PI / 2 * nap);
      arm.hand.quaternion.copy(arm.hand.parent.getWorldQuaternion(new THREE.Quaternion())
        .invert().multiply(turn.multiply(arm.rot)));
    }

    if (t > blinkAt + 0.15) blinkAt = t + 2 + Math.random() * 4;
    vrm.expressionManager?.setValue('blink', asleep || (since > 0.8 && t > blinkAt) ? 1 : 0);
    vrm.expressionManager?.setValue('surprised', since < 0.8 ? 1 : 0);
    vrm.update(dt);
    renderer.render(scene, camera);

    // posisi "Zzz" dan "!" mengikuti kepala di layar
    const h = headBone.getWorldPosition(V()).project(camera);
    const hx = (h.x + 1) / 2 * innerWidth, hy = (1 - h.y) / 2 * innerHeight;
    const unit = innerHeight / 440;
    zzz.forEach((el, i) => {
      const p = (t * 0.35 + i / 3) % 1;
      el.style.opacity = asleep && nap > 0.8 ? Math.sin(p * Math.PI) : 0;
      el.style.transform = `translate(${hx + (40 + p * 45) * unit}px, ${hy - (20 + p * 90) * unit}px)`;
    });
    bang.style.opacity = since < 0.8 ? 1 : 0;
    bang.style.transform = `translate(${hx + 45 * unit}px, ${hy - 80 * unit}px)`;
  }, 33);
}

main().catch(err => {
  msg.textContent = 'Gagal memuat. Pastikan model.vrm ada di folder ini. ' + err.message;
});
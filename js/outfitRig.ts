import * as THREE from 'three';
import { clamp, lerp } from './engine/math.js';
import { fxRandom } from './engine/random.js';
import { reach } from './riderIk.js';

/** Общие материалы экипировки: одни на всех райдеров, перекрашиваются выбором цвета. */
export interface OutfitParts {
  helmetMat?: THREE.MeshStandardMaterial;
  visorMat?: THREE.MeshStandardMaterial;
  jacketMat?: THREE.MeshStandardMaterial;
  stripeMat?: THREE.MeshStandardMaterial;
  pantsMat?: THREE.MeshStandardMaterial;
  bootsMat?: THREE.MeshStandardMaterial;
  gloveMat?: THREE.MeshStandardMaterial;
  soleMat?: THREE.MeshStandardMaterial;
  skinMat?: THREE.MeshStandardMaterial;
}

export const outfitParts: OutfitParts = {};

type SideKey = 'L' | 'R';

/**
 * Посадка: куда гонщик ставит руки и ноги, в системе модели гонщика (лицом к +z).
 * Углы суставов считаются от этих точек, поэтому кисти лежат на руле при любом руле.
 */
export interface RideSeat {
  hands: Record<SideKey, THREE.Vector3>;
  feet: Record<SideKey, THREE.Vector3>;
  /** Наклон корпуса вперёд и вбок, поворот головы вбок, рад. */
  lean: number;
  roll: number;
  headRoll: number;
}
type OutfitMatKey = keyof OutfitParts;

interface LimbPose {
  sX: number;
  sY: number;
  sZ: number;
  eX: number;
  hX: number;
  hY: number;
  hZ: number;
  kX: number;
  /** Стопа: в посадке стоит ровно, хотя голень наклонена. */
  fX: number;
  fY: number;
  fZ: number;
}
interface Pose {
  hipsY: number;
  hipsRotX: number;
  hipsRotZ: number;
  torsoRotX: number;
  torsoRotY: number;
  torsoRotZ: number;
  headRotX: number;
  headRotY: number;
  headRotZ: number;
  L: LimbPose;
  R: LimbPose;
}
interface SideJoints {
  shoulder: THREE.Group;
  elbow: THREE.Group;
  hand: THREE.Group;
  hip: THREE.Group;
  knee: THREE.Group;
  boot: THREE.Group;
}

/** Высота таза стоящего гонщика. */
export const HIPS_Y = 0.98;
const SHOULDER = { x: 0.3, y: 0.52 };
const UPPER_ARM = 0.38;
/** До середины ладони, а не до запястья. */
const FOREARM = 0.4;
const HIP = { x: 0.13, y: -0.02 };
const THIGH = 0.4;
const SHIN = 0.42;
/** Подошва ниже щиколотки. */
const SOLE = 0.16;

const SCALAR_KEYS = [
  'hipsY',
  'hipsRotX',
  'hipsRotZ',
  'torsoRotX',
  'torsoRotY',
  'torsoRotZ',
  'headRotX',
  'headRotY',
  'headRotZ',
] as const;
const LIMB_KEYS = ['sX', 'sY', 'sZ', 'eX', 'hX', 'hY', 'hZ', 'kX', 'fX', 'fY', 'fZ'] as const;
const SIDE_KEYS: readonly SideKey[] = ['L', 'R'];

const ease = (t: number): number => t * t * (3 - 2 * t);
const envelope = (t: number, rise: number, hold: number, hz: number) => {
  const p1 = clamp(t / rise, 0, 1);
  const p2 = clamp((t - rise) / hold, 0, 1);
  const p3 = clamp((t - rise - hold) / rise, 0, 1);
  const up = ease(p1) * (1 - ease(p3));
  const wave = Math.sin(p2 * Math.PI * hz) * ease(p2) * (1 - ease(clamp((t - (rise + hold - 0.3)) / 0.4, 0, 1)));
  return { up, wave };
};

const basePose = (): Pose => ({
  hipsY: 0,
  hipsRotX: 0,
  hipsRotZ: 0,
  torsoRotX: 0,
  torsoRotY: 0,
  torsoRotZ: 0,
  headRotX: 0,
  headRotY: 0,
  headRotZ: 0,
  L: { sX: 0, sY: 0, sZ: 0.08, eX: 0.08, hX: 0, hY: 0, hZ: 0, kX: 0, fX: 0, fY: 0, fZ: 0 },
  R: { sX: 0, sY: 0, sZ: -0.08, eX: 0.08, hX: 0, hY: 0, hZ: 0, kX: 0, fX: 0, fY: 0, fZ: 0 },
});

const copyPose = (p: Pose): Pose => ({ ...p, L: { ...p.L }, R: { ...p.R } });
const blendPose = (a: Pose, b: Pose, t: number): Pose => {
  const o = basePose();
  for (const k of SCALAR_KEYS) o[k] = lerp(a[k], b[k], t);
  for (const s of SIDE_KEYS) for (const k of LIMB_KEYS) o[s][k] = lerp(a[s][k], b[s][k], t);
  return o;
};

const RIDER_DARK_MAT = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.85, metalness: 0.1 });
const RIDER_PAD_MAT = new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.6, metalness: 0.25 });
const RIDER_CHROME_MAT = new THREE.MeshStandardMaterial({
  color: 0xb8c0c8,
  roughness: 0.22,
  metalness: 0.9,
  envMapIntensity: 1.2,
});

/**
 * Детализированная модель райдера: шлем, куртка, руки, ноги, ботинки.
 * Используется и в предпросмотре экипировки, и в игре (3-е лицо), и для трафик-мотоциклов.
 * Модель стоит лицом к +z, ноль — под стопами.
 */
export function buildDetailedRider(parts: OutfitParts = outfitParts) {
  const sharedMat = (key: OutfitMatKey, params: THREE.MeshStandardMaterialParameters) =>
    parts[key] ?? (parts[key] = new THREE.MeshStandardMaterial(params));

  const helmetMat = sharedMat('helmetMat', { color: 0x111111, roughness: 0.32, metalness: 0.18 });
  const visorMat = sharedMat('visorMat', {
    color: 0x1a2230,
    roughness: 0.05,
    metalness: 0.25,
    transparent: true,
    opacity: 0.72,
    envMapIntensity: 1.2,
  });
  const jacketMat = sharedMat('jacketMat', { color: 0x111111, roughness: 0.72, metalness: 0.06 });
  const stripeMat = sharedMat('stripeMat', { color: 0xd9363e, roughness: 0.45, metalness: 0.15 });
  const pantsMat = sharedMat('pantsMat', { color: 0x111111, roughness: 0.78, metalness: 0.05 });
  const bootsMat = sharedMat('bootsMat', { color: 0x111111, roughness: 0.62, metalness: 0.08 });
  const gloveMat = sharedMat('gloveMat', { color: 0x1a1d22, roughness: 0.85, metalness: 0.04 });
  const soleMat = sharedMat('soleMat', { color: 0x0b0d10, roughness: 0.95, metalness: 0.02 });
  const skinMat = sharedMat('skinMat', { color: 0xc49a7c, roughness: 0.8, metalness: 0.02 });
  const darkMat = RIDER_DARK_MAT;
  const padMat = RIDER_PAD_MAT;
  const chromeMat = RIDER_CHROME_MAT;

  const g = new THREE.Group();
  const group = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const node = new THREE.Group();
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  };
  const mesh = (
    parent: THREE.Object3D,
    mMat: THREE.Material,
    geo: THREE.BufferGeometry,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const m = new THREE.Mesh(geo, mMat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };
  const box = (
    p: THREE.Object3D,
    m: THREE.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0
  ) => mesh(p, m, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
  const symBox = (
    p: THREE.Object3D,
    m: THREE.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    rz = 0
  ) => {
    for (const s of [-1, 1]) box(p, m, w, h, d, s * x, y, z, rx, 0, s * rz);
  };
  const sph = (p: THREE.Object3D, m: THREE.Material, r: number, x: number, y: number, z: number) =>
    mesh(p, m, new THREE.SphereGeometry(r, 12, 10), x, y, z);
  const cap = (p: THREE.Object3D, m: THREE.Material, r: number, len: number, x: number, y: number, z: number, rx = 0) =>
    mesh(p, m, new THREE.CapsuleGeometry(r, Math.max(0.001, len), 4, 8), x, y, z, rx);

  const hips = group(g, 0, HIPS_Y, 0);
  const torso = group(hips);

  // Таз/пояс и куртка
  box(torso, pantsMat, 0.4, 0.16, 0.28, 0, 0.06, 0.01);
  box(torso, darkMat, 0.42, 0.04, 0.3, 0, 0.145, 0.01);
  box(torso, chromeMat, 0.06, 0.05, 0.02, 0, 0.145, 0.165);
  mesh(torso, jacketMat, new THREE.BoxGeometry(0.48, 0.52, 0.32, 2, 2, 2), 0, 0.34, 0);
  box(torso, jacketMat, 0.5, 0.18, 0.34, 0, 0.56, -0.01);
  symBox(torso, padMat, 0.16, 0.2, 0.06, 0.15, 0.58, -0.16);
  box(torso, jacketMat, 0.26, 0.1, 0.26, 0, 0.66, -0.02);
  box(torso, darkMat, 0.28, 0.05, 0.28, 0, 0.705, -0.02);
  box(torso, darkMat, 0.02, 0.5, 0.005, 0, 0.34, 0.163);
  // Полосы чуть глубже спинки (0.175): в одной плоскости с ней они мерцали.
  box(torso, stripeMat, 0.52, 0.09, 0.36, 0, 0.38, 0);
  box(torso, stripeMat, 0.52, 0.05, 0.36, 0, 0.24, 0);
  symBox(torso, darkMat, 0.12, 0.14, 0.02, 0.12, 0.22, 0.16);
  box(torso, jacketMat, 0.44, 0.44, 0.02, 0, 0.36, -0.165);
  cap(torso, skinMat, 0.065, 0.08, 0, 0.72, -0.02);

  // Голова и шлем
  const head = group(torso, 0, 0.86, 0);
  // Шлем собран визором к −z: разворачиваем туда же, куда смотрит корпус.
  const helmet = group(head);
  helmet.rotation.y = Math.PI;
  mesh(helmet, helmetMat, new THREE.SphereGeometry(0.25, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62)).scale.set(
    1,
    1.06,
    1.02
  );
  mesh(
    helmet,
    helmetMat,
    new THREE.SphereGeometry(0.246, 24, 12, 0, Math.PI * 2, Math.PI * 0.58, Math.PI * 0.3)
  ).scale.set(1, 1.05, 1.02);
  mesh(helmet, darkMat, new THREE.TorusGeometry(0.208, 0.022, 8, 20), 0, -0.115, 0, Math.PI / 2).scale.set(1, 1.05, 1);
  box(helmet, helmetMat, 0.3, 0.14, 0.16, 0, -0.14, -0.13, 0.16);
  box(helmet, darkMat, 0.36, 0.15, 0.02, 0, -0.02, -0.19, -0.1);
  box(helmet, visorMat, 0.32, 0.12, 0.02, 0, -0.02, -0.2, -0.1);
  symBox(helmet, darkMat, 0.1, 0.05, 0.04, 0.13, -0.09, -0.2);
  symBox(helmet, darkMat, 0.08, 0.03, 0.03, 0.09, 0.22, -0.16, 0.2);
  box(helmet, stripeMat, 0.03, 0.02, 0.3, 0, 0.26, 0);
  box(helmet, helmetMat, 0.16, 0.04, 0.1, 0, 0.18, 0.24, 0.25);
  symBox(helmet, helmetMat, 0.04, 0.08, 0.14, 0.24, 0.02, -0.04, 0, -0.12);
  box(helmet, darkMat, 0.18, 0.05, 0.02, 0, -0.2, -0.19, 0.2);

  const sides = {} as Record<SideKey, SideJoints>;
  for (const sgn of [-1, 1] as const) {
    const k: SideKey = sgn < 0 ? 'L' : 'R';

    // Рука: плечо, предплечье, перчатка
    const shoulder = group(torso, sgn * SHOULDER.x, SHOULDER.y, 0);
    sph(shoulder, jacketMat, 0.105, 0, 0, 0);
    cap(shoulder, jacketMat, 0.082, 0.2, 0, -0.14, 0.01, sgn * 0.08);
    sph(shoulder, padMat, 0.1, 0, 0.01, 0);
    cap(shoulder, jacketMat, 0.072, 0.16, 0, -0.26, 0.02, 0.12);

    const elbow = group(shoulder, 0, -UPPER_ARM, 0);
    sph(elbow, padMat, 0.08, 0, 0, 0);
    cap(elbow, jacketMat, 0.062, 0.2, 0, -0.14, 0.01, 0.1);
    mesh(elbow, darkMat, new THREE.CylinderGeometry(0.072, 0.068, 0.05, 12), 0, -0.28, 0.02, 0.1);

    const hand = group(elbow, 0, -0.34, 0.02);
    box(hand, gloveMat, 0.11, 0.12, 0.15, 0, -0.05, 0.02, 0.08);
    box(hand, gloveMat, 0.1, 0.04, 0.14, 0, -0.09, 0.06, 0.25);
    box(hand, padMat, 0.12, 0.05, 0.03, 0, -0.02, 0.1);
    for (let f = 0; f < 3; f++) box(hand, gloveMat, 0.026, 0.05, 0.026, -0.03 + f * 0.03, -0.11, 0.07, 0.35);
    box(hand, gloveMat, 0.03, 0.05, 0.03, 0.06, -0.08, 0.05, 0.5);

    // Нога: бедро, колено, голень, ботинок
    const hip = group(hips, sgn * HIP.x, HIP.y, 0);
    cap(hip, pantsMat, 0.105, 0.22, 0, -0.18, 0);
    const knee = group(hip, 0, -THIGH, 0);
    sph(knee, padMat, 0.1, 0, 0, 0);
    box(knee, padMat, 0.16, 0.12, 0.06, 0, -0.02, 0.08);
    cap(knee, pantsMat, 0.09, 0.26, 0, -0.2, 0);
    sph(knee, pantsMat, 0.09, 0, -0.24, -0.03);

    const boot = group(knee, 0, -SHIN, 0);
    box(boot, bootsMat, 0.17, 0.15, 0.3, 0, -0.05, 0.04);
    box(boot, bootsMat, 0.18, 0.1, 0.16, 0, -0.02, -0.12);
    box(boot, bootsMat, 0.18, 0.08, 0.14, 0, -0.09, 0.12);
    box(boot, soleMat, 0.19, 0.05, 0.32, 0, -0.135, 0.04);
    box(boot, soleMat, 0.19, 0.02, 0.1, 0, -0.16, 0.16);
    box(boot, darkMat, 0.19, 0.04, 0.31, 0, 0.02, 0.04);
    box(boot, chromeMat, 0.03, 0.03, 0.02, 0, 0.02, 0.2);
    sph(boot, padMat, 0.07, 0, 0.06, -0.06);
    sides[k] = { shoulder, elbow, hand, hip, knee, boot };
  }

  // --- Анимации ---
  const applyPose = (o: Pose) => {
    hips.position.y = HIPS_Y + o.hipsY;
    hips.rotation.set(o.hipsRotX, 0, o.hipsRotZ);
    torso.rotation.set(o.torsoRotX, o.torsoRotY, o.torsoRotZ);
    head.rotation.set(o.headRotX, o.headRotY, o.headRotZ);
    for (const k of SIDE_KEYS) {
      const s = sides[k];
      const a = o[k];
      s.shoulder.rotation.set(a.sX, a.sY, a.sZ);
      s.elbow.rotation.set(a.eX, 0, 0);
      s.hip.rotation.set(a.hX, a.hY, a.hZ);
      s.knee.rotation.x = a.kX;
      s.boot.rotation.set(a.fX, a.fY, a.fZ);
    }
  };

  const idlePose = (t: number): Pose => {
    const o = basePose();
    const b = Math.sin(t * 1.4) * 0.5 + 0.5;
    o.hipsY = Math.sin(t * 1.2) * 0.004;
    o.torsoRotY = Math.sin(t * 0.7) * 0.03;
    o.torsoRotX = Math.sin(t * 1.1) * 0.008;
    o.headRotY = Math.sin(t * 0.6 + 0.5) * 0.04;
    o.headRotX = Math.sin(t * 0.9) * 0.015;
    o.L.sX = 0.05 + b * 0.02;
    o.R.sX = 0.05 + (1 - b) * 0.02;
    o.L.sZ = 0.1;
    o.R.sZ = -0.1;
    o.L.eX = 0.1;
    o.R.eX = 0.1;
    return o;
  };
  const walkPose = (t: number): Pose => {
    const o = basePose();
    const c = Math.sin(t * 5.2);
    o.hipsY = Math.abs(Math.sin(t * 10.4)) * 0.018;
    o.hipsRotZ = c * 0.02;
    o.torsoRotY = -c * 0.05;
    o.torsoRotX = 0.03;
    o.headRotY = c * 0.03;
    o.headRotX = 0.02;
    o.L.hX = c * 0.45;
    o.R.hX = -c * 0.45;
    o.L.kX = Math.max(0, -c) * 0.55;
    o.R.kX = Math.max(0, c) * 0.55;
    o.L.sX = -c * 0.35 + 0.08;
    o.R.sX = c * 0.35 + 0.08;
    o.L.sZ = 0.12;
    o.R.sZ = -0.12;
    o.L.eX = 0.18 + Math.max(0, c) * 0.25;
    o.R.eX = 0.18 + Math.max(0, -c) * 0.25;
    return o;
  };
  const helmetPose = (t: number): Pose => {
    const o = basePose();
    const { up, wave: wiggle } = envelope(t, 0.7, 1.8, 6);
    o.torsoRotX = -0.03 * up;
    o.headRotX = -0.08 * up + wiggle * 0.03;
    o.headRotZ = wiggle * 0.04;
    o.hipsY = -0.005 * up;
    for (const k of SIDE_KEYS) {
      const sign = k === 'L' ? 1 : -1;
      o[k].sX = lerp(0.05, -2.35, up) + wiggle * 0.05;
      o[k].sY = lerp(0, sign * 0.35, up);
      o[k].sZ = lerp(sign * 0.1, sign * 0.55, up);
      o[k].eX = lerp(0.1, 1.65, up);
    }
    return o;
  };
  const scratchPose = (t: number): Pose => {
    const o = basePose();
    const { up, wave: scratch } = envelope(t, 0.6, 1.8, 8);
    o.torsoRotX = 0.04 * up;
    o.torsoRotY = -0.05 * up;
    o.headRotX = 0.08 * up;
    o.headRotY = 0.08 * up;
    o.R.sX = lerp(0.05, -0.55, up);
    o.R.sY = lerp(0, -0.35, up) + scratch * 0.08;
    o.R.sZ = lerp(-0.1, -0.25, up);
    o.R.eX = lerp(0.1, 1.35, up) + scratch * 0.08;
    o.L.sX = 0.06 + up * 0.08;
    o.L.sZ = 0.14 + up * 0.05;
    o.L.eX = 0.12;
    return o;
  };

  const anims = [
    { dur: () => 2.2 + fxRandom() * 1.8, pose: idlePose },
    { dur: () => 2.8 + fxRandom() * 1.8, pose: walkPose },
    { dur: () => 3.2, pose: helmetPose },
    { dur: () => 3.0, pose: scratchPose },
  ];
  let cur = 0;
  let local = 0;
  let dur = anims[cur].dur();
  let blend = 1;
  let fromPose = basePose();
  let curPoseNow = basePose();
  const pickNext = () => {
    const bag = [0, 1, 1, 2, 3];
    let next = bag[Math.floor(fxRandom() * bag.length)];
    if (next === cur) next = (cur + 1) % anims.length;
    fromPose = copyPose(curPoseNow);
    blend = 0;
    local = 0;
    cur = next;
    dur = anims[cur].dur();
  };
  applyPose(curPoseNow);

  const update = (dt: number) => {
    local += dt;
    const target = anims[cur].pose(local);
    if (blend < 1) {
      blend = Math.min(1, blend + dt / 0.7);
      curPoseNow = blendPose(fromPose, target, ease(blend));
    } else {
      curPoseNow = target;
    }
    applyPose(curPoseNow);
    if (local >= dur && blend >= 1) pickNext();
  };

  // Фиксированные позы для игры. Случайные анимации выше нужны только
  // витрине экипировки: байк и пеший вариант держат позу кадр за кадром.
  let rideNow = basePose();
  const ridePose = (seat: RideSeat): Pose => {
    const o = basePose();
    o.torsoRotX = seat.lean;
    o.torsoRotZ = seat.roll;
    // Взгляд держится на дороге, как бы ни наклонился корпус.
    o.headRotX = -seat.lean * 0.7;
    o.headRotZ = seat.headRoll;
    const torsoInv = new THREE.Quaternion().setFromEuler(new THREE.Euler(seat.lean, 0, seat.roll)).invert();
    for (const k of SIDE_KEYS) {
      const s = k === 'L' ? -1 : 1;
      const limb = o[k];
      const hand = seat.hands[k].clone();
      hand.y -= HIPS_Y;
      hand.applyQuaternion(torsoInv).sub(new THREE.Vector3(s * SHOULDER.x, SHOULDER.y, 0));
      const arm = reach(hand, UPPER_ARM, FOREARM, -1, new THREE.Vector3(s * 0.7, -1, -0.3));
      [limb.sX, limb.sY, limb.sZ, limb.eX] = [arm.x, arm.y, arm.z, arm.bend];
      const foot = seat.feet[k].clone().sub(new THREE.Vector3(s * HIP.x, HIPS_Y + HIP.y - SOLE, 0));
      const leg = reach(foot, THIGH, SHIN, 1, new THREE.Vector3(s * 0.3, 0.5, 1));
      [limb.hX, limb.hY, limb.hZ, limb.kX] = [leg.x, leg.y, leg.z, leg.bend];
      const level = new THREE.Quaternion().setFromEuler(new THREE.Euler(leg.x, leg.y, leg.z));
      level.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), leg.bend)).invert();
      const sole = new THREE.Euler().setFromQuaternion(level);
      [limb.fX, limb.fY, limb.fZ] = [sole.x, sole.y, sole.z];
    }
    return o;
  };
  /** Посадка на байке. Без аргумента — вернуться в последнюю. */
  const applyRide = (seat?: RideSeat) => {
    if (seat) rideNow = ridePose(seat);
    applyPose(rideNow);
  };
  /** Обмякшее тело после аварии: `k` — переход из посадки, `flail` — как сильно мотает руки и ноги. */
  const applyLimp = (k: number, t: number, flail: number) => {
    const o = basePose();
    const wave = (phase: number) => Math.sin(t * 9 + phase) * flail;
    o.torsoRotX = 0.12 + wave(0) * 0.18;
    o.torsoRotY = 0.15;
    o.headRotX = 0.25 + wave(1) * 0.3;
    o.headRotZ = 0.3;
    o.L.sX = -0.5 + wave(2) * 0.9;
    o.R.sX = 0.35 + wave(3.4) * 0.9;
    o.L.sZ = 1.25;
    o.R.sZ = -0.75;
    o.L.eX = 0.5 + wave(4) * 0.3;
    o.R.eX = 0.9 + wave(5) * 0.3;
    o.L.hX = -0.35 + wave(1.7) * 0.5;
    o.R.hX = 0.12 + wave(4.6) * 0.5;
    o.L.kX = 0.75 + wave(2.6) * 0.3;
    o.R.kX = 0.25 + Math.abs(wave(0.6)) * 0.4;
    applyPose(k < 1 ? blendPose(rideNow, o, k) : o);
  };
  const applyWalk = (t: number) => applyPose(walkPose(Number.isFinite(t) ? t : 0));

  /** Всё, что поворачивается само по себе: склеивать можно только внутри одного сустава. */
  const joints = [hips, torso, head, ...SIDE_KEYS.flatMap((k) => Object.values(sides[k]))];

  return { group: g, joints, update, applyRide, applyWalk, applyLimp };
}

export type RiderRig = ReturnType<typeof buildDetailedRider>;

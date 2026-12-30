/* =========================================================================
 * ГОНЩИК: ФИГУРА
 * -------------------------------------------------------------------------
 * Одна на всех: гонщик игрока, витрина экипировки, мотоциклисты трафика.
 * Стоит лицом к +z, ноль — под стопами. Каждый сустав — группа, детали лежат
 * внутри своего сустава. Как суставы повёрнуты, решает rig.ts.
 * ========================================================================= */
import * as THREE from 'three';
import { box as sharedBox, roundedBox } from '../geom.js';
import type { RiderMaterials } from './materials.js';

/** Длины костей и места суставов, м. По ним же считается посадка (pose.ts). */
export const BONES = {
  /** Высота таза стоящего гонщика. */
  hipsY: 0.98,
  shoulder: { x: 0.3, y: 0.52 },
  upperArm: 0.38,
  /** До середины ладони, а не до запястья. */
  forearm: 0.4,
  hip: { x: 0.13, y: -0.02 },
  thigh: 0.4,
  shin: 0.42,
  /** Подошва ниже щиколотки. */
  sole: 0.16,
} as const;

const group = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
  const node = new THREE.Group();
  node.position.set(x, y, z);
  parent.add(node);
  return node;
};

function mesh(
  parent: THREE.Object3D,
  mat: THREE.Material,
  geo: THREE.BufferGeometry,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const part = new THREE.Mesh(geo, mat);
  part.position.set(x, y, z);
  part.rotation.set(rx, ry, rz);
  parent.add(part);
  return part;
}

type Parent = THREE.Object3D;
type Mat = THREE.Material;

function box(p: Parent, mat: Mat, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0) {
  const smallest = Math.min(w, h, d);
  const largest = Math.max(w, h, d);
  const geometry = smallest >= 0.035 && largest >= 0.16
    ? roundedBox(w, h, d, Math.min(0.022, smallest * 0.2), 2)
    : sharedBox(w, h, d);
  mesh(p, mat, geometry, x, y, z, rx, 0, rz);
}

/** Пара одинаковых деталей слева и справа. */
function pair(p: Parent, mat: Mat, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0) {
  for (const side of [-1, 1]) box(p, mat, w, h, d, side * x, y, z, rx, side * rz);
}

function ball(p: Parent, mat: Mat, r: number, x: number, y: number, z: number) {
  mesh(p, mat, new THREE.SphereGeometry(r, 12, 10), x, y, z);
}

function capsule(p: Parent, mat: Mat, r: number, len: number, x: number, y: number, z: number, rx = 0) {
  mesh(p, mat, new THREE.CapsuleGeometry(r, len, 4, 8), x, y, z, rx);
}

/** Таз, пояс и куртка. */
function buildTorso(torso: THREE.Group, m: RiderMaterials): void {
  box(torso, m.pants, 0.4, 0.16, 0.28, 0, 0.06, 0.01);
  box(torso, m.dark, 0.42, 0.04, 0.3, 0, 0.145, 0.01);
  box(torso, m.chrome, 0.06, 0.05, 0.02, 0, 0.145, 0.165);
  mesh(torso, m.jacket, new THREE.BoxGeometry(0.48, 0.52, 0.32, 2, 2, 2), 0, 0.34, 0);
  box(torso, m.jacket, 0.5, 0.18, 0.34, 0, 0.56, -0.01);
  pair(torso, m.pad, 0.16, 0.2, 0.06, 0.15, 0.58, -0.16);
  box(torso, m.jacket, 0.26, 0.1, 0.26, 0, 0.66, -0.02);
  box(torso, m.dark, 0.28, 0.05, 0.28, 0, 0.705, -0.02);
  box(torso, m.dark, 0.02, 0.5, 0.005, 0, 0.34, 0.163);
  // Полосы чуть глубже спинки (0.175): в одной плоскости с ней они мерцали.
  box(torso, m.stripe, 0.52, 0.09, 0.36, 0, 0.38, 0);
  box(torso, m.stripe, 0.52, 0.05, 0.36, 0, 0.24, 0);
  pair(torso, m.dark, 0.12, 0.14, 0.02, 0.12, 0.22, 0.16);
  box(torso, m.jacket, 0.44, 0.44, 0.02, 0, 0.36, -0.165);
  capsule(torso, m.skin, 0.065, 0.08, 0, 0.72, -0.02);
  // Молния, швы и светоотражающие вставки куртки. Цветные зоны остаются
  // привязаны к тем же материалам jacket/stripe, которые меняет экипировка.
  box(torso, m.dark, 0.018, 0.38, 0.012, 0, 0.36, 0.17);
  box(torso, m.chrome, 0.035, 0.045, 0.018, 0, 0.49, 0.18);
  pair(torso, m.stripe, 0.035, 0.12, 0.018, 0.205, 0.48, 0.155, 0.12);
  pair(torso, m.dark, 0.035, 0.08, 0.025, 0.205, 0.18, 0.15);
}

function buildHelmet(head: THREE.Group, m: RiderMaterials): void {
  // Шлем собран визором к −z: разворачиваем туда же, куда смотрит корпус.
  const helmet = group(head);
  helmet.rotation.y = Math.PI;
  mesh(helmet, m.helmet, new THREE.SphereGeometry(0.25, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62)).scale.set(
    1,
    1.06,
    1.02
  );
  mesh(
    helmet,
    m.helmet,
    new THREE.SphereGeometry(0.246, 24, 12, 0, Math.PI * 2, Math.PI * 0.58, Math.PI * 0.3)
  ).scale.set(1, 1.05, 1.02);
  mesh(helmet, m.dark, new THREE.TorusGeometry(0.208, 0.022, 8, 20), 0, -0.115, 0, Math.PI / 2).scale.set(1, 1.05, 1);
  box(helmet, m.helmet, 0.3, 0.14, 0.16, 0, -0.14, -0.13, 0.16);
  box(helmet, m.dark, 0.36, 0.15, 0.02, 0, -0.02, -0.19, -0.1);
  box(helmet, m.visor, 0.32, 0.12, 0.02, 0, -0.02, -0.2, -0.1);
  pair(helmet, m.dark, 0.1, 0.05, 0.04, 0.13, -0.09, -0.2);
  pair(helmet, m.dark, 0.08, 0.03, 0.03, 0.09, 0.22, -0.16, 0.2);
  box(helmet, m.stripe, 0.03, 0.02, 0.3, 0, 0.26, 0);
  box(helmet, m.helmet, 0.16, 0.04, 0.1, 0, 0.18, 0.24, 0.25);
  pair(helmet, m.helmet, 0.04, 0.08, 0.14, 0.24, 0.02, -0.04, 0, -0.12);
  box(helmet, m.dark, 0.18, 0.05, 0.02, 0, -0.2, -0.19, 0.2);
  // Воздухозаборники, крепёж визора и задний аэродинамический гребень.
  box(helmet, m.dark, 0.12, 0.025, 0.035, 0, -0.17, 0.205, -0.12);
  pair(helmet, m.dark, 0.035, 0.07, 0.025, 0.205, -0.035, -0.12, 0, 0.2);
  pair(helmet, m.chrome, 0.025, 0.025, 0.02, 0.17, -0.025, -0.205);
  box(helmet, m.stripe, 0.035, 0.035, 0.12, 0, 0.255, 0.12, 0.2);
}

type Side = -1 | 1;

/** Плечо, предплечье, перчатка. */
function buildArm(torso: THREE.Group, m: RiderMaterials, side: Side) {
  const shoulder = group(torso, side * BONES.shoulder.x, BONES.shoulder.y, 0);
  ball(shoulder, m.jacket, 0.105, 0, 0, 0);
  capsule(shoulder, m.jacket, 0.082, 0.2, 0, -0.14, 0.01, side * 0.08);
  ball(shoulder, m.pad, 0.1, 0, 0.01, 0);
  capsule(shoulder, m.jacket, 0.072, 0.16, 0, -0.26, 0.02, 0.12);

  const elbow = group(shoulder, 0, -BONES.upperArm, 0);
  ball(elbow, m.pad, 0.08, 0, 0, 0);
  capsule(elbow, m.jacket, 0.062, 0.2, 0, -0.14, 0.01, 0.1);
  mesh(elbow, m.dark, new THREE.CylinderGeometry(0.072, 0.068, 0.05, 12), 0, -0.28, 0.02, 0.1);

  const hand = group(elbow, 0, -0.34, 0.02);
  box(hand, m.glove, 0.11, 0.12, 0.15, 0, -0.05, 0.02, 0.08);
  box(hand, m.glove, 0.1, 0.04, 0.14, 0, -0.09, 0.06, 0.25);
  box(hand, m.pad, 0.12, 0.05, 0.03, 0, -0.02, 0.1);
  box(hand, m.dark, 0.075, 0.018, 0.035, 0, -0.015, 0.125);
  box(hand, m.chrome, 0.025, 0.018, 0.025, 0, -0.015, 0.15);
  for (let f = 0; f < 3; f++) box(hand, m.glove, 0.026, 0.05, 0.026, -0.03 + f * 0.03, -0.11, 0.07, 0.35);
  box(hand, m.glove, 0.03, 0.05, 0.03, 0.06, -0.08, 0.05, 0.5);
  return { shoulder, elbow, hand };
}

/** Бедро, колено, голень, ботинок. */
function buildLeg(hips: THREE.Group, m: RiderMaterials, side: Side) {
  const hip = group(hips, side * BONES.hip.x, BONES.hip.y, 0);
  capsule(hip, m.pants, 0.105, 0.22, 0, -0.18, 0);
  const knee = group(hip, 0, -BONES.thigh, 0);
  ball(knee, m.pad, 0.1, 0, 0, 0);
  box(knee, m.pad, 0.16, 0.12, 0.06, 0, -0.02, 0.08);
  box(knee, m.dark, 0.105, 0.025, 0.018, 0, -0.015, 0.116);
  pair(knee, m.stripe, 0.018, 0.045, 0.018, 0.055, -0.02, 0.12);
  capsule(knee, m.pants, 0.09, 0.26, 0, -0.2, 0);
  ball(knee, m.pants, 0.09, 0, -0.24, -0.03);

  const boot = group(knee, 0, -BONES.shin, 0);
  box(boot, m.boots, 0.17, 0.15, 0.3, 0, -0.05, 0.04);
  box(boot, m.boots, 0.18, 0.1, 0.16, 0, -0.02, -0.12);
  box(boot, m.boots, 0.18, 0.08, 0.14, 0, -0.09, 0.12);
  box(boot, m.sole, 0.19, 0.05, 0.32, 0, -0.135, 0.04);
  box(boot, m.sole, 0.19, 0.02, 0.1, 0, -0.16, 0.16);
  box(boot, m.dark, 0.19, 0.04, 0.31, 0, 0.02, 0.04);
  box(boot, m.chrome, 0.03, 0.03, 0.02, 0, 0.02, 0.2);
  ball(boot, m.pad, 0.07, 0, 0.06, -0.06);
  for (const y of [-0.015, -0.07]) {
    box(boot, m.dark, 0.19, 0.018, 0.025, 0, y, -0.125);
    box(boot, m.chrome, 0.035, 0.025, 0.035, 0, y, -0.14);
  }
  return { hip, knee, boot };
}

export function buildFigure(m: RiderMaterials) {
  const root = new THREE.Group();
  const hips = group(root, 0, BONES.hipsY, 0);
  const torso = group(hips);
  buildTorso(torso, m);
  const head = group(torso, 0, 0.86, 0);
  buildHelmet(head, m);
  const limbs = (side: Side) => ({ ...buildArm(torso, m, side), ...buildLeg(hips, m, side) });
  return { root, hips, torso, head, sides: { L: limbs(-1), R: limbs(1) } };
}

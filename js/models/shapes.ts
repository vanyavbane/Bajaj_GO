/** Детали моделей: коробка, цилиндр и кольцо на своём месте. Общее для техники игрока и трафика. */
import * as THREE from 'three';
import { box, cylinder } from '../geom.js';

/** Лево и право: симметричные детали ставятся по знаку x. */
export const SIDES = [-1, 1] as const;

export function put(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  shadow = false
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = shadow;
  m.receiveShadow = shadow;
  parent.add(m);
  return m;
}

/** Размеры, материал, место и поворот коробки. */
type BoxSpec = readonly [number, number, number, THREE.Material, number, number, number, number?, number?, number?];

export function addBox(
  target: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  return put(target, box(w, h, d), mat, x, y, z, rx, ry, rz);
}

export function addBoxes(target: THREE.Object3D, list: readonly BoxSpec[]): void {
  for (const [w, h, d, mat, x, y, z, rx, ry, rz] of list) addBox(target, w, h, d, mat, x, y, z, rx, ry, rz);
}

export function addCyl(
  target: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  rz = 0,
  seg = 10
): THREE.Mesh {
  return put(target, cylinder(rt, rb, h, seg), mat, x, y, z, rx, 0, rz);
}

export function addTorus(
  target: THREE.Object3D,
  radius: number,
  tube: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  rSeg = 5,
  tSeg = 20
): THREE.Mesh {
  return put(target, new THREE.TorusGeometry(radius, tube, rSeg, tSeg), mat, x, y, z, rx, ry, rz);
}

const UP = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();

export type Yz = readonly [y: number, z: number];

/** Ставит меш, вытянутый по Y, между двумя точками одной продольной плоскости. */
function span(m: THREE.Mesh, x: number, a: Yz, b: Yz): THREE.Mesh {
  m.position.set(x, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  m.quaternion.setFromUnitVectors(UP, _dir.set(0, b[0] - a[0], b[1] - a[1]).normalize());
  return m;
}

const lengthOf = (a: Yz, b: Yz) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Круглая труба от точки до точки: концы всегда там, где названы. */
export function tube(parent: THREE.Object3D, mat: THREE.Material, r: number, x: number, a: Yz, b: Yz, seg = 8) {
  const m = new THREE.Mesh(cylinder(r, r, lengthOf(a, b), seg), mat);
  m.castShadow = true;
  parent.add(m);
  return span(m, x, a, b);
}

/** Брус от точки до точки: `w` — толщина поперёк машины, `h` — в продольной плоскости. */
export function beam(parent: THREE.Object3D, mat: THREE.Material, w: number, h: number, x: number, a: Yz, b: Yz) {
  const m = new THREE.Mesh(box(w, lengthOf(a, b), h), mat);
  parent.add(m);
  return span(m, x, a, b);
}

/** Пластина по контуру сбоку: точки (y, z) по кругу, от `x0` до `x1` поперёк машины. */
export function profile(
  parent: THREE.Object3D,
  mat: THREE.Material,
  outline: readonly Yz[],
  x0: number,
  x1: number
): THREE.Mesh {
  const shape = new THREE.Shape(outline.map(([y, z]) => new THREE.Vector2(z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false });
  return put(parent, geo, mat, x1, 0, 0, 0, -Math.PI / 2, 0, true);
}

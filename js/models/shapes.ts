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

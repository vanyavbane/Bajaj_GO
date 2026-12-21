import * as THREE from 'three';
import { box, cylinder } from '../../geom.js';

/** Общие примитивы меша. Числа пропорций живут в specs.js. */

export const FRONT_Z = -1.42;
export const REAR_Z = 0.68;
export const SIDES = [-1, 1] as const;

function put(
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
  if (shadow) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  parent.add(m);
  return m;
}

export function bx(
  parent: THREE.Object3D,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  shadow = false
): THREE.Mesh {
  return put(parent, box(w, h, d), mat, x, y, z, rx, ry, rz, shadow);
}

// axis: 'x' — вдоль оси колеса, 'y' — вертикально, 'z' — вдоль мотоцикла.
export function cl(
  parent: THREE.Object3D,
  mat: THREE.Material,
  rt: number,
  rb: number,
  h: number,
  x: number,
  y: number,
  z: number,
  axis: 'x' | 'y' | 'z' = 'y',
  seg = 10,
  shadow = false
): THREE.Mesh {
  return put(
    parent,
    cylinder(rt, rb, h, seg),
    mat,
    x,
    y,
    z,
    axis === 'z' ? Math.PI / 2 : 0,
    0,
    axis === 'x' ? Math.PI / 2 : 0,
    shadow
  );
}

export function torus(
  parent: THREE.Object3D,
  mat: THREE.Material,
  radius: number,
  tube: number,
  x: number,
  y: number,
  z: number,
  axis: 'x' | 'y' | 'z' = 'x'
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 4, 18), mat);
  m.position.set(x, y, z);
  if (axis === 'x') m.rotation.y = Math.PI / 2;
  if (axis === 'y') m.rotation.x = Math.PI / 2;
  parent.add(m);
  return m;
}

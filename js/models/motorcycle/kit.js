import * as THREE from 'three';
import { box, cylinder } from '../../geom.js';

/** Общие примитивы меша. Числа пропорций живут в specs.js. */

export const FRONT_Z = -1.42;
export const REAR_Z = 0.68;

export function put(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, shadow = false) {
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

export function bx(parent, mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, shadow = false) {
  return put(parent, box(w, h, d), mat, x, y, z, rx, ry, rz, shadow);
}

// axis: 'x' — вдоль оси колеса, 'y' — вертикально, 'z' — вдоль мотоцикла.
export function cl(parent, mat, rt, rb, h, x, y, z, axis = 'y', seg = 10, shadow = false) {
  const geo = cylinder(rt, rb, h, seg);
  const rx = axis === 'z' ? Math.PI / 2 : 0;
  const rz = axis === 'x' ? Math.PI / 2 : 0;
  return put(parent, geo, mat, x, y, z, rx, 0, rz, shadow);
}

export function torus(parent, mat, radius, tube, x, y, z, axis = 'x') {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 4, 18), mat);
  m.position.set(x, y, z);
  if (axis === 'x') m.rotation.y = Math.PI / 2;
  if (axis === 'y') m.rotation.x = Math.PI / 2;
  parent.add(m);
  return m;
}

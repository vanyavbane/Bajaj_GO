import * as THREE from 'three';
import { box, cylinder, roundedBox } from '../../geom.js';
import { put } from '../shapes.js';

/** Общие примитивы меша. Числа пропорций живут в specs.ts, оси и посадка — в engine/ride/bikeFrame.ts. */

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
  const smallest = Math.min(w, h, d);
  const largest = Math.max(w, h, d);
  const geometry = smallest >= 0.045 && largest >= 0.2
    ? roundedBox(w, h, d, Math.min(0.035, smallest * 0.2), 2)
    : box(w, h, d);
  return put(parent, geometry, mat, x, y, z, rx, ry, rz, shadow);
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
  const [rx, ry] = axis === 'x' ? [0, Math.PI / 2] : axis === 'y' ? [Math.PI / 2, 0] : [0, 0];
  return put(parent, new THREE.TorusGeometry(radius, tube, 4, 18), mat, x, y, z, rx, ry);
}

/** Крыло: `n` пластин по дуге вокруг оси колеса. Углы от верха, вперёд — минус. */
export function arcFender(
  parent: THREE.Object3D,
  mat: THREE.Material,
  w: number,
  r: number,
  from: number,
  to: number,
  n: number,
  thick = 0.03
): void {
  const step = (to - from) / n;
  for (let i = 0; i < n; i++) {
    const a = from + step * (i + 0.5);
    bx(parent, mat, w, thick, 2 * r * Math.tan(step / 2) + 0.012, 0, Math.cos(a) * r, Math.sin(a) * r, a, 0, 0, true);
  }
}

import * as THREE from 'three';
import { box, cylinder } from '../../geom.js';

/** Общие примитивы меша. Числа пропорций живут в specs.ts, оси и посадка — в engine/ride/bikeFrame.ts. */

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

const UP = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();

type Yz = readonly [y: number, z: number];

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

/** Брус от точки до точки: `w` — толщина поперёк байка, `h` — в плоскости рамы. */
export function beam(parent: THREE.Object3D, mat: THREE.Material, w: number, h: number, x: number, a: Yz, b: Yz) {
  const m = new THREE.Mesh(box(w, lengthOf(a, b), h), mat);
  parent.add(m);
  return span(m, x, a, b);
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

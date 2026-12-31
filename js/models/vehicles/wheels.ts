/* =========================================================================
 * ТРАФИК: ПРИМИТИВЫ И КОЛЁСА МАШИН
 * -------------------------------------------------------------------------
 * Базовые примитивы (b, cylY), тень колеса, передние поворотные кулаки и
 * задние оси (одинарные и спаренные) в единых группах вращения.
 * ========================================================================= */
import * as THREE from 'three';
import { box, cylinder, roundedBox } from '../../geom.js';
import { G } from '../../state.js';
import { put } from '../shapes.js';
import { rubberDark } from './materials.js';

interface WheelOptions {
  heavy?: boolean;
  spokes?: boolean;
  caliper?: boolean;
  dualRear?: boolean;
}

const TAU = Math.PI * 2;

export function b(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  castShadow = false
): THREE.Mesh {
  const smallest = Math.min(w, h, d);
  // Крупные панели и объёмные детали получают мягкую фаску; тонкие молдинги,
  // рамки и сигнальные элементы остаются чёткими. Всё склеивается mergeStatic.
  const geometry =
    smallest >= 0.08 && Math.max(w, h, d) >= 0.22
      ? roundedBox(w, h, d, Math.min(0.055, smallest * 0.22), 2)
      : box(w, h, d);
  return put(parent, geometry, mat, x, y, z, 0, 0, 0, castShadow);
}

function cylX(
  parent: THREE.Object3D,
  radius: number,
  width: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  seg = 12
): THREE.Mesh {
  return put(parent, cylinder(radius, radius, width, seg), mat, x, y, z, 0, 0, Math.PI / 2);
}

export function cylY(
  parent: THREE.Object3D,
  radius: number,
  height: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  seg = 10
): THREE.Mesh {
  return put(parent, cylinder(radius, radius, height, seg), mat, x, y, z);
}

/**
 * Тень колеса: неподвижный брусок внутри шины. Он склеивается с кузовом, а само
 * колесо крутится и теней не отбрасывает — иначе каждое стоило бы вызова в карте теней.
 */
export function addWheelShadow(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number
): void {
  const side = radius * 1.38;
  b(parent, width * 0.5, side, side, rubberDark, x, y, z, true);
}

function buildWheelParts(
  spin: THREE.Object3D,
  xOff: number,
  radius: number,
  width: number,
  sideSign: 1 | -1,
  opts: WheelOptions
): void {
  cylX(spin, radius, width, G.M.rubber, xOff, 0, 0, opts.heavy ? 14 : 12);

  for (const sx of [-1, 1]) {
    cylX(spin, radius * 0.93, 0.035, rubberDark, xOff + sx * (width / 2 - 0.005), 0, 0, 14);
  }

  cylX(spin, radius * 0.6, width + 0.02, G.M.metalDark, xOff, 0, 0, 10);
  const faceX = xOff + sideSign * (width / 2 + 0.025);

  const spokeCount = opts.heavy ? 6 : 5;
  if (opts.spokes !== false) {
    for (let i = 0; i < spokeCount; i += 1) {
      const spoke = b(spin, 0.035, radius * 0.95, opts.heavy ? 0.1 : 0.07, G.M.chrome, faceX, 0, 0);
      spoke.rotation.x = (i / spokeCount) * Math.PI;
    }
  }
  cylX(spin, radius * 0.2, width + 0.09, G.M.chrome, xOff, 0, 0, 10);

  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * TAU;
    b(spin, 0.03, 0.04, 0.04, G.M.metalDark, faceX, Math.cos(a) * radius * 0.32, Math.sin(a) * radius * 0.32);
  }
}

function addFrontWheel(
  hiDetail: THREE.Object3D,
  wheels: THREE.Object3D[],
  frontPivots: THREE.Object3D[],
  x: number,
  z: number,
  radius: number,
  width: number,
  opts: WheelOptions
): void {
  const pivot = new THREE.Group();
  pivot.position.set(x, radius, z);
  const spin = new THREE.Group();
  pivot.add(spin);

  const sideSign: 1 | -1 = x >= 0 ? 1 : -1;
  buildWheelParts(spin, 0, radius, width, sideSign, opts);

  addWheelShadow(hiDetail, x, radius, z, radius, width);
  if (opts.caliper) {
    b(hiDetail, 0.06, radius * 0.32, radius * 0.24, G.M.filterRed, x - sideSign * (width / 2 + 0.03), radius * 1.45, z);
  }

  hiDetail.add(pivot);
  wheels.push(spin);
  frontPivots.push(pivot);
}

/** Вся задняя ось (2 или 4 колеса) в одной группе spin: 1 draw call вместо 2–4. */
function addRearAxle(
  hiDetail: THREE.Object3D,
  wheels: THREE.Object3D[],
  x: number,
  z: number,
  radius: number,
  width: number,
  opts: WheelOptions
): void {
  const pivot = new THREE.Group();
  pivot.position.set(0, radius, z);
  const spin = new THREE.Group();
  pivot.add(spin);

  buildWheelParts(spin, -x, radius, width, -1, opts);
  buildWheelParts(spin, x, radius, width, 1, opts);
  if (opts.dualRear) {
    const inner = x - width - 0.06;
    buildWheelParts(spin, -inner, radius, width, -1, opts);
    buildWheelParts(spin, inner, radius, width, 1, opts);
  }
  for (const side of [-x, x]) addWheelShadow(hiDetail, side, radius, z, radius, width);

  hiDetail.add(pivot);
  wheels.push(spin);
}

/** От борта до середины колеса: шина не выступает за кузов. */
function wheelInset(width: number): number {
  return width / 2 + 0.03;
}

export function addWheelSet(
  hiDetail: THREE.Object3D,
  wheels: THREE.Object3D[],
  frontPivots: THREE.Object3D[],
  halfW: number,
  zF: number | null,
  zR: number | number[],
  radius: number,
  width: number,
  opts: WheelOptions = {}
): void {
  const x = halfW - wheelInset(width);
  if (zF != null) {
    addFrontWheel(hiDetail, wheels, frontPivots, -x, zF, radius, width, { ...opts, caliper: true });
    addFrontWheel(hiDetail, wheels, frontPivots, x, zF, radius, width, { ...opts, caliper: true });
  }
  const rearZ = Array.isArray(zR) ? zR : [zR];
  for (const z of rearZ) {
    addRearAxle(hiDetail, wheels, x, z, radius, width, opts);
  }
}

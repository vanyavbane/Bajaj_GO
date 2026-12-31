/* =========================================================================
 * ТРАФИК: КУЗОВ, АРКИ, ДВЕРИ, ЗЕРКАЛА И КРЫША
 * -------------------------------------------------------------------------
 * Профильный кузов с колёсными нишами, штампованные двери, распашная
 * водительская дверь на петле, боковые зеркала и скруглённая крыша.
 * ========================================================================= */
import * as THREE from 'three';
import { mergeStatic } from '../../mergeStatic.js';
import { G } from '../../state.js';
import { profile, type Yz } from '../shapes.js';
import { amberMat, carGlassMat, doorReflectorMat, type DoorSpec, type DriverDoor, farGlassMat } from './materials.js';
import { b } from './wheels.js';

interface DoorOptions {
  /** Дверь кабины грузовика: во всю высоту, со своим окном. */
  cab?: boolean;
  /** Где висит подножка: рядом с колесом, а не поверх него. */
  stepZ?: number;
}

interface BodyShape {
  w: number;
  bottom: number;
  /** Верхняя линия кузова спереди назад: капот, линия окон, багажник или скос кабины. */
  top: readonly Yz[];
  /** Оси, которые проходят через этот кузов. */
  wheels: readonly number[];
  wheelR: number;
  wheelW: number;
  /** Накладка по кромке арки. */
  trim?: THREE.Material;
}

/** Зазор между шиной и кромкой арки. */
export const ARCH_GAP = 0.07;

/** Дуга арки от переднего нижнего угла к заднему, на расстоянии `reach` от оси колеса. */
function archLine(axleZ: number, r: number, reach: number, bottom: number): Yz[] {
  const low = Math.asin(Math.min(1, Math.max(0, bottom - r) / reach));
  const steps = 8;
  return Array.from({ length: steps + 1 }, (_, i): Yz => {
    const a = Math.PI - low - ((Math.PI - 2 * low) * i) / steps;
    return [r + Math.sin(a) * reach, axleZ + Math.cos(a) * reach];
  });
}

/**
 * Кузов по профилю сбоку с настоящими колёсными нишами. Середина сплошная, борт —
 * пластина с круглыми вырезами, поэтому колесо стоит внутри, а не снаружи.
 */
export function addBody(parent: THREE.Object3D, mat: THREE.Material, shape: BodyShape): void {
  const { w, bottom, top, wheelR: r, wheelW, trim = mat } = shape;
  const front = top[0]![1];
  const back = top[top.length - 1]![1];
  const half = w / 2;
  const core = half - wheelW - 0.12;
  const reach = r + ARCH_GAP;
  const niche = r + reach - bottom;
  const overTop = [...top].reverse();
  profile(parent, mat, [[bottom, front], [bottom, back], ...overTop], -core, core);

  const axles = [...shape.wheels].sort((p, q) => p - q);
  const outline: Yz[] = [[bottom, front]];
  for (const z of axles) {
    const arch = archLine(z, r, reach, bottom);
    outline.push(...(bottom < r ? [[bottom, z - reach] as const, ...arch, [bottom, z + reach] as const] : arch));
  }
  outline.push([bottom, back], ...overTop);

  for (const side of [-1, 1]) {
    profile(parent, mat, outline, side < 0 ? -half : core, side < 0 ? -core : half);
    for (const z of axles) {
      b(parent, 0.02, niche, reach * 2, G.M.mattePlastic, side * core, bottom + niche / 2, z);
      const lip = [...archLine(z, r, reach, bottom), ...archLine(z, r, reach + 0.05, bottom).reverse()];
      profile(parent, trim, lip, side * half - 0.025, side * half + 0.025);
    }
  }
}

export function addDoor(
  parent: THREE.Object3D,
  side: number,
  halfW: number,
  z: number,
  len: number,
  height: number,
  y: number,
  bodyMat: THREE.Material,
  opts: DoorOptions = {}
): void {
  const x = side * (halfW + 0.025);
  const dk = G.M.mattePlastic;
  b(parent, 0.05, height, len, bodyMat, x, y, z);
  const cx = x + side * 0.035;
  b(parent, 0.02, 0.03, len, dk, cx, y + height / 2, z);
  b(parent, 0.02, 0.03, len, dk, cx, y - height / 2, z);
  b(parent, 0.02, height, 0.03, dk, cx, y, z - len / 2);
  b(parent, 0.02, height, 0.03, dk, cx, y, z + len / 2);
  const belt = opts.cab ? y : y + height * 0.45;
  if (opts.cab) b(parent, 0.02, height * 0.4, len * 0.84, carGlassMat, cx - side * 0.005, y + height * 0.24, z);
  b(parent, 0.02, 0.025, len * 0.86, G.M.chrome, cx, belt, z);
  if (opts.cab) b(parent, 0.04, 0.18, 0.05, G.M.chrome, cx, y - height * 0.12, z + len * 0.4);
  else b(parent, 0.04, 0.035, 0.1, G.M.chrome, cx, y + height * 0.3, z + len * 0.3);
  b(parent, 0.025, 0.04, len * 0.9, dk, cx, y - height * 0.34, z);
  if (opts.stepZ !== undefined)
    b(parent, 0.24, 0.06, 0.44, G.M.metalDark, side * halfW, y - height / 2 - 0.16, opts.stepZ);
}

/** Дверь кабины грузовика от `bottom` до `top`: верхняя часть — окно. */
export function cabDoor(z: number, len: number, bottom: number, top: number): DoorSpec {
  const window = (top - bottom) * 0.46;
  const height = top - bottom - window;
  return { z, len, y: bottom + height / 2, height, window };
}

/** Обе двери кабины с подножками у передней кромки. */
export function addCabDoors(
  parent: THREE.Object3D,
  halfW: number,
  { z, len, y, height, window }: DoorSpec,
  bodyMat: THREE.Material,
  stepZ?: number
): void {
  for (const side of [-1, 1]) {
    addDoor(parent, side, halfW, z, len, height + window, y + window / 2, bodyMat, { cab: true, stepZ });
  }
}

/** Распахнутая дверь на петле и тёмный проём под ней. */
export function buildDriverDoor(halfW: number, spec: DoorSpec, bodyMat: THREE.Material): DriverDoor {
  const { z, len, y, height, window, rake = 0 } = spec;
  const group = new THREE.Group();
  const hinge = new THREE.Group();
  const x = -(halfW + 0.075);
  const front = z - len / 2;
  const belt = y + height / 2;
  const top = belt + window;
  const back = front + len;
  const opening: Yz[] = [
    [y - height / 2, front],
    [y - height / 2, back],
    [top, back],
    [top, front + rake],
    [belt, front],
  ];
  profile(group, G.M.mattePlastic, opening, x - 0.015, x + 0.015);
  hinge.position.set(x - 0.03, y, front);
  b(hinge, 0.07, height, len, bodyMat, 0, 0, len / 2);
  b(hinge, 0.03, height * 0.8, len * 0.86, G.M.mattePlastic, 0.045, 0, len / 2);
  b(hinge, 0.06, 0.05, len * 0.4, G.M.chrome, 0.07, height * 0.12, len * 0.5);
  const sill = height / 2;
  profile(
    hinge,
    farGlassMat,
    [
      [sill, 0.05],
      [sill, len - 0.05],
      [sill + window, len - 0.05],
      [sill + window, rake + 0.05],
    ],
    -0.02,
    0.02
  );
  b(hinge, 0.06, 0.05, len - rake, bodyMat, 0, sill + window, (len + rake) / 2);
  b(hinge, 0.02, 0.1, len * 0.5, doorReflectorMat, 0.07, -height * 0.25, len * 0.62);
  mergeStatic(hinge, { palette: 'one' });
  group.add(hinge);
  group.visible = false;
  return { group, hinge, len, z, top };
}

/** Зеркало на борту `side`; `halfW` — расстояние от середины машины до крепления. */
export function addMirror(
  parent: THREE.Object3D,
  side: number,
  halfW: number,
  y: number,
  z: number,
  bodyMat: THREE.Material,
  big = false
): void {
  const s = side;
  const x = side * halfW;
  const scale = big ? 1.55 : 1;
  b(parent, 0.18 * scale, 0.035, 0.035, G.M.mattePlastic, x + s * 0.1 * scale, y + 0.03, z);
  b(parent, 0.18 * scale, 0.035, 0.035, G.M.mattePlastic, x + s * 0.1 * scale, y - 0.03, z);
  b(parent, 0.11 * scale, 0.13 * scale, 0.22 * scale, bodyMat, x + s * 0.2 * scale, y, z);
  b(parent, 0.012, 0.09 * scale, 0.16 * scale, carGlassMat, x + s * 0.26 * scale, y, z);
  b(parent, 0.02, 0.035, 0.06, amberMat, x + s * 0.2 * scale, y - 0.045 * scale, z - 0.1 * scale);
  if (big) {
    b(parent, 0.08, 0.16, 0.1, G.M.mattePlastic, x + s * 0.22, y - 0.16, z);
    b(parent, 0.012, 0.1, 0.07, carGlassMat, x + s * 0.27, y - 0.16, z);
  }
}

/** Крыша от `bottom` до `top`: каждый слой меньше нижнего. */
export function roundedRoof(
  parent: THREE.Object3D,
  mat: THREE.Material,
  w: number,
  len: number,
  bottom: number,
  top: number,
  z: number,
  layers = 2
): void {
  const h = (top - bottom) / layers;
  for (let i = 0; i < layers; i += 1)
    b(parent, w - i * 0.12, h, len - i * 0.12, mat, 0, bottom + h * (i + 0.5), z, true);
}

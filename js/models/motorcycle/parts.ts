import * as THREE from 'three';
import { G } from '../../state.js';
import {
  AXLE_Y,
  type BarsKind,
  type BikeFrame,
  ENGINE_FRONT_Z,
  HEAD_Y,
  barsZ,
  forkZ,
} from '../../engine/ride/bikeFrame.js';
import { SIDES } from '../shapes.js';
import { arcFender, beam, bx, cl, torus, tube } from './kit.js';
import { tankBox } from './specs.js';
import { plateFor } from '../plate.js';
import { accentMat, tailLightBrakeMat, tankMat } from '../playerMaterials.js';

/**
 * Рама, мотор, вилка, бак, сиденье и руль одной версии. Всё, что крепится к
 * осям и колонке, строится от BikeFrame: своих координат колёс здесь нет.
 */

export interface WheelStyleOpts {
  spokes?: number;
  spokeW?: number;
  spokeD?: number;
  spokeMat?: THREE.Material;
  whitewall?: boolean;
  disc?: boolean;
  perf?: boolean;
  drum?: boolean;
}

/** Стили колёс: спицы у Boxer, литые у Pulsar и Dominar, круизерные у Avenger. */
export const WHEEL_STYLES = {
  spokedDrum: { spokes: 6, spokeW: 0.032, spokeD: 0.045, drum: true },
  spokedDisc: { spokes: 6, spokeW: 0.032, spokeD: 0.045, disc: true, drum: true },
  alloy5: { spokes: 5, spokeW: 0.055, spokeD: 0.12, disc: true },
  alloyPerf: { spokes: 5, spokeW: 0.058, spokeD: 0.13, disc: true, perf: true },
  cruiser5: { spokes: 5, spokeW: 0.075, spokeD: 0.15, disc: true, perf: true, whitewall: true },
} satisfies Record<string, WheelStyleOpts>;

export interface BikeSpec {
  id?: string;
  family: import('../../game-state.js').BikeVariant;
  style: keyof typeof WHEEL_STYLES;
  goldShocks?: boolean;
  forwardControls?: boolean;
  chainGuard?: boolean;
  liquid?: boolean;
  fins?: number;
  radiator?: boolean;
  oilCooler?: boolean;
  darkExhaust?: boolean;
  dualExhaust?: boolean;
  sideVents?: boolean;
  darkFork?: boolean;
  forkGaiters?: boolean;
  fenderKind?: string;
  caliperGold?: boolean;
  headlight?: string;
  sportFairing?: boolean;
  windscreen?: boolean;
  tail?: string;
  spoiler?: boolean;
  bars: BarsKind;
  roundDash?: boolean;
  twinGauges?: boolean;
  aluPegs?: boolean;
  extras?: string;
  tank?: {
    kind?: string;
    w?: number;
    h?: number;
    stripe?: boolean;
    goldMold?: boolean;
    pads?: boolean;
  };
  seat?: { kind?: string; leather?: boolean; stripe?: boolean };
}

function radial(count: number, r: number, fn: (a: number, y: number, z: number) => void, phase = 0): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + phase;
    fn(a, Math.cos(a) * r, Math.sin(a) * r);
  }
}

export function buildWheelStyle(radius: number, width: number, opts: WheelStyleOpts): THREE.Group {
  const M = G.M;
  const group = new THREE.Group();
  const face = width / 2 + 0.012;
  const spokeMat = opts.spokeMat || M.chrome;
  for (const s of SIDES) {
    torus(group, M.chrome, radius * 0.73, 0.014, s * face, 0, 0);
    radial(opts.spokes || 5, radius * 0.37, (a, y, z) => {
      bx(group, spokeMat, opts.spokeW || 0.05, radius * 0.66, opts.spokeD || 0.08, s * face, y, z).rotation.x = a;
    });
    cl(group, M.chrome, radius * 0.2, radius * 0.2, width + 0.08, 0, 0, 0, 'x', 10);
    radial(5, radius * 0.28, (_, y, z) => bx(group, M.metalDark, 0.03, 0.035, 0.035, s * (face + 0.012), y, z));
    if (opts.whitewall) torus(group, M.plateMat, radius * 0.84, 0.012, s * (face - 0.004), 0, 0);
    if (opts.disc) {
      cl(group, M.chrome, radius * 0.74, radius * 0.74, 0.022, s * (face + 0.018), 0, 0, 'x', 16);
      cl(group, M.metalDark, radius * 0.46, radius * 0.46, 0.03, s * (face + 0.012), 0, 0, 'x', 12);
      if (opts.perf)
        radial(6, radius * 0.53, (_, y, z) => bx(group, M.metalDark, 0.05, 0.05, 0.03, s * (face + 0.032), y, z));
      radial(
        5,
        radius * 0.29,
        (_, y, z) => cl(group, M.chrome, 0.018, 0.018, 0.034, s * (face + 0.03), y, z, 'x', 6),
        0.3
      );
      torus(group, M.chrome, radius * 0.72, 0.008, s * (face + 0.026), 0, 0, 'x');
    }
    if (opts.drum) {
      cl(group, M.metalDark, radius * 0.42, radius * 0.42, 0.05, s * face, 0, 0, 'x', 12);
      cl(group, M.chrome, radius * 0.16, radius * 0.16, 0.065, s * (face + 0.03), 0, 0, 'x', 8);
      radial(8, radius * 0.42, (_, y, z) => bx(group, M.metalDark, 0.018, 0.02, 0.05, s * (face + 0.02), y, z));
    }
  }
  return group;
}

/* ---------- общие узлы ---------- */

export function buildFrame(v: THREE.Object3D, spec: BikeSpec, f: BikeFrame): void {
  const M = G.M;
  const shockMat = spec.goldShocks ? M.goldMetal : M.chrome;
  const head = (y: number) => [y, forkZ(f, y) + 0.05] as const;
  const seat = [0.8, 0.12] as const;
  const pivot = [0.42, 0.1] as const;
  const axle = [AXLE_Y, f.rearZ] as const;
  for (const s of SIDES) {
    beam(v, M.metalDark, 0.05, 0.06, s * 0.1, head(0.98), seat);
    beam(v, M.metalDark, 0.05, 0.06, s * 0.12, head(0.84), [0.5, ENGINE_FRONT_Z + 0.03]);
    beam(v, M.metalDark, 0.05, 0.06, s * 0.12, seat, pivot);
    beam(v, M.metalDark, 0.045, 0.05, s * 0.14, seat, [0.84, f.rearZ + 0.12]);
    // Маятник: от рамы до задней оси, снаружи шины и диска.
    beam(v, M.metalDark, 0.05, 0.075, s * 0.215, pivot, axle);
    const low = [AXLE_Y + 0.08, f.rearZ - 0.08] as const;
    const high = [0.82, f.rearZ - 0.2] as const;
    tube(v, shockMat, 0.028, s * 0.26, low, high);
    for (let i = 1; i <= 4; i++) {
      const k = i / 5.5;
      const coil = torus(v, shockMat, 0.045, 0.011, s * 0.26, low[0] + (high[0] - low[0]) * k, low[1] - 0.12 * k, 'y');
      coil.rotation.x -= 0.28;
    }
    bx(v, M.metalDark, 0.14, 0.03, 0.06, s * 0.2, high[0], high[1]);
    // Подножки: гонщика — там, куда ставит ноги посадка, пассажира — на маятнике.
    beam(v, M.metalDark, 0.05, 0.045, s * 0.24, [0.46, -0.2], [f.peg.y, f.peg.z]);
    bx(v, M.metalDark, 0.2, 0.045, 0.07, s * 0.3, f.peg.y, f.peg.z);
    bx(v, M.rubber, 0.13, 0.035, 0.075, s * f.peg.x, f.peg.y, f.peg.z);
    bx(v, M.metalDark, 0.16, 0.04, 0.06, s * 0.31, 0.46, 0.34);
    bx(v, M.rubber, 0.1, 0.03, 0.065, s * 0.36, 0.46, 0.34);
  }
  bx(v, M.metalDark, 0.36, 0.05, 0.07, 0, 0.44, 0.1);
  beam(v, M.metalDark, 0.13, 0.12, 0, head(0.84), head(1.0));
  cl(v, M.chrome, 0.018, 0.018, 0.5, 0, AXLE_Y, f.rearZ, 'x', 8);
  // Цепь: верхняя и нижняя ветви слева.
  beam(v, M.metalDark, 0.02, 0.025, -0.17, [0.46, 0.02], [AXLE_Y + 0.1, f.rearZ]);
  beam(v, M.metalDark, 0.02, 0.025, -0.17, [0.34, 0.02], [AXLE_Y - 0.1, f.rearZ]);
  if (spec.chainGuard) beam(v, M.chrome, 0.035, 0.055, -0.175, [0.52, 0.04], [AXLE_Y + 0.17, f.rearZ + 0.04]);
}

/** Двигатель собран вокруг z = −0.42 и стоит целиком ближе к седлу. */
export const ENGINE_SHIFT_Z = 0.22;

export function buildEngine(parent: THREE.Object3D, spec: BikeSpec, f: BikeFrame): void {
  const M = G.M;
  const v = new THREE.Group();
  v.position.z = ENGINE_SHIFT_Z;
  parent.add(v);
  bx(v, M.metalDark, 0.44, 0.3, 0.52, 0, 0.42, -0.42, 0, 0, 0, true);
  cl(v, M.chrome, 0.115, 0.115, 0.05, 0.245, 0.42, -0.42, 'x', 12);
  cl(v, M.metalDark, 0.1, 0.1, 0.04, -0.245, 0.42, -0.42, 'x', 10);

  if (spec.liquid) {
    bx(v, M.metalDark, 0.34, 0.42, 0.34, 0, 0.72, -0.5, 0, 0, 0, true);
    bx(v, M.chrome, 0.36, 0.06, 0.36, 0, 0.94, -0.5);
  } else {
    bx(v, M.metalDark, 0.31, 0.36, 0.32, 0, 0.7, -0.5, 0, 0, 0, true);
    for (let i = 0; i < (spec.fins || 4); i++) bx(v, M.metalDark, 0.36, 0.018, 0.36, 0, 0.55 + i * 0.075, -0.5);
    bx(v, M.chrome, 0.32, 0.06, 0.34, 0, 0.9, -0.5);
  }
  bx(v, M.metalDark, 0.28, 0.12, 0.3, 0, 0.88, -0.5);
  cl(v, M.metalDark, 0.035, 0.035, 0.1, 0.1, 0.95, -0.5, 'y', 8);

  if (spec.radiator) {
    bx(v, M.metalDark, 0.38, 0.36, 0.06, 0, 0.7, -0.83, 0, 0, 0, true);
    for (let i = 0; i < 5; i++) bx(v, M.chrome, 0.34, 0.012, 0.03, 0, 0.56 + i * 0.07, -0.87);
  }
  if (spec.oilCooler) {
    bx(v, M.metalDark, 0.3, 0.15, 0.05, 0, 0.61, -0.86);
    for (const y of [0.57, 0.63]) bx(v, M.chrome, 0.28, 0.012, 0.03, 0, y, -0.89);
  }
  bx(v, M.mattePlastic, 0.17, 0.19, 0.3, -0.29, 0.62, -0.25);
  bx(v, M.metalDark, 0.14, 0.13, 0.18, -0.2, 0.62, -0.42);
  bx(v, M.chrome, 0.15, 0.11, 0.02, -0.2, 0.62, -0.52);
  cl(v, M.metalDark, 0.012, 0.012, 0.2, -0.14, 0.72, -0.38, 'y', 6);
  cl(v, M.chrome, 0.03, 0.03, 0.025, -0.2, 0.69, -0.42, 'y', 8);

  const pipeMat = spec.darkExhaust ? M.metalDark : M.chrome;
  for (const s of spec.dualExhaust ? SIDES : ([1] as const)) {
    // Колено от цилиндра под двигатель, дальше глушитель снаружи маятника.
    tube(parent, pipeMat, 0.034, s * 0.2, [0.66, ENGINE_FRONT_Z + 0.06], [0.36, ENGINE_FRONT_Z + 0.02]);
    tube(parent, pipeMat, 0.034, s * 0.24, [0.36, ENGINE_FRONT_Z + 0.02], [0.33, -0.04]);
    const from = [0.34, -0.06] as const;
    const to = [0.42, f.rearZ + 0.24] as const;
    tube(parent, pipeMat, 0.068, s * 0.315, from, to, 10);
    beam(parent, M.metalDark, 0.02, 0.055, s * 0.386, [0.37, 0.12], [0.41, f.rearZ + 0.1]);
    tube(parent, M.metalDark, 0.05, s * 0.315, to, [0.427, f.rearZ + 0.31], 8);
  }

  for (const s of SIDES) {
    bx(v, tankMat, 0.06, 0.22, 0.34, s * 0.3, 0.66, -0.02, 0, 0, 0, true);
    bx(v, M.metalDark, 0.02, 0.06, 0.16, s * 0.335, 0.7, -0.04);
    bx(v, M.chrome, 0.012, 0.018, 0.26, s * 0.338, 0.735, -0.02);
    bx(v, accentMat, 0.012, 0.035, 0.07, s * 0.339, 0.66, -0.08);
    if (spec.sideVents) for (const z of [-0.14, -0.06]) bx(v, M.mattePlastic, 0.025, 0.1, 0.02, s * 0.336, 0.66, z);
  }
}

/** Передок в системе байка: поворачивается с рулём, но не ходит с подвеской. */
export function buildFork(v: THREE.Object3D, spec: BikeSpec, f: BikeFrame): void {
  const M = G.M;
  const forkMat = spec.darkFork ? M.metalDark : M.chrome;
  const at = (y: number) => [y, forkZ(f, y)] as const;
  for (const s of SIDES) {
    tube(v, forkMat, 0.03, s * 0.17, at(AXLE_Y), at(HEAD_Y));
    tube(v, M.metalDark, 0.042, s * 0.17, at(AXLE_Y - 0.03), at(0.62));
    if (spec.forkGaiters)
      for (const y of [0.66, 0.73, 0.8]) tube(v, M.rubber, 0.046, s * 0.17, at(y - 0.025), at(y + 0.025));
  }
  bx(v, M.metalDark, 0.42, 0.05, 0.1, 0, HEAD_Y, forkZ(f, HEAD_Y));
  bx(v, M.metalDark, 0.42, 0.05, 0.1, 0, 0.82, forkZ(f, 0.82));
  buildHeadlight(v, spec, forkZ(f, 0.93) - 0.1);
}

/** Крыло и суппорты: начало координат — передняя ось, ходят вместе с колесом. */
export function buildFrontAxle(v: THREE.Object3D, spec: BikeSpec): void {
  const M = G.M;
  const wing = spec.fenderKind || 'plain';
  const cruiser = wing === 'cruiser';
  arcFender(v, tankMat, 0.22, 0.385, -0.55, cruiser ? 1.5 : 1.15, cruiser ? 8 : 6);
  if (wing === 'accent') arcFender(v, accentMat, 0.12, 0.402, -0.3, 0.7, 4, 0.015);
  else arcFender(v, M.chrome, 0.045, 0.404, -0.4, cruiser ? 1.3 : 0.8, cruiser ? 6 : 4, 0.018);
  for (const s of SIDES) {
    bx(v, M.metalDark, 0.03, 0.03, 0.16, s * 0.12, 0.3, 0.1, 0.35);
    if (!spec.style.startsWith('spokedDrum')) {
      const calMat = spec.caliperGold ? M.goldMetal : s > 0 ? M.filterRed : M.metalDark;
      bx(v, calMat, 0.05, 0.12, 0.08, s * 0.135, 0.1, 0.17, 0.5);
    }
  }
  cl(v, M.chrome, 0.016, 0.016, 0.4, 0, 0, 0, 'x', 8);
}

/** Задний суппорт: начало координат — задняя ось. */
export function buildRearCaliper(v: THREE.Object3D): void {
  bx(v, G.M.metalDark, 0.055, 0.1, 0.1, 0.155, 0.08, -0.16);
  bx(v, G.M.filterRed, 0.05, 0.08, 0.08, 0.165, 0.07, -0.15);
}

/** Фара; `zLamp` — середина корпуса перед вилкой. */
function buildHeadlight(v: THREE.Object3D, spec: BikeSpec, zLamp: number): void {
  const M = G.M;
  const kind = spec.headlight || 'round';
  if (kind === 'round' || kind === 'cruiser') {
    const big = kind === 'cruiser';
    const r = big ? 0.16 : 0.135;
    cl(v, M.chrome, r, r * 0.9, big ? 0.2 : 0.16, 0, 0.93, zLamp - 0.04, 'z', 16, true);
    cl(v, M.goldMetal, r * 0.78, r * 0.7, 0.02, 0, 0.93, zLamp - 0.1, 'z', 14);
    cl(v, M.headlightMat, r * 0.42, r * 0.42, 0.035, 0, 0.93, zLamp - 0.125, 'z', 10);
    cl(v, M.glass, r * 0.86, r * 0.86, 0.03, 0, 0.93, zLamp - 0.14, 'z', 16);
    torus(v, M.chrome, r * 0.9, 0.012, 0, 0.93, zLamp - 0.15, 'z');
    torus(v, M.drlMat, r * 0.8, 0.007, 0, 0.93, zLamp - 0.155, 'z');
    bx(v, M.chrome, big ? 0.3 : 0.24, 0.035, 0.16, 0, big ? 1.11 : 1.05, zLamp - 0.06, 0.28);
    bx(v, M.metalDark, 0.05, 0.08, 0.12, 0, 0.93, zLamp + 0.08, 0.1);
  } else if (kind === 'claw' || kind === 'led') {
    const sport = kind === 'led' && spec.sportFairing;
    for (const s of SIDES) {
      bx(
        v,
        tankMat,
        0.2,
        0.24,
        sport ? 0.26 : 0.2,
        s * 0.15,
        0.98,
        zLamp + 0.02,
        sport ? 0.22 : 0.12,
        s * 0.24,
        s * 0.12,
        true
      );
      bx(v, accentMat, 0.02, 0.1, 0.13, s * 0.255, 0.99, zLamp - 0.04, 0.12, s * 0.24, s * 0.12);
    }
    bx(v, M.mattePlastic, 0.3, 0.16, 0.09, 0, 0.9, zLamp - 0.05, 0.1);
    bx(v, M.headlightMat, kind === 'led' ? 0.24 : 0.2, kind === 'led' ? 0.09 : 0.13, 0.04, 0, 0.9, zLamp - 0.11);
    bx(v, M.drlMat, 0.22, 0.018, 0.03, 0, kind === 'led' ? 0.97 : 0.99, zLamp - 0.12);
    if (kind === 'led') {
      bx(v, tankMat, 0.36, 0.1, 0.2, 0, 1.12, zLamp + 0.05, 0.2);
      if (spec.windscreen) bx(v, M.smokedGlass, 0.4, 0.28, 0.02, 0, 1.26, zLamp + 0.12, -0.42);
    } else bx(v, tankMat, 0.3, 0.05, 0.24, 0, 1.11, zLamp + 0.06, 0.16);
  }
  for (const s of SIDES) {
    bx(v, M.chrome, 0.02, 0.02, 0.2, s * 0.29, 0.91, zLamp - 0.02);
    bx(v, M.amberMat, 0.055, 0.05, 0.07, s * 0.33, 0.91, zLamp - 0.1);
  }
}

/* ---------- бак, сиденье, хвост ---------- */

export function buildTank(tp: THREE.Object3D, spec: BikeSpec, f: BikeFrame): void {
  const M = G.M;
  const t = spec.tank || {};
  const kind = t.kind || 'plain';
  const { w, h, len, y, z } = tankBox(spec, f);

  if (kind === 'plain') {
    bx(tp, tankMat, w, h, len, 0, y, z, 0, 0, 0, true);
    bx(tp, tankMat, w * 0.82, 0.08, len * 0.9, 0, y + h / 2 + 0.03, z, 0.04);
    cl(tp, M.chrome, 0.06, 0.06, 0.035, 0, y + h / 2 + 0.09, z - len * 0.18, 'y', 10);
    for (const s of SIDES) {
      if (t.stripe !== false) bx(tp, accentMat, 0.018, 0.06, len * 0.7, s * (w / 2 + 0.012), y - 0.02, z);
      if (t.goldMold) bx(tp, M.goldMetal, 0.02, 0.025, len * 0.72, s * (w / 2 + 0.02), y + 0.08, z);
    }
  } else if (kind === 'clinch') {
    bx(tp, tankMat, w, h, len * 0.68, 0, y + 0.02, z - 0.05, 0.08, 0, 0, true);
    bx(tp, tankMat, w * 0.8, h * 0.66, len * 0.45, 0, y - 0.06, z + len * 0.46, 0.14);
    bx(tp, tankMat, w * 0.9, h * 0.5, len * 0.3, 0, y + 0.11, z - len * 0.5, 0.22);
    cl(tp, M.chrome, 0.06, 0.06, 0.035, 0, y + h / 2 + 0.13, z - 0.08, 'y', 10);
    for (const s of SIDES) {
      bx(tp, accentMat, 0.02, 0.08, len * 0.55, s * (w / 2 + 0.012), y + 0.02, z, 0.1);
      if (t.pads) bx(tp, M.mattePlastic, 0.06, 0.19, 0.2, s * (w / 2 + 0.035), y - 0.04, z + 0.02);
    }
  } else if (kind === 'muscular') {
    bx(tp, tankMat, w, h, len, 0, y + 0.02, z, 0, 0, 0, true);
    bx(tp, tankMat, w * 0.86, 0.12, len * 0.8, 0, y + h / 2 + 0.05, z);
    for (const s of SIDES) {
      bx(tp, tankMat, 0.08, h * 0.78, len * 0.7, s * (w / 2 + 0.03), y - 0.03, z, 0, s * 0.12, 0, true);
      bx(tp, M.mattePlastic, 0.03, 0.1, len * 0.5, s * (w / 2 + 0.075), y - 0.06, z);
      bx(tp, accentMat, 0.018, 0.05, len * 0.62, s * (w / 2 + 0.045), y + 0.1, z);
    }
    cl(tp, M.chrome, 0.065, 0.065, 0.04, 0, y + h / 2 + 0.13, z - 0.12, 'y', 10);
  } else if (kind === 'sport') {
    bx(tp, tankMat, w, h, len * 0.7, 0, y + 0.08, z - 0.02, 0.3, 0, 0, true);
    bx(tp, tankMat, w * 0.82, h * 0.7, len * 0.48, 0, y - 0.08, z + len * 0.4, 0.12);
    bx(tp, tankMat, w * 0.88, 0.1, len * 0.5, 0, y + h / 2 + 0.1, z - 0.06, 0.3);
    for (const s of SIDES) {
      bx(tp, M.mattePlastic, 0.06, 0.18, len * 0.5, s * (w / 2 + 0.03), y - 0.02, z + 0.04, 0.2);
      bx(tp, accentMat, 0.02, 0.06, len * 0.5, s * (w / 2 + 0.04), y + 0.1, z, 0.2);
    }
    cl(tp, M.chrome, 0.055, 0.055, 0.035, 0, y + h / 2 + 0.18, z - 0.12, 'y', 10);
  } else if (kind === 'teardrop') {
    bx(tp, tankMat, w, h, len * 0.55, 0, y + 0.02, z - len * 0.14, 0, 0, 0, true);
    bx(tp, tankMat, w * 1.04, h * 0.84, len * 0.5, 0, y - 0.03, z + len * 0.22);
    bx(tp, tankMat, w * 0.74, h * 0.5, len * 0.44, 0, y - 0.08, z + len * 0.55);
    cl(tp, M.chrome, 0.07, 0.07, 0.045, 0, y + h / 2 + 0.13, z - len * 0.18, 'y', 10);
    for (const s of SIDES) {
      bx(tp, accentMat, 0.02, 0.07, len * 0.95, s * (w / 2 + 0.025), y - 0.02, z + len * 0.12);
      bx(tp, M.chrome, 0.02, 0.025, len * 0.8, s * (w / 2 + 0.04), y + 0.1, z + len * 0.1);
    }
    bx(tp, M.chrome, 0.025, 0.03, len * 0.95, 0, y + h / 2 + 0.15, z + len * 0.12);
    bx(tp, M.chrome, 0.09, 0.055, 0.12, 0, y + 0.04, z - len * 0.4);
  }
  for (const s of SIDES) {
    bx(tp, accentMat, 0.015, 0.045, 0.14, s * (w / 2 + 0.05), y + 0.04, z - 0.1);
    bx(tp, M.chrome, 0.012, 0.02, 0.1, s * (w / 2 + 0.062), y + 0.085, z + 0.08);
  }
  cl(tp, M.chrome, 0.075, 0.075, 0.012, 0, y + h / 2 + 0.075, z - 0.18, 'y', 14);
}

/** Хвост собран вокруг заднего колеса на этом z и едет вместе с осью. */
const TAIL_AXLE_Z = 0.68;

export function buildSeatTail(parent: THREE.Object3D, spec: BikeSpec, f: BikeFrame): void {
  const M = G.M;
  let tp = parent;
  const seat = spec.seat || {};
  const kind = seat.kind || 'step';
  const leather = seat.leather ? M.leather : M.mattePlastic;

  if (kind === 'flat') {
    bx(tp, leather, 0.42, 0.13, 0.72, 0, 0.88, 0.24, 0, 0, 0, true);
    bx(tp, M.chrome, 0.3, 0.014, 0.62, 0, 0.95, 0.24);
    bx(tp, M.chrome, 0.04, 0.03, 0.26, 0.22, 0.92, 0.38);
    if (seat.leather) for (const s of SIDES) bx(tp, M.goldMetal, 0.012, 0.014, 0.6, s * 0.085, 0.958, 0.24);
  } else if (kind === 'cruiser') {
    bx(tp, leather, 0.44, 0.14, 0.4, 0, 0.78, 0.12, 0, 0, 0, true);
    bx(tp, leather, 0.42, 0.16, 0.3, 0, 0.86, 0.45, 0, 0, 0, true);
    bx(tp, M.chrome, 0.3, 0.014, 0.5, 0, 0.855, 0.3);
    for (const s of SIDES) beam(tp, M.chrome, 0.035, 0.05, s * 0.2, [0.86, 0.6], [1.3, 0.68]);
    bx(tp, M.mattePlastic, 0.36, 0.2, 0.08, 0, 1.2, 0.64, 0.18);
    bx(tp, M.chrome, 0.42, 0.04, 0.05, 0, 1.31, 0.68);
  } else {
    bx(tp, leather, 0.4, 0.12, 0.42, 0, 0.9, 0.12, 0, 0, 0, true);
    bx(tp, leather, 0.36, 0.13, 0.28, 0, 0.98, 0.42, 0, 0, 0, true);
    bx(tp, M.chrome, 0.26, 0.012, 0.56, 0, 0.955, 0.22);
    if (seat.stripe) bx(tp, accentMat, 0.22, 0.014, 0.36, 0, 0.965, 0.1);
    for (const s of SIDES) bx(tp, M.metalDark, 0.05, 0.045, 0.24, s * 0.22, 0.94, 0.42);
  }

  // Дальше всё считается от заднего колеса.
  tp = new THREE.Group();
  tp.position.z = f.rearZ - TAIL_AXLE_Z;
  parent.add(tp);
  const tailKind = spec.tail || 'flat';
  if (tailKind === 'long') {
    bx(tp, tankMat, 0.3, 0.09, 0.56, 0, 0.68, 0.72, -0.08, 0, 0, true);
    bx(tp, tankMat, 0.28, 0.08, 0.4, 0, 0.62, 0.94, -0.28);
    bx(tp, M.chrome, 0.04, 0.022, 0.5, 0, 0.735, 0.74, -0.08);
    bx(tp, M.chrome, 0.03, 0.02, 0.3, 0, 0.665, 0.96, -0.28);
    bx(tp, tankMat, 0.32, 0.16, 0.42, 0, 0.82, 0.98, -0.34, 0, 0, true);
    bx(tp, tankMat, 0.26, 0.12, 0.3, 0, 0.92, 1.16, -0.3);
    cl(tp, M.chrome, 0.075, 0.075, 0.07, 0, 0.9, 1.2, 'z', 12);
    cl(tp, tailLightBrakeMat, 0.06, 0.06, 0.04, 0, 0.9, 1.24, 'z', 12);
    bx(tp, M.chrome, 0.34, 0.02, 0.06, 0, 0.75, 1.12, -0.22);
  } else {
    bx(tp, tankMat, 0.3, 0.09, 0.46, 0, 0.72, 0.7, -0.06, 0, 0, true);
    bx(tp, M.chrome, 0.035, 0.02, 0.4, 0, 0.775, 0.7, -0.06);
    if (tailKind === 'flat') {
      bx(tp, tankMat, 0.32, 0.12, 0.34, 0, 0.84, 0.7, 0.1);
      bx(tp, tailLightBrakeMat, 0.24, 0.09, 0.06, 0, 0.86, 0.9);
      bx(tp, M.chrome, 0.27, 0.02, 0.07, 0, 0.92, 0.9);
    } else if (tailKind === 'sharp') {
      bx(tp, tankMat, 0.34, 0.16, 0.46, 0, 0.94, 0.62, 0.2, 0, 0, true);
      bx(tp, tankMat, 0.24, 0.1, 0.3, 0, 1.04, 0.87, 0.26);
      for (const s of SIDES) {
        bx(tp, accentMat, 0.04, 0.13, 0.24, s * 0.18, 0.97, 0.66, 0.2);
        bx(tp, tailLightBrakeMat, 0.07, 0.1, 0.03, s * 0.15, 0.93, 0.99);
      }
      bx(tp, tailLightBrakeMat, 0.26, 0.055, 0.03, 0, 0.99, 1.0);
      bx(tp, M.mattePlastic, 0.24, 0.07, 0.06, 0, 0.84, 1.02, -0.3);
    } else if (tailKind === 'x') {
      bx(tp, tankMat, 0.36, 0.17, 0.48, 0, 0.96, 0.62, 0.18, 0, 0, true);
      bx(tp, tankMat, 0.26, 0.1, 0.28, 0, 1.05, 0.88, 0.24);
      bx(tp, tailLightBrakeMat, 0.05, 0.22, 0.03, 0, 0.97, 1.0, 0, 0, 0.6).renderOrder = 1;
      bx(tp, tailLightBrakeMat, 0.05, 0.22, 0.03, 0, 0.97, 1.005, 0, 0, -0.6).renderOrder = 1;
      bx(tp, M.mattePlastic, 0.28, 0.08, 0.06, 0, 0.84, 1.02, -0.32);
      if (spec.spoiler) bx(tp, tankMat, 0.4, 0.04, 0.24, 0, 1.14, 0.92, 0.4);
    }
  }
  bx(tp, plateFor(spec.id), 0.2, 0.1, 0.018, 0, 0.75, 1.04, -0.18);
  bx(tp, M.chrome, 0.22, 0.02, 0.03, 0, 0.805, 1.04, -0.18);
  for (const s of SIDES) {
    bx(tp, M.drlMat, 0.035, 0.016, 0.02, s * 0.08, 0.81, 1.03);
    bx(tp, M.chrome, 0.015, 0.015, 0.16, s * 0.287, 0.94, 0.92);
    bx(tp, M.chrome, 0.02, 0.02, 0.03, s * 0.305, 0.91, 0.95);
    bx(tp, M.amberMat, 0.055, 0.05, 0.06, s * 0.305, 0.94, 0.98);
    bx(tp, M.filterRed, 0.05, 0.03, 0.02, s * 0.24, 0.62, 1.02);
  }
  bx(tp, M.rubber, 0.24, 0.16, 0.05, 0, 0.52, 0.94);
  bx(tp, M.chrome, 0.25, 0.02, 0.055, 0, 0.6, 0.94);
}

/** Руль собран вокруг этого z и ставится на верх вилки. */
export const BARS_Z = -1.02;

export function buildBars(parent: THREE.Object3D, spec: BikeSpec, f: BikeFrame): void {
  const M = G.M;
  const tp = new THREE.Group();
  tp.position.z = barsZ(f) - BARS_Z;
  parent.add(tp);
  const kind = spec.bars;
  const mirror = (
    s: -1 | 1,
    x: number,
    y: number,
    z: number,
    r: number,
    d: number,
    gr: number,
    gd: number,
    seg = 10
  ) => {
    cl(tp, M.chrome, r, r, d, s * x, y, z, 'z', seg);
    cl(tp, M.glass, gr, gr, gd, s * x, y, z - 0.02, 'z', seg);
  };
  if (kind === 'high') {
    bx(tp, M.chrome, 0.72, 0.045, 0.055, 0, 1.1, -1.02);
    for (const s of SIDES) {
      bx(tp, M.chrome, 0.05, 0.08, 0.12, s * 0.15, 1.03, -1.02, 0.2);
      bx(tp, M.rubber, 0.13, 0.055, 0.06, s * 0.37, 1.1, -1.02);
      bx(tp, M.chrome, 0.14, 0.015, 0.025, s * 0.32, 1.11, -1.08);
      bx(tp, M.chrome, 0.02, 0.02, 0.03, s * 0.3, 1.1, -1.02);
      bx(tp, M.chrome, 0.02, 0.16, 0.025, s * 0.34, 1.2, -1.0, 0, 0, -s * 0.2);
      mirror(s, 0.38, 1.3, -0.98, 0.065, 0.03, 0.055, 0.02);
    }
  } else if (kind === 'cruiser') {
    bx(tp, M.chrome, 0.5, 0.045, 0.055, 0, 1.04, -1.0);
    for (const s of SIDES) {
      bx(tp, M.chrome, 0.22, 0.04, 0.05, s * 0.36, 1.09, -0.97, 0, s * 0.25, s * 0.34);
      bx(tp, M.chrome, 0.04, 0.22, 0.05, s * 0.48, 1.18, -0.92, -0.2);
      bx(tp, M.rubber, 0.09, 0.05, 0.11, s * 0.5, 1.25, -0.9, 0, 0, s * 0.2);
      bx(tp, M.chrome, 0.02, 0.02, 0.04, s * 0.45, 1.16, -0.95);
      bx(tp, M.chrome, 0.015, 0.2, 0.02, s * 0.48, 1.33, -0.95, 0, 0, -s * 0.3);
      mirror(s, 0.52, 1.43, -0.94, 0.075, 0.035, 0.062, 0.02, 12);
    }
  } else {
    bx(tp, M.chrome, 0.62, 0.04, 0.05, 0, 1.05, -1.03);
    for (const s of SIDES) {
      bx(tp, M.metalDark, 0.04, 0.08, 0.1, s * 0.18, 1.0, -1.04);
      bx(tp, M.rubber, 0.12, 0.05, 0.055, s * 0.34, 1.05, -1.03);
      bx(tp, M.chrome, 0.12, 0.014, 0.022, s * 0.3, 1.06, -1.08);
      bx(tp, M.chrome, 0.018, 0.14, 0.02, s * 0.31, 1.14, -1.02, 0, 0, -s * 0.24);
      mirror(s, 0.36, 1.22, -1.0, 0.055, 0.028, 0.047, 0.018);
    }
  }
  if (spec.roundDash) {
    bx(tp, M.mattePlastic, 0.18, 0.11, 0.1, 0, 1.12, -1.12);
    cl(tp, M.chrome, 0.07, 0.07, 0.03, 0, 1.14, -1.06, 'z', 12);
    cl(tp, M.mattePlastic, 0.062, 0.062, 0.034, 0, 1.14, -1.06, 'z', 12);
    cl(tp, M.goldMetal, 0.008, 0.008, 0.05, 0.02, 1.155, -1.06, 'z', 6);
    if (spec.twinGauges) {
      cl(tp, M.chrome, 0.05, 0.05, 0.025, 0.14, 1.12, -1.08, 'z', 10);
      cl(tp, M.mattePlastic, 0.044, 0.044, 0.028, 0.14, 1.12, -1.08, 'z', 10);
    }
  }
}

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
import { SIDES, type Yz, beam, profile, tube } from '../shapes.js';
import { buildHeadlight } from './body.js';
import { arcFender, bx, cl, torus } from './kit.js';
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

export type TankKind = 'plain' | 'clinch' | 'muscular' | 'sport' | 'teardrop';

export interface BikeSpec {
  id?: string;
  family: import('../../game-state.js').BikeVariant;
  style: keyof typeof WHEEL_STYLES;
  tank: { kind: TankKind; w: number; h: number };
  headlight: 'round' | 'square' | 'cruiser' | 'wolf' | 'projector' | 'led' | 'twin';
  seat: { kind: 'flat' | 'step' | 'cruiser'; leather?: boolean; stripe?: boolean };
  tail: 'flat' | 'long' | 'sharp' | 'x';
  bars: BarsKind;
  /**
   * Выхлоп: `long` — труба вдоль колеса, `belly` — под мотором с коротким концом,
   * `stub` — короткая бочка, `twin` — задранная бочка с двумя концами.
   */
  exhaust: 'long' | 'belly' | 'stub' | 'twin';
  dualExhaust?: boolean;
  darkExhaust?: boolean;
  /** Один амортизатор под седлом вместо двух по бокам. */
  mono?: boolean;
  goldShocks?: boolean;
  /** Толстые верхние трубы вилки: золотые или чёрные. */
  usdFork?: 'gold' | 'dark';
  darkFork?: boolean;
  forkGaiters?: boolean;
  fenderKind?: 'plain' | 'accent' | 'cruiser';
  caliperGold?: boolean;
  liquid?: boolean;
  fins?: number;
  radiator?: boolean;
  oilCooler?: boolean;
  sideVents?: boolean;
  chainGuard?: boolean;
  /** Поддон под мотором, дуги перед ним, багажник за седлом. */
  bellyPan?: boolean;
  crashBars?: boolean;
  carrier?: boolean;
  windscreen?: boolean;
  spoiler?: boolean;
  roundDash?: boolean;
  twinGauges?: boolean;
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
      cl(group, M.chrome, radius * 0.52, radius * 0.52, 0.022, s * (face + 0.018), 0, 0, 'x', 16);
      cl(group, M.metalDark, radius * 0.34, radius * 0.34, 0.03, s * (face + 0.016), 0, 0, 'x', 12);
      if (opts.perf)
        radial(6, radius * 0.43, (_, y, z) => bx(group, M.metalDark, 0.02, 0.03, 0.03, s * (face + 0.022), y, z));
      radial(
        5,
        radius * 0.26,
        (_, y, z) => cl(group, M.chrome, 0.018, 0.018, 0.034, s * (face + 0.03), y, z, 'x', 6),
        0.3
      );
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

/** Амортизатор с пружиной сбоку от колеса. */
function buildSideShock(v: THREE.Object3D, shockMat: THREE.Material, s: number, f: BikeFrame): void {
  const M = G.M;
  const low = [AXLE_Y + 0.08, f.rearZ - 0.08] as const;
  const high = [0.82, f.rearZ - 0.2] as const;
  tube(v, shockMat, 0.028, s * 0.26, low, high);
  for (let i = 1; i <= 4; i++) {
    const k = i / 5.5;
    const coil = torus(v, shockMat, 0.045, 0.011, s * 0.26, low[0] + (high[0] - low[0]) * k, low[1] - 0.12 * k, 'y');
    coil.rotation.x -= 0.28;
  }
  bx(v, M.metalDark, 0.14, 0.03, 0.06, s * 0.2, high[0], high[1]);
}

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
    if (!spec.mono) buildSideShock(v, shockMat, s, f);
    // Подножки: гонщика — там, куда ставит ноги посадка, пассажира — на маятнике.
    beam(v, M.metalDark, 0.05, 0.045, s * 0.24, [0.46, -0.2], [f.peg.y, f.peg.z]);
    bx(v, M.metalDark, 0.2, 0.045, 0.07, s * 0.3, f.peg.y, f.peg.z);
    bx(v, M.rubber, 0.13, 0.035, 0.075, s * f.peg.x, f.peg.y, f.peg.z);
    bx(v, M.metalDark, 0.16, 0.04, 0.06, s * 0.31, 0.46, 0.34);
    bx(v, M.rubber, 0.1, 0.03, 0.065, s * 0.36, 0.46, 0.34);
  }
  bx(v, M.metalDark, 0.36, 0.05, 0.07, 0, 0.44, 0.1);
  if (spec.mono) {
    tube(v, shockMat, 0.05, 0, [0.5, 0.11], [0.82, 0.03]);
    // Хребтовая рама: широкие балки от колонки к маятнику.
    for (const s of SIDES) beam(v, M.metalDark, 0.05, 0.13, s * 0.19, [0.86, f.frontZ + 0.42], [0.52, 0.04]);
  }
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
  // Картер сужается книзу, под ним поддон.
  bx(v, M.metalDark, 0.44, 0.2, 0.52, 0, 0.47, -0.42, 0, 0, 0, true);
  bx(v, M.metalDark, 0.36, 0.08, 0.44, 0, 0.34, -0.4, 0, 0, 0, true);
  bx(v, M.metalDark, 0.24, 0.05, 0.3, 0, 0.28, -0.38);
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

  for (const s of spec.dualExhaust ? SIDES : ([1] as const)) buildExhaust(parent, spec, f, s);
  if (spec.bellyPan) {
    const pan: Yz[] = [
      [0.48, -0.5],
      [0.3, -0.47],
      [0.23, -0.3],
      [0.23, 0],
      [0.36, 0.08],
      [0.4, -0.16],
    ];
    profile(parent, tankMat, pan, -0.235, 0.235);
    for (const s of SIDES) beam(parent, accentMat, 0.012, 0.03, s * 0.237, [0.4, -0.44], [0.3, -0.02]);
  }
  if (spec.crashBars) {
    // Дуга вокруг мотора спереди.
    for (const s of SIDES) {
      beam(parent, M.chrome, 0.03, 0.03, s * 0.31, [0.78, -0.52], [0.42, -0.5]);
      for (const [y, z] of [
        [0.78, -0.52],
        [0.42, -0.5],
      ])
        bx(parent, M.chrome, 0.2, 0.03, 0.03, s * 0.215, y, z);
    }
  }

  // Боковые крышки под седлом: заподлицо с рамой.
  for (const s of SIDES) {
    bx(v, tankMat, 0.1, 0.24, 0.32, s * 0.17, 0.71, -0.03, 0, 0, 0, true);
    bx(v, M.chrome, 0.012, 0.018, 0.26, s * 0.222, 0.79, -0.03);
    bx(v, accentMat, 0.012, 0.05, 0.12, s * 0.222, 0.71, -0.1);
    if (spec.sideVents) for (const z of [0, 0.06]) bx(v, M.mattePlastic, 0.012, 0.1, 0.02, s * 0.222, 0.69, z);
  }
}

/** Колено от цилиндра под двигатель и глушитель стороны `s`. */
function buildExhaust(v: THREE.Object3D, spec: BikeSpec, f: BikeFrame, s: number): void {
  const M = G.M;
  const mat = spec.darkExhaust ? M.metalDark : M.chrome;
  const knee = [0.36, ENGINE_FRONT_Z + 0.02] as const;
  tube(v, mat, 0.034, s * 0.2, [0.66, ENGINE_FRONT_Z + 0.06], knee);
  if (spec.exhaust === 'belly') {
    // Глушитель спрятан под мотором, наружу смотрит только конец перед колесом.
    tube(v, mat, 0.034, s * 0.2, knee, [0.25, -0.2]);
    bx(v, M.metalDark, 0.34, 0.11, 0.34, 0, 0.23, -0.06, 0, 0, 0, true);
    tube(v, mat, 0.045, s * 0.22, [0.24, 0.04], [0.3, 0.27], 10);
    tube(v, M.metalDark, 0.034, s * 0.22, [0.3, 0.27], [0.305, 0.29], 8);
    return;
  }
  tube(v, mat, 0.034, s * 0.24, knee, [0.33, -0.04]);
  const x = s * 0.315;
  if (spec.exhaust === 'long') {
    const to = [0.42, f.rearZ + 0.24] as const;
    tube(v, mat, 0.062, x, [0.34, -0.06], to, 10);
    beam(v, M.metalDark, 0.02, 0.055, s * 0.38, [0.37, 0.12], [0.41, f.rearZ + 0.1]);
    tube(v, M.metalDark, 0.045, x, to, [0.427, f.rearZ + 0.31], 8);
  } else if (spec.exhaust === 'stub') {
    tube(v, M.metalDark, 0.085, x, [0.34, -0.04], [0.42, 0.34], 10);
    beam(v, mat, 0.02, 0.07, s * 0.4, [0.36, 0.02], [0.41, 0.28]);
    tube(v, mat, 0.045, x, [0.42, 0.34], [0.435, 0.4], 8);
  } else {
    tube(v, M.metalDark, 0.08, x, [0.35, -0.04], [0.52, 0.48], 10);
    beam(v, mat, 0.02, 0.08, s * 0.395, [0.39, 0.06], [0.5, 0.4]);
    // Два конца один над другим.
    for (const dy of [-0.035, 0.035]) tube(v, mat, 0.034, x, [0.52 + dy, 0.47], [0.55 + dy, 0.57], 8);
  }
}

/** Передок в системе байка: поворачивается с рулём, но не ходит с подвеской. */
export function buildFork(v: THREE.Object3D, spec: BikeSpec, f: BikeFrame): void {
  const M = G.M;
  const forkMat = spec.darkFork ? M.metalDark : M.chrome;
  const at = (y: number) => [y, forkZ(f, y)] as const;
  for (const s of SIDES) {
    tube(v, forkMat, 0.03, s * 0.17, at(AXLE_Y), at(HEAD_Y));
    // Перевёрнутая вилка толще сверху, обычная — снизу.
    if (spec.usdFork)
      tube(v, spec.usdFork === 'gold' ? M.goldMetal : M.metalDark, 0.044, s * 0.17, at(0.6), at(HEAD_Y));
    else tube(v, M.metalDark, 0.042, s * 0.17, at(AXLE_Y - 0.03), at(0.62));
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

/** Конец хвоста: задняя грань фонаря. От неё висят номер и поворотники. */
interface TailEnd {
  y: number;
  z: number;
}

function tailEnd(spec: BikeSpec, f: BikeFrame): TailEnd {
  if (spec.tail === 'long') return { y: 0.66, z: f.rearZ + 0.42 };
  if (spec.tail === 'flat') return { y: 0.84, z: f.rearZ + 0.25 };
  return { y: 0.98, z: f.rearZ + 0.34 };
}

/** Задний поворотник справа; слева — зеркально. */
export function rearBlinker(spec: BikeSpec, f: BikeFrame): { x: number; y: number; z: number } {
  const end = tailEnd(spec, f);
  return { x: 0.24, y: end.y - 0.09, z: end.z - 0.04 };
}

function buildSeat(tp: THREE.Object3D, spec: BikeSpec): void {
  const M = G.M;
  const { seat } = spec;
  const leather = seat.leather ? M.leather : M.mattePlastic;
  if (seat.kind === 'flat') {
    bx(tp, leather, 0.4, 0.12, 0.76, 0, 0.89, 0.3, 0, 0, 0, true);
    bx(tp, leather, 0.34, 0.03, 0.72, 0, 0.96, 0.3);
    if (seat.leather) for (const s of SIDES) bx(tp, M.goldMetal, 0.012, 0.014, 0.7, s * 0.12, 0.975, 0.3);
  } else if (seat.kind === 'cruiser') {
    bx(tp, leather, 0.44, 0.14, 0.42, 0, 0.82, 0.13, 0, 0, 0, true);
    bx(tp, leather, 0.36, 0.14, 0.32, 0, 0.87, 0.48, 0, 0, 0, true);
    // Спинка пассажира на двух стойках.
    for (const s of SIDES) beam(tp, M.chrome, 0.03, 0.04, s * 0.17, [0.82, 0.62], [1.24, 0.7]);
    beam(tp, M.mattePlastic, 0.34, 0.07, 0, [1.04, 0.64], [1.24, 0.68]);
  } else {
    bx(tp, leather, 0.38, 0.12, 0.42, 0, 0.9, 0.13, 0, 0, 0, true);
    beam(tp, leather, 0.28, 0.1, 0, [0.975, 0.34], [1.035, 0.64]);
    if (seat.stripe) bx(tp, accentMat, 0.2, 0.014, 0.34, 0, 0.963, 0.12);
  }
}

/** Хвост: крыло по дуге колеса, облицовка от седла до фонаря, номер и поворотники на кронштейне. */
export function buildSeatTail(tp: THREE.Object3D, spec: BikeSpec, f: BikeFrame): void {
  const M = G.M;
  const kind = spec.tail;
  const end = tailEnd(spec, f);
  buildSeat(tp, spec);

  const wing = new THREE.Group();
  wing.position.set(0, AXLE_Y, f.rearZ);
  tp.add(wing);
  if (kind === 'long') {
    arcFender(wing, tankMat, 0.3, 0.42, -0.6, 1.4, 10);
    arcFender(wing, M.chrome, 0.05, 0.438, 0.1, 1.3, 6, 0.015);
    bx(tp, M.chrome, 0.16, 0.14, 0.12, 0, end.y, end.z - 0.06);
    cl(tp, M.chrome, 0.08, 0.08, 0.06, 0, end.y, end.z, 'z', 12);
    cl(tp, tailLightBrakeMat, 0.065, 0.065, 0.04, 0, end.y, end.z + 0.02, 'z', 12);
  } else if (kind === 'flat') {
    arcFender(wing, tankMat, 0.26, 0.42, -0.6, 0.78, 7);
    beam(tp, tankMat, 0.3, 0.1, 0, [0.79, 0.24], [end.y - 0.02, end.z - 0.04]);
    bx(tp, tailLightBrakeMat, 0.22, 0.09, 0.05, 0, end.y, end.z - 0.02);
    bx(tp, M.chrome, 0.25, 0.02, 0.07, 0, end.y + 0.055, end.z - 0.025);
    // Поручень пассажира.
    for (const s of SIDES) beam(tp, M.chrome, 0.025, 0.025, s * 0.215, [0.9, 0.36], [0.94, end.z + 0.02]);
    bx(tp, M.chrome, 0.455, 0.025, 0.025, 0, 0.94, end.z + 0.02);
  } else {
    arcFender(wing, M.mattePlastic, 0.24, 0.41, -0.6, 0.75, 6);
    // Облицовка поднимается от рамы к фонарю, сиденье пассажира лежит на ней.
    beam(tp, tankMat, 0.32, 0.13, 0, [0.85, 0.22], [end.y - 0.03, end.z - 0.1]);
    beam(tp, tankMat, 0.24, 0.1, 0, [end.y - 0.035, end.z - 0.12], [end.y, end.z - 0.02]);
    beam(tp, accentMat, 0.335, 0.045, 0, [0.885, 0.32], [end.y - 0.04, end.z - 0.18]);
    if (kind === 'x') {
      for (const s of SIDES) bx(tp, tailLightBrakeMat, 0.05, 0.11, 0.03, s * 0.075, end.y, end.z - 0.015);
      bx(tp, tailLightBrakeMat, 0.12, 0.025, 0.03, 0, end.y, end.z - 0.015);
    } else {
      bx(tp, tailLightBrakeMat, 0.24, 0.04, 0.03, 0, end.y + 0.02, end.z - 0.015);
      for (const s of SIDES) bx(tp, tailLightBrakeMat, 0.05, 0.08, 0.03, s * 0.095, end.y - 0.02, end.z - 0.015);
    }
    if (spec.spoiler) {
      for (const s of SIDES)
        beam(tp, M.metalDark, 0.03, 0.05, s * 0.13, [end.y, end.z - 0.14], [end.y + 0.12, end.z - 0.06]);
      beam(tp, tankMat, 0.36, 0.03, 0, [end.y + 0.11, end.z - 0.16], [end.y + 0.15, end.z + 0.04]);
    }
  }

  if (spec.carrier) {
    // Багажник Boxer: рамка с тремя рейками за седлом.
    for (const s of SIDES) beam(tp, M.metalDark, 0.025, 0.025, s * 0.14, [0.93, 0.6], [0.95, end.z + 0.22]);
    for (const z of [0.72, 0.82, end.z + 0.21]) bx(tp, M.metalDark, 0.3, 0.02, 0.03, 0, 0.955, z);
  }

  // Кронштейн от фонаря вниз, на нём номер и катафот.
  const plate = { y: end.y - 0.23, z: end.z + 0.06 };
  beam(tp, M.mattePlastic, 0.14, 0.03, 0, [end.y - 0.04, end.z - 0.06], [plate.y - 0.05, plate.z]);
  bx(tp, plateFor(spec.id), 0.2, 0.1, 0.018, 0, plate.y, plate.z + 0.02, -0.18);
  bx(tp, M.chrome, 0.22, 0.02, 0.03, 0, plate.y + 0.055, plate.z + 0.01, -0.18);
  bx(tp, M.filterRed, 0.08, 0.03, 0.02, 0, plate.y - 0.075, plate.z + 0.025);
  const lamp = rearBlinker(spec, f);
  bx(tp, M.metalDark, lamp.x * 2, 0.02, 0.02, 0, lamp.y, lamp.z);
  for (const s of SIDES) bx(tp, M.amberMat, 0.055, 0.05, 0.06, s * lamp.x, lamp.y, lamp.z);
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
    cl(tp, M.glass, gr, gr, gd, s * x, y, z + 0.02, 'z', seg);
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

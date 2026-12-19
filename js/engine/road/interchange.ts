/**
 * Развязка зоны: шоссе A, однополосный съезд R и перпендикулярное шоссе B.
 *
 *    B ←════════╪═══════════→ B   (попутные B справа по его ходу)
 *               ║мост A      ↗ разгонная полоса
 *               ║         ╱  R: одна полоса, поворот направо на 90°
 *               ║     ╱
 *               ║ ╱ ← клин: здесь байк уже на R или ещё на A
 *               A
 *
 * Съезд уходит направо до пересечения и подходит к B со стороны его попутных.
 * Поэтому мост нужен только самой A: она проходит над B горбом.
 * Здесь только геометрия. Полосы, биомы и трафик надеваются в road.ts.
 */

import { BRANCH_SPECS } from './branch.ts';
import type { BranchSpec } from './branch.ts';
import { Path, bend, sidestep, smoothstep, straight } from './path.ts';
import type { PathStart } from './path.ts';

export interface InterchangeShape {
  /** Клин полосы торможения: полоса растёт из нуля у кромки A. */
  taper: number;
  /** Полоса торможения вдоль кромки A, на всю ширину. */
  decel: number;
  /** Отвод: R плавно уходит вправо от кромки A. */
  peel: number;
  /** Насколько ось R отходит вбок за отвод. */
  peelShift: number;
  /** Зазор между кромками A и R, с которого начинается трава клина. До него — асфальт с разметкой. */
  goreGap: number;
  /** Прямой участок после отвода. */
  run: number;
  /** Поворот на 90°. Средний радиус ≈ turn · 2 / π. */
  turn: number;
  /** Прямая после поворота, до разгонной полосы. */
  out: number;
  /** Разгонная полоса вдоль кромки B. */
  accel: number;
  /** Перестроение с разгонной в крайнюю правую полосу B. */
  merge: number;
  /** Высота горба A над B, метры. */
  rise: number;
  /** Сколько B видно слева от моста. */
  bLead: number;
  /** Сколько B идёт после слияния. */
  bAfter: number;
  /** Сколько A идёт после моста. */
  aAfter: number;
}

export const INTERCHANGE: InterchangeShape = {
  taper: 60,
  decel: 90,
  peel: 140,
  peelShift: 14,
  goreGap: 3.5,
  run: 30,
  turn: 320,
  out: 40,
  accel: 150,
  merge: 80,
  rise: 7.5,
  bLead: 500,
  bAfter: 1200,
  aAfter: 900,
};

export interface InterchangeInput {
  /** Поза A в начале отхода съезда. */
  origin: PathStart;
  /** Правая кромка асфальта A от её оси (для левого съезда берётся симметрично −aRightEdge). */
  aRightEdge: number;
  /** Правая кромка асфальта B от её оси. */
  bRightEdge: number;
  /** Смещение крайней правой попутной полосы B. */
  bRightLane: number;
  /** Ширина полосы/ветки съезда. */
  rampWidth: number;
  /** Декларативный тип ветвления (по умолчанию — правый 90° с эстакадой). */
  branch?: BranchSpec;
  shape?: Partial<InterchangeShape>;
}

export interface Interchange {
  branch: BranchSpec;
  shape: InterchangeShape;
  a: Path;
  ramp: Path;
  b: Path;
  /** s на R, где кончается полоса торможения и начинается отвод. */
  rampPeelS: number;
  /** s на R, где кончается асфальт клина: дальше между A и R трава, R отдельная дорога. */
  rampGoreS: number;
  /** s на A, где стоит клин. */
  aGoreS: number;
  /** s на A и на B в точке пересечения осей (или конец зоны развязки без моста). */
  aCrossS: number;
  bCrossS: number;
  /** Половина длины горба A (0 для развилок без эстакады). */
  humpHalf: number;
  /** На R: начало перестроения в полосу B и конец съезда. */
  rampMergeS: number;
  /** s на B, где R уже стал её правой полосой. */
  bMergeS: number;
  /** Смещение оси R от оси A в начале. */
  rampStartLat: number;
}

/** t, при котором smoothstep(t) = v. */
function inverseSmoothstep(v: number): number {
  const target = Math.min(1, Math.max(0, v));
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) * 0.5;
    if (smoothstep(mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

/** Горб: косинус без излома на концах. */
export function hump(d: number, half: number, rise: number): number {
  if (!(half > 0) || Math.abs(d) >= half) return 0;
  return rise * 0.5 * (1 + Math.cos((Math.PI * d) / half));
}

export function layInterchange(input: InterchangeInput): Interchange {
  const branch = input.branch ?? BRANCH_SPECS['right-90'];
  const shape: InterchangeShape = { ...INTERCHANGE, ...(branch.shape ?? {}), ...(input.shape ?? {}) };
  const { origin } = input;
  const side = branch.side;
  const rampHalf = input.rampWidth * 0.5;
  const rampStartLat = side * (input.aRightEdge + rampHalf);
  const fx = Math.sin(origin.heading);
  const fz = -Math.cos(origin.heading);
  const rx = -fz;
  const rz = fx;

  // R: клин и полоса торможения вдоль кромки A (правой или левой), отвод, прямая, поворот,
  // прямая, разгонная полоса и плавное слияние в правый попутный ход B.
  const accelLat = input.bRightEdge + rampHalf;
  const mergeShift = -(accelLat - input.bRightLane);
  const rampStart: PathStart = {
    x: origin.x + rx * rampStartLat,
    z: origin.z + rz * rampStartLat,
    heading: origin.heading,
  };
  const pieces = [
    straight(shape.taper + shape.decel),
    sidestep(side * shape.peelShift, shape.peel),
    straight(shape.run),
    bend(side * branch.angleRad, shape.turn),
    straight(shape.out),
    straight(shape.accel),
    sidestep(mergeShift, shape.merge),
  ];
  const ramp = Path.build(rampStart, pieces);
  const rampPeelS = shape.taper + shape.decel;
  const rampGoreS = rampPeelS + shape.peel * inverseSmoothstep(shape.goreGap / shape.peelShift);
  const accelS = rampPeelS + shape.peel + shape.run + shape.turn + shape.out;
  const rampMergeS = accelS + shape.accel;

  const atAccel = ramp.pose(accelS);
  const bAxisX = atAccel.x - atAccel.rx * accelLat;
  const bAxisZ = atAccel.z - atAccel.rz * accelLat;
  const bfx = atAccel.fx;
  const bfz = atAccel.fz;
  const aGoreS = rampGoreS;

  if (branch.hasOverpass) {
    // Классическая развязка с эстакадой: B пересекает A под мостом.
    const det = bfx * fz - fx * bfz;
    if (Math.abs(det) < 1e-6) throw new Error('Развязка: B параллельна A');
    const ox = bAxisX - origin.x;
    const oz = bAxisZ - origin.z;
    const aCrossS = (bfx * oz - ox * bfz) / det;
    const t = (fx * oz - fz * ox) / det;
    const crossX = origin.x + fx * aCrossS;
    const crossZ = origin.z + fz * aCrossS;
    const bStart: PathStart = {
      x: crossX - bfx * shape.bLead,
      z: crossZ - bfz * shape.bLead,
      heading: atAccel.heading,
    };
    const bCrossS = shape.bLead;
    const bAccelS = bCrossS - t;
    const bMergeS = bAccelS + shape.accel + shape.merge;
    const b = Path.build(bStart, [straight(bMergeS + shape.bAfter)]);

    const humpHalf = Math.max(120, aCrossS - aGoreS);
    const aLength = aCrossS + humpHalf + shape.aAfter;
    const a = Path.build(origin, [straight(aLength)], (s) => hump(s - aCrossS, humpHalf, shape.rise));

    return {
      branch,
      shape,
      a,
      ramp,
      b,
      rampPeelS,
      rampGoreS,
      aGoreS,
      aCrossS,
      bCrossS,
      humpHalf,
      rampMergeS,
      bMergeS,
      rampStartLat,
    };
  }

  // Бесшовная развилка без эстакады (Y-развилка, скоростные съезды 45° вправо/влево):
  // B начинается сразу за коротким подходом перед разгонной полосой и не пересекает A.
  const bAccelS = shape.bLead;
  const bStart: PathStart = {
    x: bAxisX - bfx * bAccelS,
    z: bAxisZ - bfz * bAccelS,
    heading: atAccel.heading,
  };
  const bMergeS = bAccelS + shape.accel + shape.merge;
  const b = Path.build(bStart, [straight(bMergeS + shape.bAfter)]);
  const aCrossS = aGoreS + 140;
  const humpHalf = 40;
  const aLength = aCrossS + humpHalf + shape.aAfter;
  const a = Path.build(origin, [straight(aLength)]);

  return {
    branch,
    shape,
    a,
    ramp,
    b,
    rampPeelS,
    rampGoreS,
    aGoreS,
    aCrossS,
    bCrossS: 0,
    humpHalf,
    rampMergeS,
    bMergeS,
    rampStartLat,
  };
}

/** Ширина полосы R в доле от полной: на клине торможения растёт из нуля у кромки A. */
export function rampLaneOpen(ix: Interchange, rampS: number): number {
  return Math.min(1, Math.max(0, rampS / ix.shape.taper));
}

/**
 * Зазор между правой кромкой A и левой кромкой R, метры.
 * Пока он меньше goreGap, клин залит асфальтом и расчерчен; дальше трава.
 */
export function divergeGap(ix: Interchange, rampS: number): number {
  return ix.shape.peelShift * smoothstep((rampS - ix.rampPeelS) / ix.shape.peel);
}

/** Доля пройденного съезда для смеси биомов A → B: 0 у клина, 1 у слияния. */
export function rampBlend(ix: Interchange, rampS: number): number {
  const span = ix.rampMergeS - ix.rampGoreS;
  return smoothstep((rampS - ix.rampGoreS) / Math.max(1, span));
}

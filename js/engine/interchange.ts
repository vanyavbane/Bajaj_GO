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
  /** Правая кромка асфальта A от её оси. */
  aRightEdge: number;
  /** Правая кромка асфальта B от её оси. */
  bRightEdge: number;
  /** Смещение крайней правой попутной полосы B. */
  bRightLane: number;
  /** Ширина полосы съезда. */
  rampWidth: number;
  shape?: Partial<InterchangeShape>;
}

export interface Interchange {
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
  /** s на A и на B в точке пересечения осей. */
  aCrossS: number;
  bCrossS: number;
  /** Половина длины горба A. */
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
  const shape: InterchangeShape = { ...INTERCHANGE, ...(input.shape ?? {}) };
  const { origin } = input;
  const rampHalf = input.rampWidth * 0.5;
  const rampStartLat = input.aRightEdge + rampHalf;
  const fx = Math.sin(origin.heading);
  const fz = -Math.cos(origin.heading);
  const rx = -fz;
  const rz = fx;

  // R: клин и полоса торможения вдоль A, отвод, прямая, поворот, прямая, разгонная, перестроение в полосу B.
  // Отход и въезд устроены зеркально: полоса вдоль кромки, потом плавный уход.
  const accelLat = input.bRightEdge + rampHalf;
  const mergeShift = -(accelLat - input.bRightLane);
  const rampStart: PathStart = {
    x: origin.x + rx * rampStartLat,
    z: origin.z + rz * rampStartLat,
    heading: origin.heading,
  };
  const pieces = [
    straight(shape.taper + shape.decel),
    sidestep(shape.peelShift, shape.peel),
    straight(shape.run),
    bend(Math.PI / 2, shape.turn),
    straight(shape.out),
    straight(shape.accel),
    sidestep(mergeShift, shape.merge),
  ];
  const ramp = Path.build(rampStart, pieces);
  const rampPeelS = shape.taper + shape.decel;
  const rampGoreS = rampPeelS + shape.peel * inverseSmoothstep(shape.goreGap / shape.peelShift);
  const accelS = rampPeelS + shape.peel + shape.run + shape.turn + shape.out;
  const rampMergeS = accelS + shape.accel;

  // B: ось параллельна R после поворота, разгонная полоса лежит у её правой кромки.
  const atAccel = ramp.pose(accelS);
  const bAxisX = atAccel.x - atAccel.rx * accelLat;
  const bAxisZ = atAccel.z - atAccel.rz * accelLat;
  // Пересечение A (origin + f·u) и оси B (через bAxis по курсу R).
  const bfx = atAccel.fx;
  const bfz = atAccel.fz;
  // origin + f·u = bAxis + bf·t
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
  // Точка bAxis лежит на B в t метрах от пересечения.
  const bAccelS = bCrossS - t;
  const bMergeS = bAccelS + shape.accel + shape.merge;
  const b = Path.build(bStart, [straight(bMergeS + shape.bAfter)]);

  // A: горб над B. Начинается не раньше клина, чтобы R остался на земле.
  // R до отвода идёт параллельно A, поэтому s на A и на R в клине совпадают.
  const aGoreS = rampGoreS;
  const humpHalf = Math.max(120, aCrossS - aGoreS);
  const aLength = aCrossS + humpHalf + shape.aAfter;
  const a = Path.build(origin, [straight(aLength)], (s) => hump(s - aCrossS, humpHalf, shape.rise));

  return {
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

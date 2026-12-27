/**
 * Обстановка у кромки асфальта: бордюр, тротуар, отбойник. Размеры и веса для
 * куска дороги (roadSurface/chunk.ts). Каждая дорога одевается по своему биому,
 * поэтому продолжение прямо, увиденное со съезда, и шоссе B до въезда выглядят
 * так же, как когда по ним едешь.
 *
 * Бордюр и тротуар — по весу города, отбойник — по весу города или МКАД.
 * Вес берётся из смеси биомов самой дороги в точке (Road.biome).
 */

import { biomeIndexOf } from '../world/biomes.ts';
import { smoothstep } from './path.ts';
import type { BiomeMix } from './road.ts';

const CURB_WIDTH_M = 0.35;
export const CURB_Y_M = 0.12;
const SIDEWALK_WIDTH_M = 3.2;
export const SIDEWALK_Y_M = 0.11;

/** Отбойник: отступ от кромки, полутолщина балки, высоты низа и верха. */
const GUARD = {
  offset: 0.55,
  half: 0.09,
  low: 0.4,
  high: 0.64,
} as const;

/** Ниже этого веса обстановки нет. */
export const DRESS_MIN_WEIGHT = 0.02;

const CITY = biomeIndexOf('city');
const MKAD = biomeIndexOf('mkad');

/** Доля биома в смеси. */
export function mixWeight(mix: BiomeMix, biome: number): number {
  let w = 0;
  if (mix.from === biome) w += 1 - mix.t;
  if (mix.to === biome) w += mix.t;
  return w;
}

export function cityWeightOf(mix: BiomeMix): number {
  return mixWeight(mix, CITY);
}

/** Город или МКАД: где стоят отбойники. */
export function metroWeightOf(mix: BiomeMix): number {
  return Math.max(mixWeight(mix, CITY), mixWeight(mix, MKAD));
}

/** Поперечная полоса обстановки: от и до, метры от оси дороги. */
export interface DressSpan {
  from: number;
  to: number;
}

/**
 * Бордюр и тротуар снаружи кромки `edge` со стороны `side` (−1 лево, +1 право)
 * при весе города `cw`. С ростом веса они выезжают из-под кромки.
 */
export function curbSpan(edge: number, side: -1 | 1, cw: number): DressSpan {
  const a = edge;
  const b = edge + side * CURB_WIDTH_M * cw;
  return { from: Math.min(a, b), to: Math.max(a, b) };
}

export function sidewalkSpan(edge: number, side: -1 | 1, cw: number): DressSpan {
  const a = edge + side * CURB_WIDTH_M * cw;
  const b = a + side * SIDEWALK_WIDTH_M * cw;
  return { from: Math.min(a, b), to: Math.max(a, b) };
}

/** На столько метров тротуар сужается перед полосой съезда и расширяется за ней. */
const WALK_TAPER_M = 24;
/** На островке между шоссе и съездом тротуара нет, пока до чужого асфальта ближе этого, м. */
const WALK_ISLAND_M = 10;

/**
 * Вес тротуара у развязки: вдоль полосы торможения и разгонной его нет (`toAux` метров до неё),
 * на островке за клином — тоже. Обрыва поперёк нет.
 */
export function walkWeight(cw: number, toAux: number, free: number): number {
  const room = (free - WALK_ISLAND_M) / (CURB_WIDTH_M + SIDEWALK_WIDTH_M);
  return Math.max(0, Math.min(cw, room, cw * smoothstep(toAux / WALK_TAPER_M)));
}

/** Поворот съезда круче 1/BEND_FROM (радиус ~220 м) получает отбойник, с 1/BEND_FULL он в полный рост. */
const BEND_FROM = 0.0045;
const BEND_FULL = 0.0053;
/** Съезд выше земли на столько метров: отбойник начинается и стоит в полный рост. */
const HIGH_FROM_M = 0.8;
const HIGH_FULL_M = 2;
const GUARD_TAPER_M = 14;

/**
 * Вес отбойника на съезде: на эстакаде — с обеих сторон, на крутом повороте — только снаружи.
 * На ровном прямом съезде его нет. `curvature` — плюс вправо, `height` — метры над землёй.
 */
export function rampGuardWeight(side: -1 | 1, curvature: number, height: number): number {
  const bend = smoothstep((-side * curvature - BEND_FROM) / (BEND_FULL - BEND_FROM));
  return Math.max(bend, smoothstep((height - HIGH_FROM_M) / (HIGH_FULL_M - HIGH_FROM_M)));
}

/** Доля роста балки у места, где она кончается: `room` метров до него. Конец уходит в землю. */
export function guardEnd(room: number): number {
  return smoothstep(room / GUARD_TAPER_M);
}

/** Ось балки отбойника. */
export function guardLat(edge: number, side: -1 | 1): number {
  return edge + side * GUARD.offset;
}

/** Высоты низа и верха балки при весе `w`: отбойник вырастает из земли, висящих концов нет. */
export function guardHeights(w: number): { low: number; high: number; half: number } {
  return {
    low: GUARD.low * w,
    high: GUARD.high * w,
    half: GUARD.half * w,
  };
}

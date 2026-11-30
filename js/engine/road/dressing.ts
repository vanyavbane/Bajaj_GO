/**
 * Обстановка у кромки асфальта: бордюр, тротуар, отбойник. Один набор чисел
 * для всех, кто рисует дорогу: ленты маршрута (roadSurface/route.js, guards.js)
 * и дороги вне маршрута (roadSurface/network.js). Поэтому продолжение прямо,
 * увиденное со съезда, и шоссе B до въезда выглядят так же, как когда по ним едешь.
 *
 * Бордюр и тротуар — по весу города, отбойник — по весу города или МКАД.
 * Вес берётся из смеси биомов самой дороги в точке (Road.biome).
 */

import { biomeIndexOf } from '../world/biomes.ts';
import type { BiomeMix } from './road.ts';

export const CURB_WIDTH_M = 0.35;
export const CURB_Y_M = 0.12;
export const SIDEWALK_WIDTH_M = 3.2;
export const SIDEWALK_Y_M = 0.11;

/** Отбойник: отступ от кромки, полутолщина балки, высоты низа и верха. */
export const GUARD = {
  offset: 0.55,
  half: 0.09,
  mid: 0.52,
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

/** Ось балки отбойника. */
export function guardLat(edge: number, side: -1 | 1): number {
  return edge + side * GUARD.offset;
}

/** Высоты низа и верха балки при весе `w`: на смене биома отбойник вырастает из точки. */
export function guardHeights(w: number): { low: number; high: number; half: number } {
  return {
    low: GUARD.mid + (GUARD.low - GUARD.mid) * w,
    high: GUARD.mid + (GUARD.high - GUARD.mid) * w,
    half: GUARD.half * w,
  };
}

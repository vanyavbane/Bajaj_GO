/** Чистая логика подбора универсальной запчасти на полосе: вариант по биому, место, попадание. */

import { runStream } from '../random.ts';
import type { BiomeId } from './biomeTypes.ts';

/** Случайность подсистемы «sparePart»: свой поток от зерна заезда. */
const sparePartRandom = runStream('sparePart');

/** Облик запчасти по биому: ржавая, пыльная или чистая. */
export type SparePartVariant = 'rusty' | 'dusty' | 'clean';

export const SPARE_PART_VARIANTS: Readonly<Record<BiomeId, SparePartVariant>> = {
  city: 'clean',
  field: 'dusty',
  forest: 'dusty',
  mountain: 'rusty',
  mkad: 'clean',
  embankment: 'clean',
  cable_bridge: 'rusty',
  tunnel: 'rusty',
};

export const SPARE_PART_MIN_AHEAD_M = 220;
export const SPARE_PART_SPREAD_M = 120;

export function sparePartVariant(biome: BiomeId): SparePartVariant {
  return SPARE_PART_VARIANTS[biome];
}

/** Дистанция до следующей запчасти впереди байка, метры. */
export function sparePartMark(roll = sparePartRandom()): number {
  const r = Math.max(0, Math.min(1, Number.isFinite(roll) ? roll : 0.5));
  return SPARE_PART_MIN_AHEAD_M + r * SPARE_PART_SPREAD_M;
}

/** Индекс случайной попутной полосы. */
export function sparePartLaneIndex(lanes: number, roll = sparePartRandom()): number {
  if (!Number.isFinite(lanes) || lanes < 1) return 0;
  const r = Math.max(0, Math.min(1, Number.isFinite(roll) ? roll : 0.5));
  return Math.min(lanes - 1, Math.floor(r * lanes));
}

/** Попадание байка в запчасть: запас по ходу и полуширина байка поперёк. */
export function sparePartCollision(
  playerS: number,
  playerLat: number,
  partS: number,
  partLat: number,
  halfW: number
): boolean {
  if (![playerS, playerLat, partS, partLat, halfW].every(Number.isFinite)) return false;
  return Math.abs(playerS - partS) < 2.5 && Math.abs(playerLat - partLat) < halfW + 0.9;
}

/* =========================================================================
 * ДОРОГИ: БИОМЫ ВДОЛЬ МАРШРУТА
 * -------------------------------------------------------------------------
 * Смесь двух биомов в точке: у шоссе — смена на BIOME_FADE_M,
 * у съезда — от биома шоссе A к биому шоссе B по доле пройденного съезда.
 * ========================================================================= */
import { BIOME_INDEX, BIOMES } from '../engine/world/biomes.js';
import { world } from './world.js';

const { city: CITY, mkad: MKAD, embankment: EMBANKMENT, cableBridge: CABLE_BRIDGE, tunnel: TUNNEL } = BIOME_INDEX;
/** Больницу не ставим в полях, горах, на вантовом мосту и в тоннеле. */
const HOSPITAL_FORBIDDEN = new Set<number>([BIOME_INDEX.field, BIOME_INDEX.mountain, CABLE_BRIDGE, TUNNEL]);
/** В тоннеле и на вантовом мосту нет обочины для POI и карманов — запрещаем все остановки. */
const POI_FORBIDDEN = new Set<number>([TUNNEL, CABLE_BRIDGE]);

export function weights(s: number): number[] {
  const mix = world.route.biome(s);
  const w = new Array<number>(BIOMES.length).fill(0);
  w[mix.from] += 1 - mix.t;
  w[mix.to] += mix.t;
  return w;
}

export function weight(s: number, biome: number): number {
  const mix = world.route.biome(s);
  let w = 0;
  if (mix.from === biome) w += 1 - mix.t;
  if (mix.to === biome) w += mix.t;
  return w;
}

export function dominant(s: number): number {
  const mix = world.route.biome(s);
  return mix.t < 0.5 ? mix.from : mix.to;
}

/** Можно ли ставить POI/остановки в точке маршрута (включая зоны перехода к мосту и тоннелю). */
export function poiAllowed(s: number): boolean {
  const mix = world.route.biome(s);
  if (POI_FORBIDDEN.has(mix.from) && mix.t < 0.999) return false;
  if (POI_FORBIDDEN.has(mix.to) && mix.t > 0.001) return false;
  return true;
}

/** Можно ли поставить больницу в точке маршрута. Проверка при выборе места, не в кадре. */
export function hospitalAllowed(s: number): boolean {
  return poiAllowed(s) && !HOSPITAL_FORBIDDEN.has(dominant(s));
}

export const cityWeight = (s: number): number => weight(s, CITY);
export const mkadWeight = (s: number): number => weight(s, MKAD);
export const embankmentWeight = (s: number): number => weight(s, EMBANKMENT);

/** Ширина городского шоссе: от неё масштабируются портал и эстакада. */
export const NOMINAL_WIDTH = BIOMES[CITY].lanes * BIOMES[CITY].laneWidth;

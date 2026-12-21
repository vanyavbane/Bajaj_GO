/* =========================================================================
 * ДОРОГИ: БИОМЫ ВДОЛЬ МАРШРУТА
 * -------------------------------------------------------------------------
 * Смесь двух биомов в точке: у шоссе — смена на BIOME_FADE_M,
 * у съезда — от биома шоссе A к биому шоссе B по доле пройденного съезда.
 * ========================================================================= */
import { BIOMES, biomeIndexOf } from '../engine/world/biomes.js';
import { world } from './world.js';

const CITY = biomeIndexOf('city');
const MKAD = biomeIndexOf('mkad');
const EMBANKMENT = biomeIndexOf('embankment');
const TUNNEL = biomeIndexOf('tunnel');
/** Больницу не ставим в полях, горах, на вантовом мосту и в тоннеле. */
const HOSPITAL_FORBIDDEN = new Set([
  biomeIndexOf('field'),
  biomeIndexOf('mountain'),
  biomeIndexOf('cable_bridge'),
  TUNNEL,
]);
/** В тоннеле нет обочины/места для POI — по умолчанию запрещаем все остановки. */
const POI_FORBIDDEN = new Set([TUNNEL]);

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

/** Можно ли ставить POI/остановки в точке маршрута. */
export function poiAllowed(s: number): boolean {
  return !POI_FORBIDDEN.has(dominant(s));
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

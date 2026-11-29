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

export function weights(s) {
  const mix = world.route.biome(s);
  const w = new Array(BIOMES.length).fill(0);
  w[mix.from] += 1 - mix.t;
  w[mix.to] += mix.t;
  return w;
}

export function weight(s, biome) {
  const mix = world.route.biome(s);
  let w = 0;
  if (mix.from === biome) w += 1 - mix.t;
  if (mix.to === biome) w += mix.t;
  return w;
}

export function dominant(s) {
  const mix = world.route.biome(s);
  return mix.t < 0.5 ? mix.from : mix.to;
}

export const cityWeight = (s) => weight(s, CITY);
export const mkadWeight = (s) => weight(s, MKAD);
export const embankmentWeight = (s) => weight(s, EMBANKMENT);

/** Ширина городского шоссе: от неё масштабируются портал и эстакада. */
export const NOMINAL_WIDTH = BIOMES[CITY].lanes * BIOMES[CITY].laneWidth;

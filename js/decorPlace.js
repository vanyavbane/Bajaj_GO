/**
 * Сторона дороги для декора в сцене. Числа считает js/engine/decor.ts,
 * здесь только чтение маршрута: кромка, город, набережная, чужой асфальт.
 * Один и тот же метр одометра переспрашивается лесом, горами и обочиной,
 * поэтому ответ держится до смены маршрута.
 */
import { decorBand, decorClearOfCity, decorClosed, decorFree } from './engine/world/decor.js';
import { FREE_OPEN } from './roads/space.js';
import { G } from './state.js';

const rooms = new Map();
let roomVersion = -1;

function room(s, side) {
  if (roomVersion !== G.roads.version) {
    rooms.clear();
    roomVersion = G.roads.version;
  }
  const sign = side < 0 ? -1 : 1;
  const grid = Math.round(s / 2) * 2;
  const key = grid * 2 + (sign > 0 ? 1 : 0);
  const hit = rooms.get(key);
  if (hit) return hit;
  const scanned = G.roads.freeSide(grid, sign);
  const here = {
    side: sign,
    city: G.roads.cityWeight(grid),
    embankment: G.roads.embankmentWeight(grid),
    free: decorFree(scanned, FREE_OPEN),
    blocked: !!(G.roads.nearCrossing(grid, 40) || G.roads.onBridge(grid)),
  };
  if (rooms.size > 4000) rooms.clear();
  rooms.set(key, here);
  return here;
}

/** Кэшированная сторона: город, вода, чужой асфальт. Кромку читает вызывающий. */
export function decorContext(s, side) {
  return room(s, side);
}

/**
 * lat центра объекта. want — желаемые метры за кромкой, reach — насколько
 * он торчит к дороге и от неё. null, если габарит не влезает в полосу.
 */
export function decorLat(s, side, want, reach) {
  const here = room(s, side);
  const band = decorBand(here);
  if (!band) return null;
  const inset = Math.max(0, Number(reach) || 0);
  const depth = Math.max(want, band.min + inset);
  if (depth + inset > band.max) return null;
  const sign = side < 0 ? -1 : 1;
  return G.roads.edge(s, sign) + sign * depth;
}

/** Лес и горы: глубина за кромкой не попадает в ряд домов, воду или чужую дорогу. */
export function decorWild(s, side, depth) {
  const here = room(s, side);
  const band = decorBand(here);
  if (!band) return false;
  const min = decorClearOfCity(here.city, band.min);
  return depth >= min && depth <= band.max;
}

/** Фонарь стоит у самой кромки, но не над водой и не на мосту. */
export function decorLamp(s, side) {
  const here = room(s, side);
  return !decorClosed(here) && here.free > 2;
}

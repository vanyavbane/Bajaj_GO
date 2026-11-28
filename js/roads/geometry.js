/* =========================================================================
 * ДОРОГИ: ГЕОМЕТРИЯ МАРШРУТА
 * -------------------------------------------------------------------------
 * `s` — одометр, `lat` — смещение от оси той дороги, что лежит на маршруте
 * в этой точке. Здесь точка в мире, высота, уклон, сечение и перенос lat
 * между дорогами маршрута.
 * ========================================================================= */
import { G } from '../state.js';
import { world } from './world.js';

export function embed(s, lat) {
  const hit = world.route.at(s);
  const p = hit.road.pose(hit.s);
  return {
    x: p.x + p.rx * lat,
    y: p.y,
    z: p.z + p.rz * lat,
    fx: p.fx,
    fz: p.fz,
    rx: p.rx,
    rz: p.rz,
    heading: p.heading,
    curvature: p.curvature,
  };
}

/** Где на сети точка маршрута: дорога и s на ней. */
export function locate(s) {
  const hit = world.route.at(s);
  return { road: hit.road, s: hit.s };
}

/** Одометр точки дороги, если эта дорога лежит на маршруте в этом месте. Иначе null. */
export function odoOf(roadId, roadS) {
  for (const leg of world.route.all()) {
    if (leg.road.id !== roadId) continue;
    const at = leg.odoFrom + (roadS - leg.sFrom);
    if (at >= leg.odoFrom - 1e-6 && at <= leg.odoTo + 1e-6) return at;
  }
  return null;
}

/** lat из кадра дороги в точке `from` (по умолчанию под байком) в кадр дороги в точке `s`. */
export function carry(lat, s, from = G.playerS) {
  return world.route.carry(lat, from, s);
}

export function y(s) {
  return world.route.pose(s).y;
}

/** Уклон вдоль дороги, dy/ds. */
export function slope(s) {
  return (world.route.pose(s + 0.5).y - world.route.pose(s - 0.5).y);
}

export function section(s) {
  return world.route.section(s);
}

/** Кромка асфальта с этой стороны: −1 левая, +1 правая. */
export function edge(s, side) {
  const sec = world.route.section(s);
  return side < 0 ? sec.left : sec.right;
}

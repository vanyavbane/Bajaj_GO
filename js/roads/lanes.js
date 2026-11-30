/* =========================================================================
 * ДОРОГИ: ПОЛОСЫ И РАЗМЕТКА МАРШРУТА
 * -------------------------------------------------------------------------
 * Всё читается из сечения дороги в точке (Road.section): полосы биома
 * и вспомогательная полоса узла. Ничего не решается «по биому» отдельно.
 * ========================================================================= */
import { dashCenters, markingsOf } from '../engine/road/marking.js';
import { section } from './geometry.js';
import { world } from './world.js';

/** Направление полосы под lat: 'with' или 'against'. Вне полос — по стороне от двойной сплошной. */
export function directionAt(s, lat) {
  let best = null;
  for (const lane of section(s).lanes) {
    if (!best || Math.abs(lane.offset - lat) < Math.abs(best.offset - lat)) best = lane;
  }
  return best ? best.direction : 'with';
}

/** Разметка в точке маршрута: линии, ось, клин (js/engine/road/marking.ts). */
export function marks(s) {
  return markingsOf(section(s));
}

/**
 * Штрихи маршрута на отрезке одометра [from, to]: одометр середины и lat.
 * Рисунок штриха считается по s каждой дороги маршрута, а не по одометру:
 * та же дорога, увиденная с моста, выглядит так же, а на стыке рисунок не прыгает.
 */
export function routeDashes(from, to) {
  const out = [];
  for (const leg of world.route.all()) {
    const a = Math.max(from, leg.odoFrom);
    const b = Math.min(to, leg.odoTo);
    if (!(b > a)) continue;
    const shift = leg.odoFrom - leg.sFrom;
    for (const c of dashCenters(a - shift, b - shift)) {
      for (const line of markingsOf(leg.road.section(c)).lines) {
        if (line.dash) out.push({ s: c + shift, lat: line.lat });
      }
    }
  }
  return out;
}

/** Попутные полосы в точке маршрута, слева направо. Вспомогательная полоса не в счёт. */
export function withLanes(s) {
  return section(s).lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
}

/** Самая правая попутная полоса сечения: на ней стартует заезд. */
export function rightmostWith(sec) {
  const lanes = sec.lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
  return lanes[lanes.length - 1];
}

/** Случайная попутная полоса: смещение её оси. */
export function randomWithLane(s, roll = Math.random()) {
  const lanes = withLanes(s);
  const lane = lanes[Math.min(lanes.length - 1, Math.floor(roll * lanes.length))];
  return lane ? lane.offset : 0;
}

/** Ближайшая к lat полоса этого направления. */
export function nearestLane(s, lat, direction = 'with') {
  let best = null;
  for (const lane of section(s).lanes) {
    if (lane.direction !== direction || lane.aux != null) continue;
    if (!best || Math.abs(lane.offset - lat) < Math.abs(best.offset - lat)) best = lane;
  }
  return best ? best.offset : lat;
}

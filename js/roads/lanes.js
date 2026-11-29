/* =========================================================================
 * ДОРОГИ: ПОЛОСЫ И РАЗМЕТКА МАРШРУТА
 * -------------------------------------------------------------------------
 * Всё читается из сечения дороги в точке (Road.section): полосы биома
 * и вспомогательная полоса узла. Ничего не решается «по биому» отдельно.
 * ========================================================================= */
import { goreOf } from '../engine/road/road.js';
import { section } from './geometry.js';

/** Направление полосы под lat: 'with' или 'against'. Вне полос — по стороне от двойной сплошной. */
export function directionAt(s, lat) {
  let best = null;
  for (const lane of section(s).lanes) {
    if (!best || Math.abs(lane.offset - lat) < Math.abs(best.offset - lat)) best = lane;
  }
  return best ? best.direction : 'with';
}

/**
 * Разметка в точке: штрихи между попутными полосами, двойная сплошная между
 * направлениями, штрих перед вспомогательной полосой. Всё — lat от оси.
 */
export function marks(s) {
  const sec = section(s);
  const core = sec.lanes.filter((lane) => lane.aux == null);
  const dashes = [];
  const solids = [];
  for (let i = 1; i < core.length; i++) {
    const a = core[i - 1];
    const b = core[i];
    const mid = (a.offset + b.offset) * 0.5;
    if (a.direction !== b.direction) solids.push(mid);
    else dashes.push(mid);
  }
  // Пока полоса торможения прилегает к ходу — штрих; когда открылся зазор клина — штриховка.
  const gore = goreOf(sec);
  if (sec.lanes.some((lane) => lane.aux != null) && !gore) dashes.push(sec.coreRight);
  return { dashes, solids, left: sec.left, right: sec.right, gore };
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

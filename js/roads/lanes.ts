/* =========================================================================
 * ДОРОГИ: ПОЛОСЫ И РАЗМЕТКА МАРШРУТА
 * -------------------------------------------------------------------------
 * Всё читается из сечения дороги в точке (Road.section): полосы биома
 * и вспомогательная полоса узла. Ничего не решается «по биому» отдельно.
 * ========================================================================= */
import type { LaneDirection } from '../engine/road/lanes.js';
import { type Markings, markingsOf } from '../engine/road/marking.js';
import type { RoadLane, Section } from '../engine/road/road.js';
import { section } from './geometry.js';
import { runStream } from '../engine/random.js';

/** Случайность подсистемы «traffic»: свой поток от зерна заезда. */
const trafficRandom = runStream('traffic');

/** Направление полосы под lat: 'with' или 'against'. Вне полос — по стороне от двойной сплошной. */
export function directionAt(s: number, lat: number): LaneDirection {
  let best: RoadLane | null = null;
  for (const lane of section(s).lanes) {
    if (!best || Math.abs(lane.offset - lat) < Math.abs(best.offset - lat)) best = lane;
  }
  return best ? best.direction : 'with';
}

/** Разметка в точке маршрута: линии, ось, клин (js/engine/road/marking.ts). */
export function marks(s: number): Markings {
  return markingsOf(section(s));
}

/** Попутные полосы в точке маршрута, слева направо. Вспомогательная полоса не в счёт. */
export function withLanes(s: number): RoadLane[] {
  return section(s).lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
}

/** Самая правая попутная полоса сечения: на ней стартует заезд. */
export function rightmostWith(sec: Section): RoadLane {
  const lanes = sec.lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
  return lanes[lanes.length - 1];
}

/** Случайная попутная полоса: смещение её оси. */
export function randomWithLane(s: number, roll = trafficRandom()): number {
  const lanes = withLanes(s);
  const lane = lanes[Math.min(lanes.length - 1, Math.floor(roll * lanes.length))];
  return lane ? lane.offset : 0;
}

/** Ближайшая к lat полоса этого направления. */
export function nearestLane(s: number, lat: number, direction: LaneDirection = 'with'): number {
  let best: RoadLane | null = null;
  for (const lane of section(s).lanes) {
    if (lane.direction !== direction || lane.aux != null) continue;
    if (!best || Math.abs(lane.offset - lat) < Math.abs(best.offset - lat)) best = lane;
  }
  return best ? best.offset : lat;
}

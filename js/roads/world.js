/* =========================================================================
 * ДОРОГИ: ОБЩЕЕ СОСТОЯНИЕ
 * -------------------------------------------------------------------------
 * Сеть, маршрут, поездка и план между заездами. Владелец — index.js
 * (reset и step), остальные модули только читают.
 * ========================================================================= */
import { RouteView } from '../engine/road/route.js';
import { G } from '../state.js';

export const world = {
  /** @type {import('../engine/road/network.js').RoadNetwork | null} */
  net: null,
  /** @type {import('../engine/road/trip.js').Trip | null} */
  trip: null,
  /** Где байк на сети: {roadId, s, lat}. */
  /** @type {import('../engine/road/network.js').Ride | null} */
  ride: null,
  /** Маршрут по одометру: пройденные дороги позади и прогноз впереди. */
  route: new RouteView(),
  /** Растёт, когда маршрут впереди изменился: модули, державшие объекты впереди, перекладывают их. */
  version: 0,
  /** Между заездами: биом, визиты, пробег всех заездов. */
  plan: { biome: 0, visits: /** @type {number[]} */ ([]), odometer: 0 },
};

/** Одометр байка. До первого заезда G.playerS ещё не задан — это ноль. */
export function odo() {
  return Number.isFinite(G.playerS) ? G.playerS : 0;
}

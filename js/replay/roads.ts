/* =========================================================================
 * REPLAY: ДОРОГИ ЗАПИСАННОГО ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Дороги не угадываются по траектории: запись хранит журнал постройки сети
 * (RoadNetwork.log) и весь путь байка по ней (Trip.trace). По ним реплей собирает
 * ту же сеть с теми же номерами дорог и один маршрут на всю запись.
 * ========================================================================= */
import { type NetworkStart, type Ride, RoadNetwork, type RoadOp } from '../engine/road/network.js';
import { RouteView } from '../engine/road/route.js';
import { Trip, type TripLeg } from '../engine/road/trip.js';
import { AHEAD_M } from '../roads/config.js';
import { world } from '../roads/world.js';

export interface RoadTape {
  start: NetworkStart;
  log: RoadOp[];
  path: TripLeg[];
}

/** Живые сеть и поездка заезда. */
interface RoadSource {
  net: RoadNetwork;
  trip: Trip;
}

let source: RoadSource | null = null;

/** Начало записи. */
export function followRoads(): void {
  const { net, trip } = world;
  source = net && trip ? { net, trip } : null;
}

/** Сколько записей сейчас в журнале сети. */
export const roadOps = (): number => source?.net.log.length ?? 0;

/** Дороги заезда на этот момент. Берётся на конце записи: дальше по той же сети поедет меню. */
export function roadTape(): RoadTape | null {
  if (!source) return null;
  const { net, trip } = source;
  return { start: net.start, log: net.log.slice(), path: trip.trace() };
}

/** Где кончается запись: байк на сети и его одометр. `whole` — сколько записей журнала было к её началу. */
interface TapeSpan {
  whole: number;
  ride: Ride;
  odo: number;
}

/** Ставит в игру дороги записи. Прежние возвращает restoreWorldSnapshot(). */
export function openRoads(tape: RoadTape, { whole, ride, odo }: TapeSpan): void {
  const ridden = new Set(tape.path.map((leg) => leg.roadId));
  const net = RoadNetwork.rebuild(tape.start, tape.log, whole, ridden);
  const trip = Trip.retrace(tape.path);
  const route = new RouteView();
  route.build(net, trip, ride, odo, AHEAD_M);
  world.net = net;
  world.trip = trip;
  world.ride = { ...ride };
  world.route = route;
  world.version += 1;
}

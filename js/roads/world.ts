/* =========================================================================
 * ДОРОГИ: ОБЩЕЕ СОСТОЯНИЕ
 * -------------------------------------------------------------------------
 * Сеть, маршрут, поездка и план между заездами. Владелец — index.ts
 * (reset и step), остальные модули только читают.
 * ========================================================================= */
import type { Ride, RoadNetwork } from '../engine/road/network.js';
import type { RoadPlanState } from '../engine/road/plan.js';
import { RouteView } from '../engine/road/route.js';
import type { Trip } from '../engine/road/trip.js';
import { G } from '../state.js';

export interface RoadWorldState {
  net: RoadNetwork | null;
  trip: Trip | null;
  /** Где байк на сети: {roadId, s, lat}. */
  ride: Ride | null;
  /** Маршрут по одометру: пройденные дороги позади и прогноз впереди. */
  route: RouteView;
  /** Растёт, когда маршрут впереди изменился: модули, державшие объекты впереди, перекладывают их. */
  version: number;
  /** Сумма сдвигов отсчёта lat на всех переходах байка. Кто хранит lat между кадрами, сдвигает его на прирост. */
  latShift: number;
  /** Между заездами: биом, визиты, пробег всех заездов. */
  plan: RoadPlanState;
}

export const world: RoadWorldState = {
  net: null,
  trip: null,
  ride: null,
  route: new RouteView(),
  version: 0,
  latShift: 0,
  plan: { biome: 0, visits: [], odometer: 0 },
};

/** Одометр байка. До первого заезда G.playerS ещё не задан — это ноль. */
export function odo(): number {
  return Number.isFinite(G.playerS) ? G.playerS : 0;
}

export interface PruneLogEntry {
  odo: number;
  current: string;
  kept: string[];
  dropped: string[];
}

/** Последние чистки сети: что выброшено и откуда. */
export const pruneLog: PruneLogEntry[] = [];

export function logPrune(entry: PruneLogEntry): void {
  pruneLog.push(entry);
  if (pruneLog.length > 10) pruneLog.shift();
}

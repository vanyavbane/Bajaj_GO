/* =========================================================================
 * ТРАФИК: ПОВЕДЕНИЕ ОДНОЙ МАШИНЫ
 * -------------------------------------------------------------------------
 * Полоса в точке, уход на съезд из крайней правой, очередь у ремонта,
 * разворот по направлению полосы и сдвиг по дороге через узлы сети —
 * так же, как байк: из полосы торможения на съезд, в конце съезда на B.
 * ========================================================================= */
import { goreOf } from '../engine/road/auxLanes.js';
import { besideWithLane, sameLaneOffset } from '../engine/road/lanes.js';
import type { RoadLane } from '../engine/road/road.js';
import { FOLLOW_LOOK_M } from '../engine/traffic/traffic.js';
import { repairStopS } from '../engine/world/repair.js';
import type { TrafficCar } from '../game-state.d.ts';
import { G } from '../state.js';

/**
 * Полоса машины в этой точке дороги — ближайшая по смещению: набор полос
 * меняется на смене биома и у развязки. Пропавшая полоса (кончилась разгонная)
 * — перестроение в ближайшую своего направления.
 */
export function settleCarLane(car: TrafficCar, lanes: readonly RoadLane[]): void {
  const here = lanes[car.laneIdx];
  const dir = here ? here.direction : car.heading > Math.PI / 2 ? 'against' : 'with';
  let best: RoadLane | null = null;
  for (const lane of lanes) {
    if (lane.direction !== dir) continue;
    if (!best || Math.abs(lane.offset - car.lateralOffset) < Math.abs(best.offset - car.lateralOffset)) best = lane;
  }
  if (!best) return;
  if (!car.changingLane || !lanes[car.targetLaneIdx]) {
    car.laneIdx = best.index;
    car.targetLaneIdx = best.index;
  } else {
    car.laneIdx = best.index;
  }
  const target = lanes[car.targetLaneIdx];
  if (target && Math.abs(target.offset - car.lateralOffset) > 0.06) car.changingLane = true;
}

/** Окно свободной полосы для перестроения: столько сзади и спереди между бамперами, метры. */
const MERGE_BEHIND_M = 7;
const MERGE_AHEAD_M = 9;

/**
 * В полосе `lane` рядом с машиной никого нет: ни там уже, ни перестраивающихся
 * туда. Без проверки машина вталкивалась в соседа и ехала сквозь него.
 */
export function laneFree(car: TrafficCar, lane: { offset: number }, lanes: readonly RoadLane[]): boolean {
  for (const other of G.trafficPool) {
    if (other === car || !other.active || other.roadId !== car.roadId) continue;
    const there = Math.abs(other.lateralOffset - lane.offset) < 1.6;
    const target = other.changingLane ? lanes[other.targetLaneIdx] : null;
    const heading = target && Math.abs(target.offset - lane.offset) < 0.5;
    if (!there && !heading) continue;
    const ds = other.roadS - car.roadS;
    const reach = car.model.halfLength + other.model.halfLength;
    if (ds > -(reach + MERGE_BEHIND_M) && ds < reach + MERGE_AHEAD_M) return false;
  }
  return true;
}

/**
 * Попутная в крайней к съезду полосе видит полосу торможения — часть машин уходит на съезд.
 * На левый съезд через встречные полосы трафик не режет. Только пока полоса прилегает
 * к ходу: когда зазор клина открылся, в зазоре сеть тянет машину обратно к ходу.
 */
export function considerExit(car: TrafficCar, lanes: readonly RoadLane[]): void {
  if (!car.wantsExit || car.changingLane || car.ambulanceYield) return;
  const aux = lanes.find((lane) => lane.aux === 'decel');
  if (!aux) return;
  if (aux.side === 'left' && lanes.some((lane) => lane.direction === 'against')) return;
  const core = lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
  const outer = aux.side === 'left' ? core[0] : core[core.length - 1];
  if (!outer || car.laneIdx !== outer.index) return;
  if (goreOf(G.roads.net.get(car.roadId).section(car.roadS))) return;
  if (!laneFree(car, aux, lanes)) return;
  car.targetLaneIdx = aux.index;
  car.changingLane = true;
}

/** До конца разгонной полосы меньше этого, а места нет — притормаживать, встать за соседом. */
const MERGE_SQUEEZE_M = 40;

/**
 * Разгонная полоса: машина перестраивается в правую попутную, как только там
 * свободно, а не в последний метр. Возвращает true, если к концу полосы места
 * так и нет и надо притормозить.
 */
export function considerMerge(car: TrafficCar, lanes: readonly RoadLane[]): boolean {
  const here = lanes[car.laneIdx];
  if (!here || here.aux !== 'accel' || car.changingLane) return false;
  const core = lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
  const outer = core[core.length - 1];
  if (!outer) return false;
  if (laneFree(car, outer, lanes)) {
    car.targetLaneIdx = outer.index;
    car.changingLane = true;
    return false;
  }
  const road = G.roads.net.get(car.roadId);
  const aux = road.auxAt(car.roadS);
  return !!aux && aux.to - car.roadS < MERGE_SQUEEZE_M;
}

/** Ремонт: машины его полосы встают в очередь перед щитами и после проезда байка объезжают. */
export function holdForRepair(car: TrafficCar, oncoming: boolean, lanes: readonly RoadLane[]): void {
  const ev = G.repairEvent;
  if (!ev || !ev.active || oncoming || car.changingLane || car.s == null) {
    car.repairQueued = false;
    return;
  }
  const lat = G.roads.carry(car.lateralOffset, ev.s, car.s);
  if (!sameLaneOffset(lat, ev.laneOffset) || car.s > ev.s + 2 || car.s < ev.s - 80) {
    car.repairQueued = false;
    return;
  }
  let rank = 0;
  for (const other of G.trafficPool) {
    if (other === car || !other.active || other.s == null) continue;
    const otherLat = G.roads.carry(other.lateralOffset, ev.s, other.s);
    if (sameLaneOffset(otherLat, ev.laneOffset) && other.s > car.s && other.s < ev.s) rank++;
  }
  const stop = repairStopS(ev.s, ev.length, rank);
  car.repairQueued = true;
  if (car.s >= stop - 0.5) {
    car.roadS -= car.s - stop;
    car.s = stop;
    car.speedKmh = 0;
  } else if (car.s > stop - 14) {
    car.speedKmh = Math.min(car.speedKmh, 14);
  }
  if (G.playerS > ev.s + ev.length && car.speedKmh < 2) {
    const alt = besideWithLane(
      lanes.filter((lane) => lane.aux == null),
      car.laneIdx
    );
    if (alt && alt.index !== car.laneIdx && laneFree(car, alt, lanes)) {
      car.changingLane = true;
      car.targetLaneIdx = alt.index;
      car.speedKmh = 22;
      car.repairQueued = false;
    }
  }
}

export function faceTraffic(car: TrafficCar, flow: number, dt: number): void {
  const want = flow < 0 ? Math.PI : 0;
  if (!Number.isFinite(car.heading)) car.heading = want;
  let turn = want - car.heading;
  if (turn > Math.PI) turn -= Math.PI * 2;
  if (turn < -Math.PI) turn += Math.PI * 2;
  car.heading += turn * Math.min(1, dt * 2.4);
}

/** Сдвиг машины по её дороге. Попутные проходят стыки через сеть, встречные кончаются в начале дороги. */
export function moveAlongNetwork(car: TrafficCar, ds: number): boolean {
  const net = G.roads.net;
  if (ds >= 0) {
    const moved = net.advance({ roadId: car.roadId, s: car.roadS, lat: car.lateralOffset }, ds);
    if (moved.events.length) {
      // Номера полос на новой дороге свои: машина садится в ближайшую.
      car.laneIdx = -1;
      car.targetLaneIdx = -1;
      car.changingLane = false;
    }
    car.roadId = moved.ride.roadId;
    car.roadS = moved.ride.s;
    car.lateralOffset = moved.ride.lat;
    return true;
  }
  car.roadS += ds;
  return car.roadS > 0;
}

/** Машины в одной полосе, если их оси ближе этого, метры. */
const SAME_LANE_M = 1.6;

/**
 * Ближайшая машина впереди в той же полосе той же дороги и зазор до неё
 * между бамперами. Впереди — по ходу полосы: у встречных s убывает.
 * Null — до FOLLOW_LOOK_M впереди свободно.
 */
export function leaderOf(car: TrafficCar, flow: number): { car: TrafficCar; gap: number } | null {
  let best: TrafficCar | null = null;
  let bestGap = Infinity;
  for (const other of G.trafficPool) {
    if (other === car || !other.active || other.roadId !== car.roadId) continue;
    if (Math.abs(other.lateralOffset - car.lateralOffset) > SAME_LANE_M) continue;
    const ahead = flow < 0 ? car.roadS - other.roadS : other.roadS - car.roadS;
    if (!(ahead > 0) || ahead > FOLLOW_LOOK_M + 10) continue;
    const gap = ahead - car.model.halfLength - other.model.halfLength;
    if (gap < bestGap) {
      bestGap = gap;
      best = other;
    }
  }
  return best ? { car: best, gap: bestGap } : null;
}

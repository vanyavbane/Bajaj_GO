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
import {
  MOTO_ONCOMING_OVERTAKE_CLEAR_M,
  MOTO_OVERTAKE_GAP_M,
  canMotoOvertakeOncoming,
  shouldMotoReturnToHomeLane,
} from '../engine/traffic/moto.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import { FOLLOW_LOOK_M } from '../engine/traffic/traffic.js';
import { BIOMES } from '../engine/world/biomes.js';
import { repairStopS } from '../engine/world/repair.js';
import type { TrafficCar } from '../game-state.d.ts';
import { G } from '../state.js';
import { repair } from '../repair/state.js';

/** Фактическое направление движения машины вдоль дороги (сохраняется при встречном обгоне мотоцикла). */
export function carFlowOf(car: TrafficCar, lanes: readonly RoadLane[]): 1 | -1 {
  if (car.motoOvertakeFlow != null) return car.motoOvertakeFlow;
  const lane = lanes[car.laneIdx];
  if (lane) return lane.direction === 'against' ? -1 : 1;
  return car.heading > Math.PI / 2 ? -1 : 1;
}

function biomeIdOf(car: TrafficCar): string {
  const mix = G.roads.net.get(car.roadId).biome(car.roadS);
  return BIOMES[mix.t < 0.5 ? mix.from : mix.to]?.id ?? '';
}

function nearestCoreLane(lanes: readonly RoadLane[], lat: number, direction?: 'with' | 'against'): RoadLane | null {
  let best: RoadLane | null = null;
  for (const lane of lanes) {
    if (lane.aux != null) continue;
    if (direction && lane.direction !== direction) continue;
    if (!best || Math.abs(lane.offset - lat) < Math.abs(best.offset - lat)) best = lane;
  }
  return best;
}

/**
 * Полоса машины в этой точке дороги — ближайшая по смещению: набор полос
 * меняется на смене биома и у развязки. Пропавшая полоса (кончилась разгонная)
 * — перестроение в ближайшую своего направления.
 */
export function settleCarLane(car: TrafficCar, lanes: readonly RoadLane[]): void {
  if (car.motoOvertakeFlow != null) {
    const best = nearestCoreLane(lanes, car.lateralOffset) ?? lanes[0] ?? null;
    if (!best) return;
    const targetLane = lanes[car.targetLaneIdx];
    if (!car.changingLane || !targetLane || targetLane.aux != null) {
      car.laneIdx = best.index;
      car.targetLaneIdx = best.index;
      car.changingLane = false;
    } else {
      car.laneIdx = best.index;
    }
    const target = lanes[car.targetLaneIdx];
    if (target && Math.abs(target.offset - car.lateralOffset) > 0.06) car.changingLane = true;
    return;
  }

  const here = lanes[car.laneIdx];
  const dir = here ? here.direction : car.heading > Math.PI / 2 ? 'against' : 'with';
  let best: RoadLane | null = null;
  for (const lane of lanes) {
    if (lane.direction !== dir) continue;
    if (!best || Math.abs(lane.offset - car.lateralOffset) < Math.abs(best.offset - car.lateralOffset)) best = lane;
  }
  if (!best) return;
  const targetLane = lanes[car.targetLaneIdx];
  if (!car.changingLane || !targetLane || targetLane.direction !== dir) {
    car.laneIdx = best.index;
    car.targetLaneIdx = best.index;
    car.changingLane = false;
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

/** Ближайший зазор вдоль `flow` до машины в полосе `laneOffset` (с учётом игрока при встречном обгоне). */
function gapInLaneAhead(
  car: TrafficCar,
  laneOffset: number,
  flow: 1 | -1,
  look: number,
  includePlayer: boolean,
  counts: (other: TrafficCar) => boolean = () => true
): number | null {
  let bestGap = look;
  let found = false;
  for (const other of G.trafficPool) {
    if (
      other === car ||
      !other.active ||
      other.roadId !== car.roadId ||
      other.motoCrash ||
      isKnockedOver(other.oncoming)
    ) {
      continue;
    }
    if (!counts(other)) continue;
    if (Math.abs(other.lateralOffset - laneOffset) > SAME_LANE_M) continue;
    const ahead = (other.roadS - car.roadS) * flow;
    if (!(ahead > 0)) continue;
    const gap = ahead - car.model.halfLength - other.model.halfLength;
    if (gap < bestGap) {
      bestGap = gap;
      found = true;
    }
  }
  if (includePlayer && car.s != null && G.started && !G.ended) {
    const playerLat = G.roads.carry(G.laneOffset, car.s, G.playerS);
    if (Math.abs(playerLat - laneOffset) < 2.1) {
      const ahead = (G.playerS - car.s) * flow;
      if (ahead > -4) {
        const gap = Math.max(0, ahead - car.model.halfLength - 1.2);
        if (gap < bestGap) {
          bestGap = gap;
          found = true;
        }
      }
    }
  }
  return found ? bestGap : null;
}

/**
 * Обгон мотоцикла трафика: ищет свободную соседнюю полосу своего направления
 * (сначала левее — быстрее, затем правее). В двухполосном биоме «Горы»
 * (1 полоса в каждую сторону) может выйти на встречную полосу для обгона.
 */
export function tryMotoOvertake(car: TrafficCar, oncoming: boolean, lanes: readonly RoadLane[]): boolean {
  if (car.changingLane || car.motoOvertakeFlow != null) return false;
  const flow: 1 | -1 = oncoming ? -1 : 1;
  const dir = oncoming ? 'against' : 'with';
  const core = lanes.filter((lane) => lane.direction === dir && lane.aux == null);
  const pos = core.findIndex((lane) => lane.index === car.laneIdx);
  if (pos < 0) return false;
  // Попутные сначала пробуют левую (быструю) полосу, встречные — ближайшую к центру/краю.
  const order = oncoming ? [pos + 1, pos - 1] : [pos - 1, pos + 1];
  for (const nextPos of order) {
    const alt = core[nextPos];
    if (!alt) continue;
    if (!laneFree(car, alt, lanes)) continue;
    car.targetLaneIdx = alt.index;
    car.changingLane = true;
    return true;
  }

  // Двухполосный горный серпантин: пробуем обгон с выездом на встречку.
  if (core.length === 1 && car.oncoming.phase === 'idle') {
    const oppositeDir = oncoming ? 'with' : 'against';
    const opposite = nearestCoreLane(lanes, car.lateralOffset, oppositeDir);
    const oppositeFree = opposite != null && laneFree(car, opposite, lanes);
    const oncomingGapM =
      opposite != null
        ? gapInLaneAhead(car, opposite.offset, flow, MOTO_ONCOMING_OVERTAKE_CLEAR_M + 20, flow < 0)
        : null;
    if (
      canMotoOvertakeOncoming({
        biomeId: biomeIdOf(car),
        sameDirLaneCount: core.length,
        hasOppositeLane: opposite != null,
        oppositeLaneFree: oppositeFree,
        oncomingGapM,
      }) &&
      opposite
    ) {
      car.motoOvertakeFlow = flow;
      car.targetLaneIdx = opposite.index;
      car.changingLane = true;
      return true;
    }
  }
  return false;
}

/** Возврат мотоцикла трафика в родную полосу после обгона по встречке в «Горах». */
export function updateMotoOncomingOvertake(car: TrafficCar, lanes: readonly RoadLane[], ownTargetKmh: number): void {
  const flow = car.motoOvertakeFlow;
  if (flow == null) return;
  const homeDir = flow < 0 ? 'against' : 'with';
  const here = lanes[car.laneIdx];
  if (!car.changingLane && here && here.direction === homeDir) {
    car.motoOvertakeFlow = null;
    return;
  }
  if (car.changingLane) return;

  const homeLane = nearestCoreLane(lanes, car.lateralOffset, homeDir);
  if (!homeLane) {
    car.motoOvertakeFlow = null;
    return;
  }

  const homeLaneFree = laneFree(car, homeLane, lanes);
  const homeSlowCarAheadM = gapInLaneAhead(
    car,
    homeLane.offset,
    flow,
    MOTO_OVERTAKE_GAP_M + 8,
    false,
    (other) => carFlowOf(other, lanes) === flow && other.speedKmh < ownTargetKmh - 2
  );
  const currentOffset = here ? here.offset : car.lateralOffset;
  const oncomingThreatM = gapInLaneAhead(
    car,
    currentOffset,
    flow,
    MOTO_ONCOMING_OVERTAKE_CLEAR_M + 10,
    flow < 0,
    (other) => carFlowOf(other, lanes) !== flow
  );

  if (
    shouldMotoReturnToHomeLane({
      homeLaneFree,
      homeSlowCarAheadM,
      oncomingThreatM,
      inMountainBiome: biomeIdOf(car) === 'mountain',
    })
  ) {
    car.targetLaneIdx = homeLane.index;
    car.changingLane = true;
  }
}

/**
 * Попутная в крайней к съезду полосе видит полосу торможения — часть машин уходит на съезд.
 * Только пока полоса прилегает
 * к ходу: когда зазор клина открылся, в зазоре сеть тянет машину обратно к ходу.
 */
export function considerExit(car: TrafficCar, lanes: readonly RoadLane[]): void {
  if (!car.wantsExit || car.changingLane || car.ambulanceYield || car.motoOvertakeFlow != null) return;
  const aux = lanes.find((lane) => lane.aux === 'decel');
  if (!aux) return;
  const core = lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
  const outer = core[core.length - 1];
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
  car.repairQueued = false;
  const { site } = repair;
  if (!site || oncoming || car.changingLane || car.motoOvertakeFlow != null) return;
  const { roadId, s: pitS, lat } = site.anchor;
  const inLane = (c: TrafficCar) => c.roadId === roadId && sameLaneOffset(c.lateralOffset, lat);
  if (!inLane(car) || car.roadS > pitS + 2 || car.roadS < pitS - 80) return;
  let rank = 0;
  for (const other of G.trafficPool) {
    if (other !== car && other.active && inLane(other) && other.roadS > car.roadS && other.roadS < pitS) rank++;
  }
  const stop = repairStopS(pitS, site.length, rank);
  car.repairQueued = true;
  if (car.roadS >= stop - 0.5) {
    if (car.s != null) car.s -= car.roadS - stop;
    car.roadS = stop;
    car.speedKmh = 0;
  } else if (car.roadS > stop - 14) {
    car.speedKmh = Math.min(car.speedKmh, 14);
  }
  if (site.s != null && G.playerS > site.s + site.length && car.speedKmh < 2) {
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

/** Сдвиг машины по сети: попутные вперёд через узлы, встречные назад по своей дороге. False — дорога кончилась. */
export function moveAlongNetwork(car: TrafficCar, ds: number): boolean {
  const net = G.roads.net;
  const ride = { roadId: car.roadId, s: car.roadS, lat: car.lateralOffset };
  const moved = ds >= 0 ? net.advance(ride, ds).ride : { ...ride, s: ride.s + ds };
  if (moved.roadId !== car.roadId) {
    // Номера полос на новой дороге свои: машина садится в ближайшую.
    car.laneIdx = -1;
    car.targetLaneIdx = -1;
    car.changingLane = false;
  }
  // Полоса увела машину вбок — машина смотрит вдоль полосы. На съезде полоса идёт по его оси.
  const drift = moved.roadId === car.roadId && ds > 0 ? moved.lat - car.lateralOffset : 0;
  car.laneYaw = drift === 0 ? 0 : -Math.atan2(drift, ds);
  car.roadId = moved.roadId;
  car.roadS = moved.s;
  car.lateralOffset = moved.lat;
  const road = net.get(moved.roadId);
  return moved.s > road.from && moved.s <= road.to;
}

/** Машины в одной полосе, если их оси ближе этого, метры. */
export const SAME_LANE_M = 1.6;
/** Запас поиска на половины длин двух самых длинных машин, метры. */
const LONGEST_PAIR_M = 14;

/** Кто едет: машина трафика или скорая. */
type Follower = Pick<TrafficCar, 'roadId' | 'roadS' | 'lateralOffset'> & { model: { halfLength: number } };

/**
 * Ближайшая машина впереди в той же полосе и зазор до неё между бамперами.
 * Впереди — по ходу полосы (у встречных s убывает) и через узлы сети: лидер
 * уже на съезде или на шоссе за въездом тоже виден. Null — до `look` метров свободно.
 */
export function leaderOf(
  me: Follower,
  flow: 1 | -1,
  look = FOLLOW_LOOK_M,
  counts: (other: TrafficCar) => boolean = () => true
): { car: TrafficCar; gap: number } | null {
  const here = { roadId: me.roadId, s: me.roadS, lat: me.lateralOffset };
  // Встречные едут против дороги, а её узлы ведут только вперёд: их путь — своя дорога.
  const path = flow > 0 ? G.roads.net.lookAhead(here, look + LONGEST_PAIR_M) : [{ ...here, at: 0 }];
  let best: TrafficCar | null = null;
  let bestGap = look;
  for (const other of G.trafficPool) {
    if (other === me || !other.active || !counts(other)) continue;
    const on = path.find((stretch) => stretch.roadId === other.roadId);
    if (!on || Math.abs(other.lateralOffset - on.lat) > SAME_LANE_M) continue;
    const ahead = on.at + (other.roadS - on.s) * flow;
    if (!(ahead > 0)) continue;
    const gap = ahead - me.model.halfLength - other.model.halfLength;
    if (gap < bestGap) {
      bestGap = gap;
      best = other;
    }
  }
  return best ? { car: best, gap: bestGap } : null;
}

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
import { motoLaneIsFaster } from '../engine/traffic/moto.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import { FOLLOW_LOOK_M } from '../engine/traffic/traffic.js';
import { repairStopS } from '../engine/world/repair.js';
import type { TrafficCar } from '../game-state.d.ts';
import { repair } from '../repair/state.js';
import { G } from '../state.js';

/**
 * Полоса машины в этой точке дороги — ближайшая по смещению: набор полос
 * меняется на смене биома и у развязки. Пропавшая полоса (кончилась разгонная)
 * — перестроение в ближайшую своего направления.
 */
export function settleCarLane(car: TrafficCar, lanes: readonly RoadLane[]): void {
  // Направление машины задаётся её реальным курсом, а не индексом массива lanes[car.laneIdx]:
  // на смене биома (2 ↔ 4 ↔ 8 полос) номера полос сдвигаются, и чтение lanes[laneIdx].direction
  // разворачивало машины на 180° через разделитель на встречку.
  const ownDir: 'against' | 'with' = Math.cos(car.heading) < 0 ? 'against' : 'with';
  let best: RoadLane | null = null;
  for (const lane of lanes) {
    if (lane.direction !== ownDir) continue;
    if (!best || Math.abs(lane.offset - car.lateralOffset) < Math.abs(best.offset - car.lateralOffset)) best = lane;
  }
  if (!best) {
    // Односторонняя дорога (например съезд): берём ближайшую доступную полосу.
    for (const lane of lanes) {
      if (!best || Math.abs(lane.offset - car.lateralOffset) < Math.abs(best.offset - car.lateralOffset)) best = lane;
    }
  }
  if (!best) return;
  const dir = best.direction;
  const targetLane = lanes[car.targetLaneIdx];
  // Если из-за смены числа полос старый targetLaneIdx съехал на встречку или далеко в сторону — сбрасываем перестроение.
  if (
    !car.changingLane ||
    !targetLane ||
    targetLane.direction !== dir ||
    Math.abs(targetLane.offset - car.lateralOffset) > 6.5
  ) {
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
  const pool = G.trafficPool;
  for (let i = 0; i < pool.length; i++) {
    const other = pool[i];
    if (
      other === car ||
      !other.active ||
      other.roadId !== car.roadId ||
      other.motoCrash ||
      other.scooterCrash ||
      isKnockedOver(other.oncoming)
    ) {
      continue;
    }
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

/** Крайняя правая основная попутная полоса (без вспомогательных), без аллокации массива. */
function outerWithLane(lanes: readonly RoadLane[]): RoadLane | null {
  let outer: RoadLane | null = null;
  for (let i = 0; i < lanes.length; i++) {
    const lane = lanes[i];
    if (lane.direction === 'with' && lane.aux == null) outer = lane;
  }
  return outer;
}

/**
 * Обгон по соседней полосе своего направления (сначала левее — быстрее, затем правее),
 * если там свободно и правда быстрее. На встречку не выезжает.
 * `speedOf` — целевая скорость в полосе для этой машины (мото/самокат), `holdS` —
 * сколько секунд держать новую полосу после перестроения.
 */
export function tryMotoOvertake(
  car: TrafficCar,
  flow: 1 | -1,
  lanes: readonly RoadLane[],
  leaderKmh: number,
  counts: (other: TrafficCar) => boolean,
  speedOf: (laneSpeedKmh: number) => number,
  holdS: number
): boolean {
  const dir = flow < 0 ? 'against' : 'with';
  const core = lanes.filter((lane) => lane.direction === dir && lane.aux == null);
  const pos = core.findIndex((lane) => lane.index === car.laneIdx);
  if (pos < 0) return false;
  // Попутные сначала пробуют левую (быструю) полосу, встречные — ближайшую к центру/краю.
  const order = flow < 0 ? [pos + 1, pos - 1] : [pos - 1, pos + 1];
  for (const nextPos of order) {
    const alt = core[nextPos];
    if (!alt || !laneFree(car, alt, lanes)) continue;
    const there = leaderOf(
      { roadId: car.roadId, roadS: car.roadS, lateralOffset: alt.offset, model: car.model },
      flow,
      undefined,
      (other) => other !== car && counts(other)
    );
    if (!motoLaneIsFaster(speedOf(alt.speed), there?.car.speedKmh ?? null, leaderKmh)) continue;
    car.targetLaneIdx = alt.index;
    car.changingLane = true;
    car.motoLaneHold = holdS;
    return true;
  }
  return false;
}

/**
 * Попутная в крайней к съезду полосе видит полосу торможения — часть машин уходит на съезд.
 * Только пока полоса прилегает
 * к ходу: когда зазор клина открылся, в зазоре сеть тянет машину обратно к ходу.
 */
export function considerExit(car: TrafficCar, lanes: readonly RoadLane[]): void {
  if (!car.wantsExit || car.changingLane || car.ambulanceYield) return;
  let aux: RoadLane | null = null;
  for (let i = 0; i < lanes.length; i++) {
    if (lanes[i].aux === 'decel') {
      aux = lanes[i];
      break;
    }
  }
  if (!aux) return;
  const outer = outerWithLane(lanes);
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
  const outer = outerWithLane(lanes);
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
  if (!site || oncoming || car.changingLane) return;
  const { roadId, s: pitS, lat } = site.anchor;
  if (car.roadId !== roadId || !sameLaneOffset(car.lateralOffset, lat) || car.roadS > pitS + 2 || car.roadS < pitS - 80)
    return;
  let rank = 0;
  const pool = G.trafficPool;
  for (let i = 0; i < pool.length; i++) {
    const other = pool[i];
    if (
      other !== car &&
      other.active &&
      other.roadId === roadId &&
      sameLaneOffset(other.lateralOffset, lat) &&
      other.roadS > car.roadS &&
      other.roadS < pitS
    ) {
      rank++;
    }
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
  const pool = G.trafficPool;
  let best: TrafficCar | null = null;
  let bestGap = look;

  // Встречные едут против дороги, их путь — только своя дорога (без аллокации lookAhead).
  if (flow < 0) {
    for (let i = 0; i < pool.length; i++) {
      const other = pool[i];
      if (other === me || !other.active || other.roadId !== me.roadId || !counts(other)) continue;
      if (Math.abs(other.lateralOffset - me.lateralOffset) > SAME_LANE_M) continue;
      const ahead = me.roadS - other.roadS;
      if (!(ahead > 0)) continue;
      const gap = ahead - me.model.halfLength - other.model.halfLength;
      if (gap < bestGap) {
        bestGap = gap;
        best = other;
      }
    }
    return best ? { car: best, gap: bestGap } : null;
  }

  const path = G.roads.net.lookAhead({ roadId: me.roadId, s: me.roadS, lat: me.lateralOffset }, look + LONGEST_PAIR_M);
  for (let i = 0; i < pool.length; i++) {
    const other = pool[i];
    if (other === me || !other.active || !counts(other)) continue;
    let on: (typeof path)[number] | null = null;
    for (let j = 0; j < path.length; j++) {
      if (path[j].roadId === other.roadId) {
        on = path[j];
        break;
      }
    }
    if (!on || Math.abs(other.lateralOffset - on.lat) > SAME_LANE_M) continue;
    const ahead = on.at + (other.roadS - on.s);
    if (!(ahead > 0)) continue;
    const gap = ahead - me.model.halfLength - other.model.halfLength;
    if (gap < bestGap) {
      bestGap = gap;
      best = other;
    }
  }
  return best ? { car: best, gap: bestGap } : null;
}

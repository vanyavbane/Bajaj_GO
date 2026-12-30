/* =========================================================================
 * ТРАФИК: ГДЕ ПОЯВЛЯЕТСЯ МАШИНА
 * -------------------------------------------------------------------------
 * На маршруте — в точке одометра, в случайной полосе. Часть машин — на видимом
 * шоссе вне маршрута (шоссе B под мостом не пустое). У ремонта — в полосе ремонта.
 * ========================================================================= */
import { runStream } from '../engine/random.js';
import type { Road, RoadLane } from '../engine/road/road.js';
import { crazySpeedBonus, rollCrazyDriver } from '../engine/traffic/crazy.js';
import { isTrafficScooter, pickScooterKind, scooterSpeed, type ScooterKind } from '../engine/traffic/scooter.js';
import { createDriverState } from '../engine/traffic/driver.js';
import { rollTrafficSmoke } from '../engine/traffic/exhaust.js';
import { isTrafficMoto, pickMotoColor, pickRiderPalette, trafficMotoSpeed } from '../engine/traffic/moto.js';
import { createOncomingState, resetOncomingState } from '../engine/traffic/oncoming.js';
import { createStartle } from '../engine/traffic/startle.js';
import type { TrafficCar } from '../game-state.d.ts';
import { applyMotoColors } from '../models/vehicles/moto.js';
import { getRenderFocus } from '../render/focus.js';
import { G } from '../state.js';
import { releaseTrafficExhaust } from './exhaust.js';
import { clearHeadGlow, clearOncomingBlinker } from './look.js';
import { resetMotoCrash } from './motoCrash.js';
import { resetScooterCrash } from './scooterRagdoll.js';

/** Случайность подсистемы «traffic»: свой поток от зерна заезда. */
const trafficRandom = runStream('traffic');

export const QUTE_TRAFFIC_SPEED = 50;
/** Доля машин крайней правой попутной, которые уходят на съезд. */
const EXIT_SHARE = 0.18;
/** Дальше этого от байка машина вне маршрута пропадает и рождается впереди. */
export const OFF_ROUTE_KEEP_M = 420;
/** Машину вне маршрута ставят не дальше этого от байка. */
const OFF_ROUTE_SPAWN_M = 420;
/** Сколько машин держать на видимых шоссе вне маршрута: шоссе B под мостом не пустое. */
const OFF_ROUTE_CARS = 6;
/** Ближе этого к другой машине своей полосы новая не рождается, метры. */
const SPAWN_GAP_M = 14;
/**
 * Столько машин на одном однополосном съезде. Когда байк уходит на съезд,
 * маршрут впереди — эта одна полоса, и без предела в неё рождался весь трафик
 * биома: два десятка машин вставали в пробку.
 */
const RAMP_CARS = 3;
/** Шаг, на который сдвигается рождение, если место занято, метры. */
const SPAWN_STEP_M = 40;

type TrafficCarModel = TrafficCar['model'];

function carsOn(roadId: string, model: TrafficCarModel): number {
  let n = 0;
  for (const other of G.trafficPool) if (other.active && other.model !== model && other.roadId === roadId) n++;
  return n;
}

/** В этой полосе дороги рядом с roadS уже есть другая машина (учитывает длины грузовиков/автобусов). */
function occupied(model: TrafficCarModel, roadId: string, roadS: number, lane: RoadLane | undefined): boolean {
  if (!lane) return false;
  for (const other of G.trafficPool) {
    if (!other.active || other.model === model || other.roadId !== roadId) continue;
    if (Math.abs(other.lateralOffset - lane.offset) > 1.6) continue;
    const minGap = Math.max(SPAWN_GAP_M, model.halfLength + other.model.halfLength + 6);
    if (Math.abs(other.roadS - roadS) < minGap) return true;
  }
  return false;
}

/** Полосы дороги машины в её точке. */
export function lanesOf(car: TrafficCar): RoadLane[] {
  return G.roads.net.get(car.roadId).section(car.roadS).lanes;
}

/** Машина едет навстречу дороге (по реальному курсу, согласовано с settleCarLane). */
export function isCarOncoming(car: TrafficCar): boolean {
  return Math.cos(car.heading) < 0;
}

function quteLane(lanes: readonly RoadLane[]): number {
  const forward = lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
  const pick = forward.length >= 2 ? forward[forward.length - 2] : forward[0];
  return pick ? pick.index : 0;
}

function pickLane(lanes: readonly RoadLane[], model: TrafficCarModel, kind?: ScooterKind): number {
  if (model.type === 'qute_traffic') return quteLane(lanes);
  // Агрессивный самокат встаёт у крайнего правого края потока: оттуда его манёвры
  // читаются игроком и у него есть куда уводить.
  if (kind === 'aggressive') {
    const forward = lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
    const edge = forward.reduce<RoadLane | null>(
      (best, lane) => (best == null || lane.index > best.index ? lane : best),
      null
    );
    if (edge) return edge.index;
  }
  const core = lanes.filter((lane) => lane.aux == null);
  const lane = core[Math.floor(trafficRandom() * core.length)];
  return lane ? lane.index : 0;
}

function makeTrafficCar(
  model: TrafficCarModel,
  roadId: string,
  roadS: number,
  s: number | null,
  idx: number,
  lane: RoadLane | undefined,
  kind?: ScooterKind
): TrafficCar {
  const isMoto = isTrafficMoto(model.type);
  if (isMoto) {
    const bikeHex = pickMotoColor(trafficRandom());
    applyMotoColors(model, bikeHex, pickRiderPalette(trafficRandom(), bikeHex));
  }
  const crazy = rollCrazyDriver(model.type, trafficRandom());
  const crazyPhase = trafficRandom() * Math.PI * 2;
  const finalKind: ScooterKind | undefined = kind
    ? crazy
      ? 'aggressive'
      : kind === 'aggressive'
        ? 'basic'
        : kind
    : undefined;
  const baseSpeed = lane ? lane.speed : 60;
  let speedKmh =
    model.type === 'qute_traffic'
      ? QUTE_TRAFFIC_SPEED
      : isMoto
        ? trafficMotoSpeed(baseSpeed)
        : finalKind
          ? scooterSpeed(finalKind, baseSpeed)
          : baseSpeed;
  if (crazy) {
    speedKmh = finalKind
      ? Math.max(speedKmh, baseSpeed + crazySpeedBonus(model.type))
      : speedKmh + crazySpeedBonus(model.type);
  }
  return {
    model,
    roadId,
    roadS,
    s,
    laneIdx: idx,
    targetLaneIdx: idx,
    lateralOffset: lane ? lane.offset : 0,
    speedKmh,
    scooterKind: finalKind,
    scooterCutCooldown: 0,
    crazy,
    crazyPhase,
    crazyCutCooldown: 0,
    changingLane: false,
    wantsExit: trafficRandom() < EXIT_SHARE,
    heading: lane && lane.direction === 'against' ? Math.PI : 0,
    laneYaw: 0,
    flashReactTimer: 0,
    steerAngle: 0,
    nearMissAwarded: false,
    jumpedInCurrentJump: false,
    rampAir: false,
    rampVy: 0,
    rampHeight: 0,
    rampPitch: 0,
    oncoming: createOncomingState(),
    driver: createDriverState(model.driverSeat.x),
    startle: createStartle(),
    smokes: rollTrafficSmoke(model.type, trafficRandom()),
    smokeTimer: 0,
    active: true,
    retiring: false,
    repairQueued: false,
    motoCrash: null,
    motoLean: 0,
    motoLaneHold: 0,
  };
}

/** Новая машина на маршруте в точке одометра `s`. */
export function parkedTraffic(model: TrafficCarModel, s0: number): TrafficCar {
  // Не рождаться в другой машине: свободная полоса здесь, иначе чуть дальше.
  let s = s0;
  let at = G.roads.locate(s);
  // Заполненный съезд пропускаем: машина рождается дальше по маршруту, на шоссе за въездом.
  for (let k = 0; k < 15 && at.road.kind === 'ramp' && carsOn(at.road.id, model) >= RAMP_CARS; k++) {
    s += SPAWN_STEP_M;
    at = G.roads.locate(s);
  }
  // Не спавним машину за концом известной дороги (иначе moveAlongNetwork сразу скроет её и начнётся цикл переспавна).
  if (at.s > at.road.to - 4) {
    s -= at.s - (at.road.to - 4);
    at = G.roads.locate(s);
  }
  if (at.s < at.road.from + 4) {
    s += at.road.from + 4 - at.s;
    at = G.roads.locate(s);
  }
  let lanes = at.road.section(at.s).lanes;
  const kind = isTrafficScooter(model.type) ? pickScooterKind(trafficRandom()) : undefined;
  let idx = pickLane(lanes, model, kind);
  for (let attempt = 0; attempt < 6 && occupied(model, at.road.id, at.s, lanes[idx]); attempt++) {
    if (attempt % 2 === 0) {
      idx = pickLane(lanes, model, kind);
    } else {
      const nextS = s + SPAWN_GAP_M;
      const nextAt = G.roads.locate(nextS);
      if (nextAt.s > nextAt.road.to - 4) break;
      s = nextS;
      at = nextAt;
      lanes = at.road.section(at.s).lanes;
      idx = pickLane(lanes, model, kind);
    }
  }
  return makeTrafficCar(model, at.road.id, at.s, s, idx, lanes[idx], kind);
}

/**
 * Место на шоссе вне маршрута рядом с фокусом: кусок дороги, который видно, и s на нём.
 * Null, если такого шоссе сейчас нет.
 */
function offRouteSpot(): { road: Road; s: number } | null {
  const here = getRenderFocus();
  const spots: Array<{ road: Road; s: number }> = [];
  for (const piece of G.roads.offRoute()) {
    if (piece.road.kind !== 'highway') continue;
    const hit = piece.road.path.project(here.x, here.z);
    if (hit.dist > OFF_ROUTE_SPAWN_M) continue;
    // У дальнего края круга: машина въезжает в вид издалека, туман прячет её рождение.
    const reach = Math.sqrt(OFF_ROUTE_SPAWN_M ** 2 - hit.dist ** 2) * (0.85 + trafficRandom() * 0.15);
    const s = hit.s + (trafficRandom() < 0.5 ? -reach : reach);
    if (s < piece.from || s > piece.to) continue;
    spots.push({ road: piece.road, s });
  }
  return spots.length ? spots[Math.floor(trafficRandom() * spots.length)] : null;
}

/** Новая машина на дороге сети, которой нет на маршруте. */
function parkedOnRoad(model: TrafficCarModel, road: Road, roadS0: number): TrafficCar {
  // Как на маршруте: занято — другая полоса, потом сдвиг вдоль дороги.
  let roadS = roadS0;
  let lanes = road.section(roadS).lanes;
  const kind = isTrafficScooter(model.type) ? pickScooterKind(trafficRandom()) : undefined;
  let idx = pickLane(lanes, model, kind);
  for (let attempt = 0; attempt < 6 && occupied(model, road.id, roadS, lanes[idx]); attempt++) {
    if (attempt % 2 === 0) {
      idx = pickLane(lanes, model, kind);
    } else {
      roadS = Math.min(road.to - 1, roadS + SPAWN_GAP_M);
      lanes = road.section(roadS).lanes;
      idx = pickLane(lanes, model, kind);
    }
  }
  return makeTrafficCar(model, road.id, roadS, null, idx, lanes[idx], kind);
}

/**
 * Машина рождается заново: от прошлой не остаётся ни падения, ни дыма, ни мигалок.
 * Меш остаётся скрытым до ближайшего placeCar(), чтобы после recycle не мелькал «призрак» в старой точке.
 */
function rebirth(car: TrafficCar, fresh: TrafficCar): void {
  hide(car);
  Object.assign(car, fresh);
  car.model.root.visible = false;
}

/**
 * Машина заново рождается на маршруте в точке одометра `newS`.
 * `lat` — встать в полосу с этим смещением (пробка у ремонта); без него полоса случайная.
 */
export function resetTrafficVehicle(car: TrafficCar, newS: number, lat: number | null = null): void {
  rebirth(car, parkedTraffic(car.model, newS));
  if (lat == null) return;
  let best: RoadLane | null = null;
  for (const lane of lanesOf(car)) {
    if (lane.direction !== 'with' || lane.aux != null) continue;
    if (!best || Math.abs(lane.offset - lat) < Math.abs(best.offset - lat)) best = lane;
  }
  if (!best) return;
  car.laneIdx = best.index;
  car.targetLaneIdx = best.index;
  car.lateralOffset = best.offset;
  car.heading = 0;
}

/**
 * Машина уехала из вида и нужна снова: пополняет видимое шоссе вне маршрута, а если
 * там хватает машин или шоссе не видно — встаёт на маршрут впереди байка.
 */
export function respawnAhead(car: TrafficCar, newS: number): void {
  const off = G.trafficPool.filter((other) => other !== car && other.active && other.s == null).length;
  const spot = G.started && off < OFF_ROUTE_CARS ? offRouteSpot() : null;
  if (spot) rebirth(car, parkedOnRoad(car.model, spot.road, spot.s));
  else resetTrafficVehicle(car, newS);
}

export function hide(car: TrafficCar): void {
  resetMotoCrash(car);
  resetScooterCrash(car);
  releaseTrafficExhaust(car);
  car.active = false;
  car.retiring = false;
  car.ambulanceYield = false;
  car.motoLean = 0;
  car.motoLaneHold = 0;
  car.rampAir = false;
  car.rampVy = 0;
  car.rampHeight = 0;
  car.rampPitch = 0;
  car.jumpedInCurrentJump = false;
  car.model.alertSprite.visible = false;
  if (car.model.crazyVisual) car.model.crazyVisual.root.visible = false;
  car.crazy = false;
  car.crazyCutCooldown = 0;
  clearOncomingBlinker(car);
  resetOncomingState(car.oncoming);
  car.driver = createDriverState(car.model.driverSeat.x);
  car.startle = createStartle();
  clearHeadGlow(car);
  car.model.root.visible = false;
}

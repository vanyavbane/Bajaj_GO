/* =========================================================================
 * ТРАФИК: ГДЕ ПОЯВЛЯЕТСЯ МАШИНА
 * -------------------------------------------------------------------------
 * На маршруте — в точке одометра, в случайной полосе. Часть машин — на видимом
 * шоссе вне маршрута (шоссе B под мостом не пустое). У ремонта — в полосе ремонта.
 * ========================================================================= */
import { runStream } from '../engine/random.js';
import type { Road, RoadLane } from '../engine/road/road.js';
import { rollTrafficSmoke } from '../engine/traffic/exhaust.js';
import { isTrafficMoto, pickMotoColor, pickRiderPalette, trafficMotoSpeed } from '../engine/traffic/moto.js';
import { createOncomingState, resetOncomingState } from '../engine/traffic/oncoming.js';
import type { TrafficCar } from '../game-state.d.ts';
import { applyMotoColors } from '../models/vehicles/moto.js';
import { G } from '../state.js';
import { releaseTrafficExhaust } from './exhaust.js';
import { clearHeadGlow, clearOncomingBlinker } from './look.js';
import { resetMotoCrash } from './motoCrash.js';

/** Случайность подсистемы «traffic»: свой поток от зерна заезда. */
const trafficRandom = runStream('traffic');

export const QUTE_TRAFFIC_SPEED = 50;
/** Доля машин крайней правой попутной, которые уходят на съезд. */
const EXIT_SHARE = 0.18;
/** Дальше этого от байка машина вне маршрута пропадает и рождается впереди. */
export const OFF_ROUTE_KEEP_M = 420;
/** Доля новых машин на видимом шоссе вне маршрута: шоссе B под мостом не пустое. */
const OFF_ROUTE_SHARE = 0.25;
/** Машину вне маршрута ставят не дальше этого от байка. */
const OFF_ROUTE_SPAWN_M = 420;
/** Сколько машин держать на видимых шоссе вне маршрута. */
const OFF_ROUTE_CARS = 6;
let offRouteTimer = 0;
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
  if (!G.trafficPool) return 0;
  for (const other of G.trafficPool) if (other.active && other.model !== model && other.roadId === roadId) n++;
  return n;
}

/** В этой полосе дороги рядом с roadS уже есть другая машина. */
function occupied(model: TrafficCarModel, roadId: string, roadS: number, lane: RoadLane | undefined): boolean {
  if (!lane || !G.trafficPool) return false;
  for (const other of G.trafficPool) {
    if (!other.active || other.model === model || other.roadId !== roadId) continue;
    if (Math.abs(other.lateralOffset - lane.offset) > 1.6) continue;
    if (Math.abs(other.roadS - roadS) < SPAWN_GAP_M) return true;
  }
  return false;
}

/** Полосы дороги машины в её точке. */
export function lanesOf(car: TrafficCar): RoadLane[] {
  return G.roads.net.get(car.roadId).section(car.roadS).lanes;
}

function quteLane(lanes: readonly RoadLane[]): number {
  const forward = lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
  const pick = forward.length >= 2 ? forward[forward.length - 2] : forward[0];
  return pick ? pick.index : 0;
}

function pickLane(lanes: readonly RoadLane[], model: TrafficCarModel): number {
  if (model.type === 'qute_traffic') return quteLane(lanes);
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
  lane: RoadLane | undefined
): TrafficCar {
  const isMoto = isTrafficMoto(model.type);
  if (isMoto) {
    const bikeHex = pickMotoColor(trafficRandom());
    applyMotoColors(model, bikeHex, pickRiderPalette(trafficRandom(), bikeHex));
  }
  const baseSpeed = lane ? lane.speed : 60;
  return {
    model,
    roadId,
    roadS,
    s,
    laneIdx: idx,
    targetLaneIdx: idx,
    lateralOffset: lane ? lane.offset : 0,
    speedKmh: model.type === 'qute_traffic' ? QUTE_TRAFFIC_SPEED : isMoto ? trafficMotoSpeed(baseSpeed) : baseSpeed,
    changingLane: false,
    wantsExit: trafficRandom() < EXIT_SHARE,
    heading: lane && lane.direction === 'against' ? Math.PI : 0,
    laneYaw: 0,
    flashReactTimer: 0,
    steerAngle: 0,
    nearMissAwarded: false,
    jumpedInCurrentJump: false,
    oncoming: createOncomingState(),
    smokes: rollTrafficSmoke(model.type, trafficRandom()),
    smokeTimer: 0,
    active: true,
    retiring: false,
    repairQueued: false,
    motoCrash: null,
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
  let lanes = at.road.section(at.s).lanes;
  let idx = pickLane(lanes, model);
  for (let attempt = 0; attempt < 6 && occupied(model, at.road.id, at.s, lanes[idx]); attempt++) {
    if (attempt % 2 === 0) {
      idx = pickLane(lanes, model);
    } else {
      s += SPAWN_GAP_M;
      at = G.roads.locate(s);
      lanes = at.road.section(at.s).lanes;
      idx = pickLane(lanes, model);
    }
  }
  return makeTrafficCar(model, at.road.id, at.s, s, idx, lanes[idx]);
}

/**
 * Место на шоссе вне маршрута рядом с байком: кусок дороги, который видно, и s на нём.
 * Null, если такого шоссе сейчас нет.
 */
function offRouteSpot(): { road: Road; s: number } | null {
  if (!G.roads || !G.roads.net) return null;
  const here = G.roads.embed(G.playerS, G.laneOffset);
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
  let idx = pickLane(lanes, model);
  for (let attempt = 0; attempt < 6 && occupied(model, road.id, roadS, lanes[idx]); attempt++) {
    if (attempt % 2 === 0) {
      idx = pickLane(lanes, model);
    } else {
      roadS = Math.min(road.to - 1, roadS + SPAWN_GAP_M);
      lanes = road.section(roadS).lanes;
      idx = pickLane(lanes, model);
    }
  }
  return makeTrafficCar(model, road.id, roadS, null, idx, lanes[idx]);
}

/**
 * Раз в секунду: если на видимых шоссе вне маршрута машин меньше OFF_ROUTE_CARS,
 * самая дальняя машина маршрута переезжает туда. Так шоссе B заселено к подъезду к мосту.
 */
export function seedOffRoute(dt: number): void {
  offRouteTimer += dt;
  if (offRouteTimer < 1 || !G.started || G.ended) return;
  offRouteTimer = 0;
  const off = G.trafficPool.filter((car) => car.active && car.s == null).length;
  if (off >= OFF_ROUTE_CARS) return;
  let far: TrafficCar | null = null;
  let farDist = 200;
  for (const car of G.trafficPool) {
    if (!car.active || car.s == null || car.motoCrash) continue;
    const d = Math.abs(car.s - G.playerS);
    if (d > farDist) {
      far = car;
      farDist = d;
    }
  }
  const spot = far ? offRouteSpot() : null;
  if (!far || !spot) return;
  resetMotoCrash(far);
  releaseTrafficExhaust(far);
  Object.assign(far, parkedOnRoad(far.model, spot.road, spot.s));
  far.model.alertSprite.visible = false;
  far.model.root.visible = true;
}

/**
 * Машина заново рождается на маршруте в точке одометра `newS`.
 * `lat` — встать в полосу с этим смещением (пробка у ремонта); без него полоса случайная,
 * а часть машин уходит на видимое шоссе вне маршрута.
 */
export function resetTrafficVehicle(car: TrafficCar, newS: number, lat: number | null = null): void {
  resetMotoCrash(car);
  releaseTrafficExhaust(car);
  const spot = lat == null && G.started && trafficRandom() < OFF_ROUTE_SHARE ? offRouteSpot() : null;
  Object.assign(car, spot ? parkedOnRoad(car.model, spot.road, spot.s) : parkedTraffic(car.model, newS));
  if (lat != null && Number.isFinite(lat)) {
    const lanes = G.roads.net.get(car.roadId).section(car.roadS).lanes;
    let best: RoadLane | null = null;
    for (const lane of lanes) {
      if (lane.direction !== 'with' || lane.aux != null) continue;
      if (!best || Math.abs(lane.offset - lat) < Math.abs(best.offset - lat)) best = lane;
    }
    if (best) {
      car.laneIdx = best.index;
      car.targetLaneIdx = best.index;
      car.lateralOffset = best.offset;
      car.heading = 0;
    }
  }
  car.model.alertSprite.visible = false;
  car.ambulanceYield = false;
  clearOncomingBlinker(car);
  resetOncomingState(car.oncoming);
  clearHeadGlow(car);
  car.model.root.visible = true;
}

export function hide(car: TrafficCar): void {
  resetMotoCrash(car);
  releaseTrafficExhaust(car);
  car.active = false;
  car.retiring = false;
  clearOncomingBlinker(car);
  resetOncomingState(car.oncoming);
  clearHeadGlow(car);
  car.model.root.visible = false;
}

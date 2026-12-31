/* =========================================================================
 * 9. ТРАФИК
 * -------------------------------------------------------------------------
 * Машина едет по своей дороге сети: {roadId, roadS, lateralOffset}.
 * Стыки дорог она проходит так же, как байк, через сеть: из полосы
 * торможения — на съезд, в конце съезда — в разгонную полосу B, в конце
 * шоссе — на продолжение. Если маршрут байка впереди сменился, машина
 * не исчезает: она едет дальше по своей дороге, пока её видно.
 * car.s — одометр маршрута, если дорога машины на маршруте, иначе null.
 *
 *   fleet.ts   — пул машин и какие работают в каком биоме
 *   spawn.ts   — где появляется машина: маршрут, шоссе вне маршрута, ремонт
 *   drive.ts   — полоса, съезд, очередь у ремонта, разворот, сдвиг по сети
 *   contact.ts — встреча с байком: перелёт, ДТП, near miss
 *   cruise.ts  — обычная езда: скорость, обгон, стыки дорог
 *   knock.ts   — кувырок на обочину и лежание
 *   recycle.ts — возврат уехавших машин и состав по биому
 *   place.ts   — поза модели на дороге
 *   look.ts    — мигалка, LOD, колёса
 * ========================================================================= */
import { draftFromCar } from '../engine/ride/draft.js';
import { rampPitch, rampUnderBike, jumpLaunchVy, LAUNCH_MIN_KMH } from '../engine/ride/jump.js';
import { GRAVITY } from '../engine/ride/load.js';
import { TUNNEL_CEILING_Y } from '../engine/ride/rules.js';
import type { RoadLane } from '../engine/road/road.js';
import { stepDriverDoor } from '../engine/traffic/driver.js';
import { isTrafficMoto } from '../engine/traffic/moto.js';
import { isTrafficScooter } from '../engine/traffic/scooter.js';
import {
  beginOncomingManeuver,
  chooseOncomingLane,
  inFlashRange,
  inReactionRange,
  isKnockedOver,
  ONCOMING_PARAMS,
  rollOncoming,
  stepOncomingFlash,
} from '../engine/traffic/oncoming.js';
import { hazardLights } from '../engine/traffic/startle.js';
import { menuTrafficNudge } from '../engine/traffic/traffic.js';
import type { TrafficCar } from '../game-state.d.ts';
import { riderDirection } from '../loop/state.js';
import { G } from '../state.js';
import { getRenderFocus, lodDistanceTo } from '../render/focus.js';
import { rampsPool } from '../structures/index.js';
import { meetBike, meetFallenMoto } from './contact.js';
import { type Cruise, cruise, type TrafficFrame } from './cruise.js';
import { considerExit, considerMerge, holdForRepair, laneFree, settleCarLane } from './drive.js';
import { resetDriverEvents, updateDriverEvents } from './driverEvents.js';
import { initTrafficExhaust, updateTrafficExhaust } from './exhaust.js';
import { initTrafficHeadlights, updateTrafficHeadlights } from './headlights.js';
import { initTrafficWaterSpray, resetTrafficWaterSpray, updateTrafficWaterSpray } from './waterSpray.js';
import { activeMask, buildFleet } from './fleet.js';
import { stepKnockedOver } from './knock.js';
import {
  clearOncomingBlinker,
  poseDoor,
  setHeadGlow,
  setOncomingBlinker,
  showDetail,
  updateCrazyVisual,
} from './look.js';
import { stepMotoCrash } from './motoCrash.js';
import { placeCar } from './place.js';
import { keepForBiome } from './recycle.js';
import { stepScooterCrash } from './scooterRagdoll.js';
import { resetTrafficVehicle } from './spawn.js';
import { resetSpeech, updateSpeech } from './speech.js';
import { hide, lanesOf } from './spawn.js';

export let draftTarget = 0;

const flashersSet = new Set<TrafficCar>();
const flashersBuf: Array<{ car: TrafficCar; ahead: number }> = [];

function isTwoWheeler(type: string): boolean {
  return isTrafficMoto(type) || isTrafficScooter(type);
}

/** Ближайшие встречные, которым включено моргание в этом кадре (без покадровых аллокаций). */
function flashersOf(playerOnOncoming: boolean): ReadonlySet<TrafficCar> {
  flashersSet.clear();
  if (!playerOnOncoming) return flashersSet;
  flashersBuf.length = 0;
  for (let i = 0; i < G.trafficPool.length; i++) {
    const car = G.trafficPool[i];
    if (!car.active || car.s == null || car.motoCrash || car.scooterCrash || isKnockedOver(car.oncoming)) continue;
    if (Math.cos(car.heading) >= 0) continue;
    const ahead = car.s - G.playerS;
    if (!inFlashRange(ahead)) continue;
    flashersBuf.push({ car, ahead });
  }
  flashersBuf.sort((a, b) => a.ahead - b.ahead);
  const count = Math.min(flashersBuf.length, ONCOMING_PARAMS.maxFlashers);
  for (let i = 0; i < count; i++) flashersSet.add(flashersBuf[i].car);
  return flashersSet;
}

/** Один бросок 2% за жизнь машины, в момент входа в зону реакции: уйти от байка в сторону. */
function reactToWrongWay(car: TrafficCar, lanes: readonly RoadLane[], ahead: number): void {
  if (car.changingLane || car.oncoming.phase !== 'idle' || car.oncoming.rolled || !inReactionRange(ahead)) {
    return;
  }
  if (!rollOncoming(car.oncoming)) return;
  const alt = chooseOncomingLane(lanes, car.laneIdx, (candidate) => laneFree(car, candidate, lanes));
  const toLat = alt == null ? car.lateralOffset : (lanes[alt]?.offset ?? car.lateralOffset);
  beginOncomingManeuver(car.oncoming, alt, car.lateralOffset, toLat);
  if (alt == null) return;
  car.targetLaneIdx = alt;
  car.changingLane = true;
}

/** Слипстрим за попутной машиной на маршруте. */
function draftBehind(car: TrafficCar, odo: number, lat: number): number {
  const gapM = odo - car.model.halfLength - G.playerS;
  if (G.jumpState.airborne || gapM <= 0.5 || gapM >= 30) return 0;
  return draftFromCar(G.speed, {
    gapM,
    dLat: Math.abs(lat - G.laneOffset),
    halfWidth: car.model.halfWidth,
    roofHeight: car.model.roofHeight,
    oncoming: false,
  });
}

/** Кадр одной машины. Возвращает слипстрим, который она даёт байку. */

const TRAFFIC_RAMP = {
  CAR_LAUNCH_MUL: 0.32,
  HEAVY_LAUNCH_MUL: 0.08,
  MOTO_LAUNCH_MUL: 0.95,
  MOTO_MASS_FACTOR: 1.0,
  CAR_MASS_FACTOR: 1.1,
};

function isHeavyTraffic(type: string): boolean {
  return type === 'kamaz' || type === 'truck' || type === 'bus';
}

function trafficRampMul(car: TrafficCar): number {
  if (isTwoWheeler(car.model.type)) return TRAFFIC_RAMP.MOTO_LAUNCH_MUL;
  if (isHeavyTraffic(car.model.type)) return TRAFFIC_RAMP.HEAVY_LAUNCH_MUL;
  return TRAFFIC_RAMP.CAR_LAUNCH_MUL;
}

function trafficRampMass(car: TrafficCar): number {
  return isTwoWheeler(car.model.type) ? TRAFFIC_RAMP.MOTO_MASS_FACTOR : TRAFFIC_RAMP.CAR_MASS_FACTOR;
}

/** Упрощённый прыжок трафика на трамплине: взлёт по скорости, баллистика, потолок тоннеля и посадка. */
function stepTrafficRamp(car: TrafficCar, prevS: number | null, dt: number): void {
  const odo = car.s;
  if (odo == null || prevS == null) {
    car.rampAir = false;
    car.rampVy = 0;
    car.rampHeight = 0;
    car.rampPitch = 0;
    return;
  }

  const twoWheel = isTwoWheeler(car.model.type);
  if (car.rampAir) {
    car.rampVy -= GRAVITY * dt;
    car.rampHeight += car.rampVy * dt;
    if (G.roads.roof(odo) > 0.1) {
      const cap = Math.max(0, TUNNEL_CEILING_Y - car.model.roofHeight - 0.15);
      if (car.rampHeight > cap) {
        car.rampHeight = cap;
        if (car.rampVy > 0) car.rampVy = -car.rampVy * 0.25;
      }
    }
    const targetPitch = twoWheel ? Math.max(-0.18, Math.min(0.22, car.rampVy * 0.012)) : 0;
    car.rampPitch += (targetPitch - car.rampPitch) * Math.min(1, dt * (twoWheel ? 4 : 8));
    if (car.rampHeight <= 0) {
      car.rampAir = false;
      car.rampHeight = 0;
      car.rampVy = 0;
      car.rampPitch = 0;
    }
    return;
  }

  const lat = car.lateralOffset + car.oncoming.lateral + car.startle.lateral;
  let surface = 0;
  let launchPitch = 0;
  let launch = false;
  // Трамплины наклонены по ходу маршрута (+s): встречный поток и резкие телепорты не должны взлетать.
  const stepS = odo - prevS;
  if (stepS > 0 && stepS < 25) {
    for (const ramp of rampsPool) {
      if (!ramp.anchor || !ramp.mesh.visible) continue;
      // Переводим lat машины в систему дороги трамплина (критично рядом с развязками).
      const rampLat = G.roads.carry(lat, ramp.s, odo);
      const contact = rampUnderBike(odo, prevS, rampLat, ramp);
      if (!contact) continue;
      if (contact.height > surface) {
        surface = contact.height;
        launchPitch = rampPitch(ramp);
      }
      if (contact.launch && car.speedKmh > LAUNCH_MIN_KMH) {
        launch = true;
        launchPitch = rampPitch(ramp);
      }
    }
  }

  if (launch) {
    car.rampAir = true;
    car.rampHeight = surface + 0.05;
    car.rampVy = jumpLaunchVy(car.speedKmh, launchPitch, trafficRampMass(car)) * trafficRampMul(car);
    car.rampPitch = twoWheel ? launchPitch * 0.7 : launchPitch * 0.15;
    return;
  }

  const targetH = surface;
  const targetP = surface > 0.05 ? launchPitch * (twoWheel ? 0.6 : 0.2) : 0;
  const k = Math.min(1, dt * (targetH > car.rampHeight ? 10 : 14));
  car.rampHeight += (targetH - car.rampHeight) * k;
  car.rampPitch += (targetP - car.rampPitch) * Math.min(1, dt * 8);
  if (Math.abs(car.rampHeight) < 0.01 && Math.abs(car.rampPitch) < 0.01) {
    car.rampHeight = 0;
    car.rampPitch = 0;
  }
}
function stepCar(car: TrafficCar, frame: TrafficFrame): number {
  const { dt, now, menuDemo } = frame;
  stepDriverDoor(car.driver, dt);
  // Упавший мотоцикл трафика: ragdoll байка и райдера, столкновение считается отдельно.
  if (car.motoCrash) {
    if (stepMotoCrash(car, dt)) hide(car);
    else if (!menuDemo && !G.ended) meetFallenMoto(car, frame.playerHalfW);
    return 0;
  }
  // Упавший самокат трафика: ragdoll самоката и райдера, обычная логика полос выключена.
  if (car.scooterCrash) {
    if (stepScooterCrash(car, dt)) hide(car);
    return 0;
  }

  // Кувыркающуюся машину не трогает обычная логика полос: она уже вне потока.
  const frozen = isKnockedOver(car.oncoming);
  // Двухколёсные (мото и самокаты) не уступают дальнему свету игрока.
  if (isTwoWheeler(car.model.type) && car.flashReactTimer > 0) {
    car.flashReactTimer = 0;
    car.model.alertSprite.visible = false;
    if (car.changingLane) {
      car.changingLane = false;
      car.targetLaneIdx = car.laneIdx;
    }
  }
  const blinkerWasOn =
    car.oncoming.phase === 'maneuver' || hazardLights(car.startle) || (car.crazy && car.changingLane);
  const lanes = lanesOf(car);
  let squeezed = false;
  if (!frozen) {
    settleCarLane(car, lanes);
    considerExit(car, lanes);
    squeezed = considerMerge(car, lanes);
  }
  const facing = (!frozen && car.changingLane && lanes[car.targetLaneIdx]) || lanes[car.laneIdx];
  const flow: 1 | -1 = facing?.direction === 'against' ? -1 : 1;
  const oncoming = flow < 0;

  // Моргание — только визуал. Общий glow-материал не трогаем, меняем scale спрайтов.
  const ahead = car.s == null ? Infinity : car.s - G.playerS;
  const canFlash = oncoming && !frozen && frame.flashers.has(car) && inFlashRange(ahead);
  setHeadGlow(car, stepOncomingFlash(car.oncoming, dt, canFlash));
  if (frame.playerOnOncoming && oncoming) reactToWrongWay(car, lanes, ahead);

  const prevS = car.s;
  let went: Cruise | null;
  if (!frozen) went = cruise(car, lanes, flow, squeezed, frame);
  else went = stepKnockedOver(car, flow, dt) ? { move: 0, maneuverEnded: false, lanes } : null;
  if (!went) return 0;
  const tumbling = isKnockedOver(car.oncoming);
  if (!tumbling) stepTrafficRamp(car, prevS, dt);
  else {
    car.rampAir = false;
    car.rampVy = 0;
    car.rampHeight = 0;
    car.rampPitch = 0;
  }

  const blinkerOn = car.oncoming.phase === 'maneuver' || hazardLights(car.startle) || (car.crazy && car.changingLane);
  if (blinkerOn) setOncomingBlinker(car, true, now);
  else if ((went.maneuverEnded || blinkerWasOn) && car.flashReactTimer <= 0) clearOncomingBlinker(car);
  if (!tumbling) holdForRepair(car, oncoming, went.lanes);

  // Lat машины в кадре дороги байка: только так их можно сравнить.
  const odo = car.s;
  const lat =
    odo == null
      ? Number.NaN
      : G.roads.carry(car.lateralOffset + car.oncoming.lateral + car.startle.lateral, G.playerS, odo);
  if (odo != null && !tumbling) {
    const nudge = menuTrafficNudge(odo, lat, G.playerS, G.laneOffset, menuDemo);
    if (nudge != null) {
      const road = G.roads.net.get(car.roadId);
      const nextRoadS = car.roadS + (nudge - odo);
      if (nextRoadS < road.to - 2) {
        car.roadS = nextRoadS;
        car.s = nudge;
      }
    }
  }
  placeCar(car, flow, dt, now);

  const at = car.model.root.position;
  // Единая метрика LOD: минимум до фокуса (летящего райдера в ДТП) и до активной камеры.
  const dist = lodDistanceTo(at.x, at.z);
  showDetail(car, dist, went.move, flow, odo == null || oncoming || tumbling);
  poseDoor(car);
  updateCrazyVisual(car, now);

  // Столкновения и слипстрим — только с машинами на маршруте байка (2-колёсные не дают мешок).
  if (odo == null || menuDemo || G.ended) return 0;
  const draft = isTwoWheeler(car.model.type) || oncoming || tumbling ? 0 : draftBehind(car, odo, lat);
  meetBike(car, odo, lat, oncoming, frame.playerHalfW, dt);
  return draft;
}

function updateTraffic(dt: number, now: number, playerHalfW: number): void {
  const focus = getRenderFocus();
  const mask = activeMask[G.roads.dominant(focus.s + 240)] || activeMask[0];

  // Поведения не запускаются в меню, на паузе и в модальном окне.
  const playerOnOncoming = G.started && !G.ended && !G.paused && !G.uiModal && riderDirection() === 'against';
  const frame: TrafficFrame = {
    dt,
    now,
    playerHalfW,
    bikeX: focus.x,
    bikeZ: focus.z,
    focusS: focus.s,
    menuDemo: !G.started && !G.ended,
    playerOnOncoming,
    flashers: flashersOf(playerOnOncoming),
  };
  let best = 0;
  const pool = G.trafficPool;
  for (let i = 0; i < pool.length; i++) {
    const car = pool[i];
    if (keepForBiome(car, i, mask)) best = Math.max(best, stepCar(car, frame));
  }
  draftTarget = best;
  updateTrafficHeadlights();
}

export function initTraffic(): void {
  buildFleet();
  initTrafficExhaust();
  initTrafficWaterSpray();
  initTrafficHeadlights();
}

/** Полный сброс трафика и его эффектов (брызги, события, реплики, пул машин) на старте заезда. */
export function resetTraffic(): void {
  resetTrafficWaterSpray();
  resetDriverEvents();
  resetSpeech();
  // Сначала все машины с дороги: иначе проверка «место занято» при расстановке
  // видит машины, ещё стоящие там, где их оставило меню, и ломает детерминизм по seed.
  for (const car of G.trafficPool) car.active = false;
  for (let i = 0; i < G.trafficPool.length; i++) {
    resetTrafficVehicle(G.trafficPool[i], 38 + i * 24);
  }
}

/** Единый шаг кадра для всех подсистем трафика в правильном порядке. */
export function stepTrafficFrame(dt: number, now: number, playerHalfW: number): void {
  updateTraffic(dt, now, playerHalfW);
  updateTrafficWaterSpray(dt);
  updateDriverEvents(dt, playerHalfW);
  updateSpeech(dt);
  updateTrafficExhaust(dt, now);
}

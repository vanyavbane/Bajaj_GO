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
 *   look.ts    — мигалка, LOD, колёса
 * ========================================================================= */
import { runStream } from '../engine/random.js';
import { clamp } from '../engine/math.js';
import { worldMeters } from '../engine/ride/bike.js';
import { draftFromCar } from '../engine/ride/draft.js';
import { stepDriverDoor } from '../engine/traffic/driver.js';
import {
  isTrafficMoto,
  shouldMotoCrashIntoLeader,
  shouldMotoOvertake,
  stepMotoLean,
  trafficMotoSpeed,
} from '../engine/traffic/moto.js';
import {
  ONCOMING_PARAMS,
  beginOncomingManeuver,
  chooseOncomingLane,
  inFlashRange,
  inReactionRange,
  isKnockedOver,
  rollOncoming,
  stepOncomingDown,
  stepOncomingFlash,
  stepOncomingManeuver,
  stepOncomingTumble,
} from '../engine/traffic/oncoming.js';
import { hazardLights, startledSpeed, stepStartle } from '../engine/traffic/startle.js';
import { MIN_GAP_M, followSpeed, menuTrafficNudge, stepTrafficCar, trafficRecycle } from '../engine/traffic/traffic.js';
import type { RoadLane } from '../engine/road/road.js';
import type { TrafficCar } from '../game-state.d.ts';
import { riderDirection } from '../loop/state.js';
import { G } from '../state.js';
import { meetBike, meetFallenMoto } from './contact.js';
import {
  considerExit,
  considerMerge,
  faceTraffic,
  holdForRepair,
  laneFree,
  leaderOf,
  moveAlongNetwork,
  settleCarLane,
  tryMotoOvertake,
} from './drive.js';
import { initTrafficExhaust } from './exhaust.js';
import { activeMask, buildFleet } from './fleet.js';
import { blinkAlert, clearOncomingBlinker, poseDoor, setHeadGlow, setOncomingBlinker, showDetail } from './look.js';
import { stepMotoCrash, triggerMotoCrash } from './motoCrash.js';
import { OFF_ROUTE_KEEP_M, QUTE_TRAFFIC_SPEED, hide, lanesOf, respawnAhead } from './spawn.js';
import { placeOnNetwork } from '../road.js';

export let draftTarget = 0;

/** Случайность подсистемы «traffic»: свой поток от зерна заезда. */
const trafficRandom = runStream('traffic');

/** Вернувшаяся машина встаёт впереди байка, вне видимости: от AHEAD_M и ещё до AHEAD_SPREAD_M. */
const AHEAD_M = 230;
const AHEAD_SPREAD_M = 130;
/** Трение кузова о дорогу при кувырке: доля скорости за секунду и км/ч за секунду. */
const TUMBLE_DRAG = 1;
const TUMBLE_BRAKE_KMH = 14;

type Leader = NonNullable<ReturnType<typeof leaderOf>>;

/** Общее для всех машин в этом кадре. */
interface TrafficFrame {
  dt: number;
  now: number;
  playerHalfW: number;
  /** Место байка в мире. */
  bikeX: number;
  bikeZ: number;
  /** За главным меню: байк едет сам, столкновений нет. */
  menuDemo: boolean;
  /** Байк на встречке, игра не на паузе: встречные моргают и уходят в сторону. */
  playerOnOncoming: boolean;
  flashers: ReadonlySet<TrafficCar>;
}

/** Что машина сделала за шаг. */
interface Cruise {
  move: number;
  maneuverEnded: boolean;
  lanes: readonly RoadLane[];
}

/** Ближайшие встречные, которым включено моргание в этом кадре. */
function flashersOf(playerOnOncoming: boolean): Set<TrafficCar> {
  const chosen = new Set<TrafficCar>();
  if (!playerOnOncoming) return chosen;
  const found: Array<{ car: TrafficCar; ahead: number }> = [];
  for (const car of G.trafficPool) {
    if (!car.active || car.s == null || car.motoCrash || isKnockedOver(car.oncoming)) continue;
    const lane = lanesOf(car)[car.laneIdx];
    if (!lane || lane.direction !== 'against' || car.heading <= Math.PI / 2) continue;
    const ahead = car.s - G.playerS;
    if (!inFlashRange(ahead)) continue;
    found.push({ car, ahead });
  }
  found.sort((a, b) => a.ahead - b.ahead);
  for (const entry of found.slice(0, ONCOMING_PARAMS.maxFlashers)) chosen.add(entry.car);
  return chosen;
}

function distToBike(car: TrafficCar, frame: TrafficFrame): number {
  const at = G.roads.net.get(car.roadId).pose(car.roadS);
  return Math.hypot(at.x - frame.bikeX, at.z - frame.bikeZ);
}

/** Машина уехала из вида: возвращается впереди байка, а лишняя в этом биоме прячется. */
function recycle(car: TrafficCar, base: number, spread: number): void {
  if (car.retiring) hide(car);
  else respawnAhead(car, base + trafficRandom() * spread);
}

/** Машина с номером i в пуле нужна не всякому биому. false — в этом кадре её нет. */
function keepForBiome(car: TrafficCar, i: number, mask: Uint8Array): boolean {
  const net = G.roads.net;
  if (car.active && !net.has(car.roadId)) hide(car);
  const mix = car.active ? net.get(car.roadId).biome(car.roadS) : null;
  const wanted = ((mix && activeMask[mix.t < 0.5 ? mix.from : mix.to]) || mask)[i] === 1;
  // Машины пробки у ремонта держатся, даже если биом их больше не просит.
  if (wanted || car.repairQueued) {
    car.retiring = false;
    if (car.active) return true;
    // Машина возвращается в биом далеко впереди, вне видимости игрока.
    respawnAhead(car, G.playerS + AHEAD_M + trafficRandom() * AHEAD_SPREAD_M);
    return true;
  }
  if (!car.active) return false;
  // Лишняя доезжает и прячется, когда уйдёт из окна вокруг байка (recycle), а не на глазах.
  car.retiring = true;
  return true;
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

/**
 * Кувырок и лежание: обычное движение выключено, но машина остаётся активной
 * и твёрдой для столкновения с байком. false — машину убрали.
 */
function stepKnockedOver(car: TrafficCar, flow: 1 | -1, dt: number): boolean {
  const wasTumbling = car.oncoming.phase === 'tumble';
  // Кувыркаясь, машина скользит дальше по ходу и гасит скорость, а не встаёт на месте.
  if (wasTumbling && car.speedKmh > 0) {
    const road = G.roads.net.get(car.roadId);
    car.speedKmh = Math.max(0, car.speedKmh * Math.exp(-dt * TUMBLE_DRAG) - TUMBLE_BRAKE_KMH * dt);
    car.roadS = clamp(car.roadS + flow * worldMeters(car.speedKmh, dt), road.from + 1, road.to - 1);
    car.s = G.roads.odoOf(car.roadId, car.roadS);
  } else {
    car.speedKmh = 0;
  }
  stepOncomingTumble(car.oncoming, dt);
  if (wasTumbling && car.oncoming.phase === 'down' && car.oncoming.knocked) {
    // Приземлилась на обочине: переносим смещение в саму машину, чтобы
    // обычный трафик больше не считал её блокером полосы.
    car.lateralOffset += car.oncoming.lateral;
    car.oncoming.lateral = 0;
    car.changingLane = false;
    car.targetLaneIdx = car.laneIdx;
  }
  const over = car.oncoming.phase === 'down' && stepOncomingDown(car.oncoming, dt);
  // Сбитая скорой лежит, пока игрок не проедет мимо.
  const behind = car.oncoming.knocked && car.s != null && car.s < G.playerS - 220;
  if (over || behind) hide(car);
  return !over && !behind;
}

function laneSpeedOf(car: TrafficCar, lanes: readonly RoadLane[]): number {
  if (car.model.type === 'qute_traffic') return QUTE_TRAFFIC_SPEED;
  const lane = lanes[car.laneIdx];
  const speed = lane ? lane.speed : car.speedKmh;
  return isTrafficMoto(car.model.type) ? trafficMotoSpeed(speed) : speed;
}

/** Мотоцикл трафика въехал в машину впереди: байк и райдер падают. true — упал. */
function crashIntoLeader(car: TrafficCar, ahead: Leader, flow: 1 | -1, frame: TrafficFrame): boolean {
  if (frame.menuDemo || car.repairQueued || car.oncoming.phase !== 'idle') return false;
  if (!shouldMotoCrashIntoLeader(ahead.gap, car.speedKmh, ahead.car.speedKmh)) return false;
  if (distToBike(car, frame) >= 220) return false;
  const road = G.roads.net.get(car.roadId);
  placeOnNetwork(car.model.root, road, car.roadS, car.lateralOffset, 0, car.heading, 0, car.motoLean ?? 0);
  triggerMotoCrash(car, road, flow);
  return true;
}

/** Скорость: своя полоса, машина впереди, тесная разгонная полоса, скорая сзади, удар по машине. */
function adjustSpeed(car: TrafficCar, laneSpeed: number, ahead: Leader | null, squeezed: boolean, dt: number): void {
  let target = ahead ? followSpeed(laneSpeed, ahead.gap, ahead.car.speedKmh) : laneSpeed;
  // Разгонная полоса кончается, а справа занято: сбросить скорость и встать за соседом.
  if (squeezed) target = Math.min(target, laneSpeed * 0.6);
  // Скорая просит полосу, а соседняя занята: притормозить и пропустить.
  if (car.ambulanceYield && !car.changingLane) target = Math.min(target, Math.max(0, car.speedKmh - 8));
  // Удар по машине: водитель давит на тормоз резче обычного.
  const startled = car.startle.left > 0;
  if (startled) target = Math.min(target, startledSpeed(car.startle, laneSpeed));
  car.speedKmh += (target - car.speedKmh) * Math.min(1, dt * (startled && target < car.speedKmh ? 3.5 : 1.6));
  if (ahead && ahead.gap < MIN_GAP_M) car.speedKmh = Math.min(car.speedKmh, target);
}

/** Обычная езда: скорость, перестроение, стыки дорог. null — машины в этом кадре больше нет. */
function cruise(
  car: TrafficCar,
  lanes: readonly RoadLane[],
  flow: 1 | -1,
  squeezed: boolean,
  frame: TrafficFrame
): Cruise | null {
  const { dt, now } = frame;
  const laneSpeed = laneSpeedOf(car, lanes);
  // Дистанция до машины впереди в своей полосе: не догонять и не проезжать сквозь.
  const upright = (other: TrafficCar) => !isKnockedOver(other.oncoming) && !other.motoCrash;
  const ahead = leaderOf(car, flow, undefined, upright);

  if (isTrafficMoto(car.model.type)) {
    car.motoLaneHold = Math.max(0, car.motoLaneHold - dt);
    // Мотоцикл обгоняет медленную машину по соседней полосе, иначе тормозит.
    const free = !car.changingLane && !car.repairQueued && !car.ambulanceYield && car.motoLaneHold === 0;
    if (ahead && free && shouldMotoOvertake(ahead.gap, laneSpeed, ahead.car.speedKmh)) {
      tryMotoOvertake(car, flow, lanes, ahead.car.speedKmh, upright);
    }
    if (ahead && crashIntoLeader(car, ahead, flow, frame)) return null;
  }
  adjustSpeed(car, laneSpeed, ahead, squeezed, dt);
  stepStartle(car.startle, dt);

  const wasFlashing = car.flashReactTimer > 0;
  const step = stepTrafficCar(car, dt, lanes, flow);
  faceTraffic(car, flow, dt);
  car.lateralOffset = step.lateralOffset;
  car.steerAngle = step.steerAngle;
  car.laneIdx = step.laneIdx;
  car.changingLane = step.changingLane;
  car.flashReactTimer = step.flashReactTimer;
  if (!moveAlongNetwork(car, step.ds)) {
    hide(car);
    return null;
  }
  const lanesNow = lanesOf(car);
  if (car.laneIdx < 0) settleCarLane(car, lanesNow);
  car.s = G.roads.odoOf(car.roadId, car.roadS);
  if (wasFlashing) blinkAlert(car, now);

  // На маршруте — привычное окно вокруг байка. Вне маршрута — пока машину видно.
  if (car.s != null) {
    const away = trafficRecycle(car.s, G.playerS);
    if (away) {
      recycle(car, away.base, away.spread);
      return null;
    }
  } else if (distToBike(car, frame) > OFF_ROUTE_KEEP_M) {
    recycle(car, G.playerS + AHEAD_M, AHEAD_SPREAD_M);
    return null;
  }

  const end = stepOncomingManeuver(car.oncoming, dt, car.changingLane, frame.playerOnOncoming);
  if (end === 'tumble') car.speedKmh = Math.min(car.speedKmh, 24);
  return { move: step.move, maneuverEnded: end !== 'none', lanes: lanesNow };
}

/** Ставит модель на дорогу по состоянию машины. */
function placeCar(car: TrafficCar, flow: 1 | -1, dt: number): void {
  const road = G.roads.net.get(car.roadId);
  const steer = flow * car.steerAngle;
  const leans = isTrafficMoto(car.model.type) && !isKnockedOver(car.oncoming);
  if (leans) {
    const curvature = road.pose(car.roadS).curvature;
    car.motoLean = stepMotoLean(car.motoLean ?? 0, car.steerAngle, curvature, car.speedKmh, flow, dt);
  } else {
    car.motoLean = 0;
  }
  // Виляние после удара: нос смотрит вдоль пути, кузов кренится наружу, мотоцикл — внутрь.
  const { lateral, drift } = car.startle;
  const swayYaw = drift === 0 ? 0 : -flow * Math.atan2(drift, Math.max(6, worldMeters(car.speedKmh, 1)));
  const swayRoll = flow * lateral * (leans ? 0.5 : -0.12);
  placeOnNetwork(
    car.model.root,
    road,
    car.roadS,
    car.lateralOffset + car.oncoming.lateral + lateral,
    car.oncoming.height,
    car.heading + car.laneYaw - steer * 0.45 + swayYaw,
    car.oncoming.pitch,
    car.oncoming.roll + (leans ? car.motoLean : 0) + swayRoll
  );
  car.model.root.visible = true;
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
function stepCar(car: TrafficCar, frame: TrafficFrame): number {
  const { dt, now, menuDemo } = frame;
  stepDriverDoor(car.driver, dt);
  // Упавший мотоцикл трафика: ragdoll байка и райдера, столкновение считается отдельно.
  if (car.motoCrash) {
    if (stepMotoCrash(car, dt)) hide(car);
    else if (!menuDemo && !G.ended) meetFallenMoto(car, frame.playerHalfW);
    return 0;
  }

  // Кувыркающуюся машину не трогает обычная логика полос: она уже вне потока.
  const frozen = isKnockedOver(car.oncoming);
  // Мотоциклы трафика не уступают дальнему свету игрока.
  if (isTrafficMoto(car.model.type) && car.flashReactTimer > 0) {
    car.flashReactTimer = 0;
    car.model.alertSprite.visible = false;
    if (car.changingLane) {
      car.changingLane = false;
      car.targetLaneIdx = car.laneIdx;
    }
  }
  const signals = () => car.oncoming.phase === 'maneuver' || hazardLights(car.startle);
  const blinkerWasOn = signals();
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

  let went: Cruise | null = { move: 0, maneuverEnded: false, lanes };
  if (!frozen) went = cruise(car, lanes, flow, squeezed, frame);
  else if (!stepKnockedOver(car, flow, dt)) went = null;
  if (!went) return 0;

  if (signals()) setOncomingBlinker(car, true, now);
  else if ((went.maneuverEnded || blinkerWasOn) && car.flashReactTimer <= 0) clearOncomingBlinker(car);

  const tumbling = isKnockedOver(car.oncoming);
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
      car.roadS += nudge - odo;
      car.s = nudge;
    }
  }
  placeCar(car, flow, dt);

  const at = car.model.root.position;
  const dist = Math.hypot(at.x - frame.bikeX, at.z - frame.bikeZ);
  showDetail(car, dist, went.move, flow, odo == null || oncoming || tumbling);
  poseDoor(car);

  // Столкновения и слипстрим — только с машинами на маршруте байка.
  if (odo == null || menuDemo || G.ended) return 0;
  const draft = isTrafficMoto(car.model.type) || oncoming || tumbling ? 0 : draftBehind(car, odo, lat);
  meetBike(car, odo, lat, oncoming, frame.playerHalfW, dt);
  return draft;
}

export function updateTraffic(dt: number, now: number, playerHalfW: number): void {
  const mask = activeMask[G.roads.dominant(G.playerS + 240)] || activeMask[0];
  const bike = G.roads.embed(G.playerS, G.laneOffset);

  // Поведения не запускаются в меню, на паузе и в модальном окне.
  const playerOnOncoming = G.started && !G.ended && !G.paused && !G.uiModal && riderDirection() === 'against';
  const frame: TrafficFrame = {
    dt,
    now,
    playerHalfW,
    bikeX: bike.x,
    bikeZ: bike.z,
    menuDemo: !G.started && !G.ended,
    playerOnOncoming,
    flashers: flashersOf(playerOnOncoming),
  };
  let best = 0;
  G.trafficPool.forEach((car, i) => {
    if (keepForBiome(car, i, mask)) best = Math.max(best, stepCar(car, frame));
  });
  draftTarget = best;
}

export function initTraffic(): void {
  buildFleet();
  initTrafficExhaust();
}

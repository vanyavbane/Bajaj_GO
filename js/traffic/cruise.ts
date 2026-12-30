/** Обычная езда машины трафика: скорость за лидером, обгон, стыки дорог, уход из вида. */

import type { RoadLane } from '../engine/road/road.js';
import { CRAZY_PARAMS, crazySpeedBonus, crazyWantsCutIn, crazyWantsOvertake } from '../engine/traffic/crazy.js';
import {
  isTrafficMoto,
  MOTO_LANE_HOLD_S,
  shouldMotoCrashIntoLeader,
  shouldMotoOvertake,
  trafficMotoSpeed,
} from '../engine/traffic/moto.js';
import {
  isTrafficScooter,
  scooterSpeed,
  scooterWantsCutIn,
  SCOOTER_CUTIN_COOLDOWN_S,
  SCOOTER_LANE_HOLD_S,
} from '../engine/traffic/scooter.js';
import { isKnockedOver, stepOncomingManeuver } from '../engine/traffic/oncoming.js';
import { startledSpeed, stepStartle } from '../engine/traffic/startle.js';
import { followSpeed, MIN_GAP_M, stepTrafficCar, trafficRecycle } from '../engine/traffic/traffic.js';
import type { TrafficCar } from '../game-state.d.ts';
import { placeOnNetwork } from '../road.js';
import { G } from '../state.js';
import { faceTraffic, laneFree, leaderOf, moveAlongNetwork, settleCarLane, tryMotoOvertake } from './drive.js';
import { blinkAlert } from './look.js';
import { triggerMotoCrash } from './motoCrash.js';
import { recycle, returnAhead } from './recycle.js';
import { hide, lanesOf, OFF_ROUTE_KEEP_M, QUTE_TRAFFIC_SPEED } from './spawn.js';

/** Общее для всех машин в этом кадре. */
export interface TrafficFrame {
  dt: number;
  now: number;
  playerHalfW: number;
  /** Место фокуса рендера (райдер в ДТП, байк при езде) в мире и на одометре. */
  bikeX: number;
  bikeZ: number;
  focusS: number;
  /** За главным меню: байк едет сам, столкновений нет. */
  menuDemo: boolean;
  /** Байк на встречке, игра не на паузе: встречные моргают и уходят в сторону. */
  playerOnOncoming: boolean;
  flashers: ReadonlySet<TrafficCar>;
}

/** Что машина сделала за шаг. */
export interface Cruise {
  move: number;
  maneuverEnded: boolean;
  lanes: readonly RoadLane[];
}

type Leader = NonNullable<ReturnType<typeof leaderOf>>;

/** Живой участник потока: не кувыркается и не лежит после падения (мото/самокат). */
function isUpright(other: TrafficCar): boolean {
  return !isKnockedOver(other.oncoming) && !other.motoCrash && !other.scooterCrash;
}

function distToBike(car: TrafficCar, frame: TrafficFrame): number {
  const at = G.roads.net.get(car.roadId).pose(car.roadS);
  return Math.hypot(at.x - frame.bikeX, at.z - frame.bikeZ);
}

function targetSpeedForLane(car: TrafficCar, laneKmh: number): number {
  let base: number;
  if (car.model.type === 'qute_traffic') base = QUTE_TRAFFIC_SPEED;
  else if (isTrafficScooter(car.model.type)) base = scooterSpeed(car.scooterKind ?? 'basic', laneKmh);
  else if (isTrafficMoto(car.model.type)) base = trafficMotoSpeed(laneKmh);
  else base = laneKmh;
  if (!car.crazy) return base;
  return isTrafficScooter(car.model.type)
    ? Math.max(base, laneKmh + crazySpeedBonus(car.model.type))
    : base + crazySpeedBonus(car.model.type);
}

function laneSpeedOf(car: TrafficCar, lanes: readonly RoadLane[]): number {
  const lane = lanes[car.laneIdx];
  const speed = lane ? lane.speed : car.speedKmh;
  return targetSpeedForLane(car, speed);
}

/**
 * Неадекватный водитель любого типа транспорта режет игрока: когда он впереди
 * в читаемом окне и в соседней попутной полосе, резко уходит в полосу игрока.
 */
function stepCrazyCutIn(
  car: TrafficCar,
  lanes: readonly RoadLane[],
  flow: 1 | -1,
  frame: TrafficFrame,
  dt: number
): void {
  car.crazyCutCooldown = Math.max(0, car.crazyCutCooldown - dt);
  if (!car.crazy || flow < 0 || frame.menuDemo || car.changingLane || car.repairQueued || car.ambulanceYield) return;
  if (car.s == null) return;
  const aheadM = car.s - frame.focusS;
  if (!crazyWantsCutIn(aheadM, car.crazyCutCooldown)) return;
  let target: RoadLane | null = null;
  let bestDist = Infinity;
  for (const lane of lanes) {
    if (lane.direction !== 'with' || lane.aux != null) continue;
    const d = Math.abs(lane.offset - G.laneOffset);
    if (d < bestDist) {
      bestDist = d;
      target = lane;
    }
  }
  if (!target || target.index === car.laneIdx) return;
  if (!laneFree(car, target, lanes)) return;
  car.targetLaneIdx = target.index;
  car.changingLane = true;
  car.motoLaneHold = CRAZY_PARAMS.laneHoldS;
  car.crazyCutCooldown = CRAZY_PARAMS.cutInCooldownS;
}

/**
 * Агрессивный самокат режет игрока: игрок в окне SCOOTER_CUTIN_DIST и кулдаун
 * прошёл — самокат в соседней полосе резко съезжает перед ним. Кулдаун сбрасывается
 * после манёвра, чтобы перестроение читалось, а не спазило.
 */
function stepScooterCutIn(
  car: TrafficCar,
  lanes: readonly RoadLane[],
  flow: 1 | -1,
  frame: TrafficFrame,
  dt: number
): void {
  car.scooterCutCooldown = Math.max(0, (car.scooterCutCooldown ?? 0) - dt);
  if (car.scooterKind !== 'aggressive' || flow < 0 || car.changingLane) return;
  const dist = car.s == null ? distToBike(car, frame) : Math.abs(car.s - frame.focusS);
  if (!scooterWantsCutIn(dist, car.scooterCutCooldown ?? 0)) return;
  // Полоса байка: ближайшая к его смещению попутная.
  let target: RoadLane | null = null;
  let bestDist = Infinity;
  for (const lane of lanes) {
    if (lane.direction !== 'with' || lane.aux != null) continue;
    const d = Math.abs(lane.offset - G.laneOffset);
    if (d < bestDist) {
      bestDist = d;
      target = lane;
    }
  }
  if (!target || target.index === car.laneIdx) return;
  if (!laneFree(car, target, lanes)) return;
  car.targetLaneIdx = target.index;
  car.changingLane = true;
  car.motoLaneHold = SCOOTER_LANE_HOLD_S;
  car.scooterCutCooldown = SCOOTER_CUTIN_COOLDOWN_S;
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
export function cruise(
  car: TrafficCar,
  lanes: readonly RoadLane[],
  flow: 1 | -1,
  squeezed: boolean,
  frame: TrafficFrame
): Cruise | null {
  const { dt, now } = frame;
  const laneSpeed = laneSpeedOf(car, lanes);
  // Дистанция до машины впереди в своей полосе: не догонять и не проезжать сквозь.
  const ahead = leaderOf(car, flow, undefined, isUpright);

  const scooter = isTrafficScooter(car.model.type);
  const moto = isTrafficMoto(car.model.type);
  if (moto || scooter || car.crazy) {
    car.motoLaneHold = Math.max(0, car.motoLaneHold - dt);
    // Обгон медленной машины по соседней полосе («шашки» у неадекватов, обгоны у мото/самокатов).
    const free = !car.changingLane && !car.repairQueued && !car.ambulanceYield && car.motoLaneHold === 0;
    const wantsOvertake =
      ahead &&
      free &&
      (car.crazy
        ? crazyWantsOvertake(ahead.gap, laneSpeed, ahead.car.speedKmh)
        : shouldMotoOvertake(ahead.gap, laneSpeed, ahead.car.speedKmh));
    if (wantsOvertake && ahead) {
      const holdS = car.crazy ? CRAZY_PARAMS.laneHoldS : scooter ? SCOOTER_LANE_HOLD_S : MOTO_LANE_HOLD_S;
      tryMotoOvertake(
        car,
        flow,
        lanes,
        ahead.car.speedKmh,
        isUpright,
        (laneKmh: number) => targetSpeedForLane(car, laneKmh),
        holdS
      );
    }
    if (moto && ahead && crashIntoLeader(car, ahead, flow, frame)) return null;
    if (car.crazy) stepCrazyCutIn(car, lanes, flow, frame, dt);
    else if (scooter) stepScooterCutIn(car, lanes, flow, frame, dt);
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

  // На маршруте — окно вокруг фокуса (летящего райдера в ДТП или байка при езде).
  if (car.s != null) {
    const away = trafficRecycle(car.s, frame.focusS);
    if (away) {
      recycle(car, away.base, away.spread);
      return null;
    }
  } else if (distToBike(car, frame) > OFF_ROUTE_KEEP_M) {
    returnAhead(car);
    return null;
  }

  const end = stepOncomingManeuver(car.oncoming, dt, car.changingLane, frame.playerOnOncoming);
  if (end === 'tumble') car.speedKmh = Math.min(car.speedKmh, 24);
  return { move: step.move, maneuverEnded: end !== 'none', lanes: lanesNow };
}

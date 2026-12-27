/** Обычная езда машины трафика: скорость за лидером, обгон, стыки дорог, уход из вида. */

import type { RoadLane } from '../engine/road/road.js';
import {
  isTrafficMoto,
  shouldMotoCrashIntoLeader,
  shouldMotoOvertake,
  trafficMotoSpeed,
} from '../engine/traffic/moto.js';
import { isKnockedOver, stepOncomingManeuver } from '../engine/traffic/oncoming.js';
import { startledSpeed, stepStartle } from '../engine/traffic/startle.js';
import { followSpeed, MIN_GAP_M, stepTrafficCar, trafficRecycle } from '../engine/traffic/traffic.js';
import type { TrafficCar } from '../game-state.d.ts';
import { placeOnNetwork } from '../road.js';
import { G } from '../state.js';
import { faceTraffic, leaderOf, moveAlongNetwork, settleCarLane, tryMotoOvertake } from './drive.js';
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

function distToBike(car: TrafficCar, frame: TrafficFrame): number {
  const at = G.roads.net.get(car.roadId).pose(car.roadS);
  return Math.hypot(at.x - frame.bikeX, at.z - frame.bikeZ);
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

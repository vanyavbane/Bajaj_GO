/** Машины трафика: шаг по полосе и перестроение, переработка позади, уступить под дальним светом. */

import { worldMeters } from '../ride/bike.ts';
import { besideWithLane, type Lane } from '../road/lanes.ts';

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export interface TrafficMotion {
  laneIdx: number;
  targetLaneIdx: number;
  lateralOffset: number;
  s: number;
  speedKmh: number;
  changingLane: boolean;
  flashReactTimer: number;
  steerAngle: number;
}

export interface TrafficStep {
  s: number;
  lateralOffset: number;
  steerAngle: number;
  laneIdx: number;
  changingLane: boolean;
  flashReactTimer: number;
  move: number;
  oncoming: boolean;
}

/** Шаг чужой машины: ход, перестроение, затухание реакции на свет.
 *  flow задаёт направление явно. Без него его берёт полоса, на которой машина стоит. */
export function stepTrafficCar(
  car: TrafficMotion,
  dt: number,
  lanes: readonly Lane[],
  flow?: 1 | -1,
): TrafficStep {
  const here = lanes[car.laneIdx];
  const oncoming = flow == null ? here?.direction === 'against' : flow < 0;
  const move = worldMeters(car.speedKmh, dt);
  let lateralOffset = car.lateralOffset;
  let steerAngle = car.steerAngle;
  let laneIdx = car.laneIdx;
  let changingLane = car.changingLane;
  const flashReactTimer = car.flashReactTimer > 0 ? car.flashReactTimer - dt : car.flashReactTimer;

  if (changingLane) {
    const target = lanes[car.targetLaneIdx]?.offset ?? Number.NaN;
    const diff = target - lateralOffset;
    lateralOffset += Math.sign(diff) * Math.min(Math.abs(diff), 4.2 * dt);
    steerAngle = clamp(diff * 0.25, -0.35, 0.35);
    if (Math.abs(diff) < 0.06) {
      lateralOffset = target;
      laneIdx = car.targetLaneIdx;
      changingLane = false;
      steerAngle = 0;
    }
  } else {
    steerAngle *= 0.85;
  }

  return {
    s: car.s + (oncoming ? -move : move),
    lateralOffset,
    steerAngle,
    laneIdx,
    changingLane,
    flashReactTimer,
    move,
    oncoming,
  };
}

export interface TrafficRecycle {
  base: number;
  spread: number;
}

/** Куда вернуть машину, если она уехала из окна вокруг игрока. spread добивает случайный разброс. */
export function trafficRecycle(carS: number, playerS: number): TrafficRecycle | null {
  if (carS < playerS - 28) return { base: playerS + 230, spread: 90 };
  if (carS > playerS + 340) return { base: playerS + 190, spread: 80 };
  return null;
}

/** В меню демо-байк не должен врезаться в стоящий в той же точке трафик. */
export function menuTrafficNudge(carS: number, carLat: number, playerS: number, playerLat: number, menuDemo: boolean): number | null {
  if (!menuDemo) return null;
  if (Math.abs(carS - playerS) < 9 && Math.abs(carLat - playerLat) < 2.5) return playerS + 45;
  return null;
}

export interface YieldCar {
  laneIdx: number;
  changingLane: boolean;
  s: number;
  lateralOffset: number;
}

/** Полоса, в которую попутная машина уходит от дальнего света. null — не реагирует. */
export function highbeamYieldLane(
  car: YieldCar,
  playerS: number,
  playerLane: number,
  lanes: readonly Lane[],
  laneWidth: number,
): number | null {
  if (!Number.isFinite(laneWidth) || laneWidth <= 0) {
    throw new Error(`laneWidth должен прийти из биома машины, получено ${laneWidth}`);
  }
  const here = lanes[car.laneIdx];
  if (!here || here.direction !== 'with' || car.changingLane) return null;
  const distAhead = car.s - playerS;
  if (distAhead < 6 || distAhead > 60) return null;
  const limit = laneWidth * 0.5 + 0.15;
  if (Math.abs(car.lateralOffset - playerLane) >= limit) return null;
  return besideWithLane(lanes, here.index)?.index ?? null;
}

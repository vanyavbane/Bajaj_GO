/** Машины трафика: шаг по полосе и перестроение, переработка позади, уступить под дальним светом. */

import { clamp } from '../math.ts';
import { worldMeters } from '../ride/bike.ts';
import { besideWithLane, type Lane } from '../road/lanes.ts';
import { crazyLaneChangeSpeed } from './crazy.ts';

export interface TrafficMotion {
  laneIdx: number;
  targetLaneIdx: number;
  lateralOffset: number;
  speedKmh: number;
  changingLane: boolean;
  flashReactTimer: number;
  steerAngle: number;
  crazy?: boolean;
}

export interface TrafficStep {
  /** Сдвиг вдоль дороги, метры: у встречной отрицательный. */
  ds: number;
  lateralOffset: number;
  steerAngle: number;
  laneIdx: number;
  changingLane: boolean;
  flashReactTimer: number;
  move: number;
  oncoming: boolean;
}

/** Как быстро руль машины возвращается в ноль, 1/с. */
const STEER_RETURN = 9.75;

/** Шаг чужой машины: ход, перестроение, затухание реакции на свет.
 *  flow задаёт направление явно. Без него его берёт полоса, на которой машина стоит. */
export function stepTrafficCar(car: TrafficMotion, dt: number, lanes: readonly Lane[], flow?: 1 | -1): TrafficStep {
  const here = lanes.find((lane) => lane.index === car.laneIdx);
  const oncoming = flow == null ? here?.direction === 'against' : flow < 0;
  const move = worldMeters(car.speedKmh, dt);
  let lateralOffset = car.lateralOffset;
  // Руль сам возвращается в ноль, пока машина не перестраивается.
  let steerAngle = car.steerAngle * Math.exp(-dt * STEER_RETURN);
  let laneIdx = car.laneIdx;
  let changingLane = car.changingLane;
  const flashReactTimer = car.flashReactTimer > 0 ? car.flashReactTimer - dt : car.flashReactTimer;

  if (changingLane) {
    const targetLane = lanes.find((lane) => lane.index === car.targetLaneIdx);
    if (!targetLane) {
      changingLane = false;
    } else {
      const target = targetLane.offset;
      const diff = target - lateralOffset;
      const latSpeed = crazyLaneChangeSpeed(!!car.crazy);
      lateralOffset += Math.sign(diff) * Math.min(Math.abs(diff), latSpeed * dt);
      steerAngle = clamp(diff * 0.25, -0.35, 0.35);
      if (Math.abs(diff) < 0.06) {
        lateralOffset = target;
        laneIdx = car.targetLaneIdx;
        changingLane = false;
        steerAngle = 0;
      }
    }
  }

  return {
    ds: oncoming ? -move : move,
    lateralOffset,
    steerAngle,
    laneIdx,
    changingLane,
    flashReactTimer,
    move,
    oncoming,
  };
}

/** Ближе этого между бамперами машина впереди — тормозить сразу, метры. */
export const MIN_GAP_M = 4;
/** Желаемая дистанция сверх минимальной — столько секунд пути на скорости лидера. */
const HEADWAY_S = 0.8;
/** Дальше этого машина впереди не мешает, метры. */
export const FOLLOW_LOOK_M = 45;

/**
 * Скорость машины с учётом машины впереди в той же полосе.
 * `gap` — метры между бамперами (null — впереди свободно), `leaderSpeed` — км/ч лидера.
 * Своя полоса задаёт `ownTarget`; лидер его только ограничивает: на желаемой
 * дистанции — его скорость, ближе — медленнее, вплотную — почти стоп.
 * Без этого машины одной полосы проезжали друг сквозь друга.
 */
export function followSpeed(ownTarget: number, gap: number | null, leaderSpeed: number): number {
  if (gap == null || gap > FOLLOW_LOOK_M) return ownTarget;
  const want = MIN_GAP_M + worldMeters(Math.max(0, leaderSpeed), HEADWAY_S);
  if (gap >= want) {
    // Подтягивается к лидеру, но не быстрее своей полосы.
    const slack = (gap - want) / Math.max(1, FOLLOW_LOOK_M - want);
    return Math.min(ownTarget, leaderSpeed + (ownTarget - leaderSpeed) * Math.min(1, slack));
  }
  if (gap <= MIN_GAP_M) return Math.min(ownTarget, Math.max(0, leaderSpeed * 0.5));
  const t = (gap - MIN_GAP_M) / Math.max(0.01, want - MIN_GAP_M);
  return Math.min(ownTarget, Math.max(0, leaderSpeed * (0.5 + 0.5 * t)));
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
export function menuTrafficNudge(
  carS: number,
  carLat: number,
  playerS: number,
  playerLat: number,
  menuDemo: boolean
): number | null {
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
  lanes: readonly Lane[]
): number | null {
  const here = lanes.find((lane) => lane.index === car.laneIdx);
  if (!here || here.direction !== 'with' || car.changingLane) return null;
  const distAhead = car.s - playerS;
  if (distAhead < 6 || distAhead > 60) return null;
  const beside = besideWithLane(lanes, here.index);
  if (!beside) return null;
  // Байк в полосе машины: ближе половины ширины полосы.
  const limit = Math.abs(beside.offset - here.offset) * 0.5 + 0.15;
  if (Math.abs(car.lateralOffset - playerLane) >= limit) return null;
  return beside.index;
}

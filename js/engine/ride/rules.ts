/** Правила заезда без Three.js и без DOM. Новые механики берут числа отсюда. */

import type { LaneDirection } from '../road/lanes.ts';
import { blankStuntState, type StuntState } from './stunts.ts';

/** Светящаяся коробка на полосе. Меню открывается внутри неё только медленнее этого порога. */
export const EXIT_ENTER_SPEED = 50;
export const EXIT_ZONE_WIDTH = 4.8;
export const EXIT_ZONE_LENGTH = 5.4;
export const EXIT_ZONE_OFFSET = 12.5;

export function exitBoxCenter(exitS: number): number {
  return exitS - EXIT_ZONE_OFFSET;
}

/**
 * Отрезок fromS→toS пересёк коробку, и байк стоит в её ширине.
 * lane и targetLane — одна и та же единица. Игра передаёт мировые метры,
 * поэтому ширина совпадает с нарисованной коробкой.
 */
export function crossedExitBox(fromS: number, toS: number, lane: number, exitS: number, targetLane: number): boolean {
  const center = exitBoxCenter(exitS);
  const halfL = EXIT_ZONE_LENGTH * 0.5;
  const lo = Math.min(fromS, toS);
  const hi = Math.max(fromS, toS);
  const along = hi >= center - halfL && lo <= center + halfL;
  const across = Math.abs(lane - targetLane) <= EXIT_ZONE_WIDTH * 0.5;
  return along && across;
}

/** Бонус за встречку: заметный, но не удваивающий весь заработок. */
export function oncomingMultiplier(direction: LaneDirection): number {
  return direction === 'against' ? 1.3 : 1;
}

function comboDistanceMultiplier(comboCount: number): number {
  if (comboCount <= 0) return 1;
  return 1 + Math.min(comboCount, 5) * 0.2;
}

function overflyMultiplier(count: number): number {
  if (count >= 3) return 2;
  if (count === 2) return 1.5;
  return 1;
}

/** Прыжок с ровной посадкой дороже во столько раз. */
const CLEAN_JUMP = 1.25;

export function jumpBonus(count: number, jumpDist: number, softLanding: boolean, clean = false): number {
  const base = count * 25 * overflyMultiplier(count);
  const distBonus = Math.max(0, Math.floor((jumpDist - 12) / 10) * 10);
  let total = base + distBonus;
  if (clean) total = Math.round(total * CLEAN_JUMP);
  else if (softLanding && count > 0) total = Math.round(total * 1.05);
  return total;
}

export function distancePoints(speed: number, dt: number, direction: LaneDirection, comboCount: number): number {
  return ((speed * dt) / 6) * oncomingMultiplier(direction) * comboDistanceMultiplier(comboCount);
}

export const COMBO_WINDOW = 4;

export function nearMissPoints(comboCount: number, direction: LaneDirection): number {
  return 12 * comboCount * oncomingMultiplier(direction);
}

/** Контакт с потолком тоннеля на скорости выше этой — ДТП (конец заезда). */
export const TUNNEL_CEILING_CRASH_SPEED = 100;
/** Высота внутренней поверхности потолка тоннеля от дороги, м (см. decor/tunnel.ts). */
export const TUNNEL_CEILING_Y = 5.2;
/** Примерная высота верха байка/райдера над точкой контакта колёс, м. */
export const TUNNEL_RIDER_TOP_M = 2.0;

export function scrapeSpeed(speed: number, dt: number): number {
  return Math.max(0, speed - (22 + speed * 0.28) * dt);
}

interface BlankJump {
  airborne: boolean;
  height: number;
  vy: number;
  pitch: number;
  /** Вращение сальто, рад/с, и начал ли его игрок в этом прыжке. */
  spin: number;
  flipping: boolean;
  startS: number;
  carsJumped: number;
  liveBonus: number;
  wobbleTimer: number;
}

export interface RunTarget {
  speed: number;
  distance: number;
  score: number;
  playerS: number;
  laneOffset: number;
  lateralVelocity: number;
  steerVisual: number;
  slipDriftVel: number;
  accelPitchOffset: number;
  jumpState: BlankJump;
  stunt?: StuntState;
}

function blankJumpState(): BlankJump {
  return {
    airborne: false,
    height: 0,
    vy: 0,
    pitch: 0,
    spin: 0,
    flipping: false,
    startS: 0,
    carsJumped: 0,
    liveBonus: 0,
    wobbleTimer: 0,
  };
}

/** Обнуляет поля одного заезда. Полосу старта передают снаружи: это крайняя попутная. */
export function resetRun(target: RunTarget, startLane: number): void {
  target.speed = 0;
  target.distance = 0;
  target.score = 0;
  target.playerS = 0;
  target.laneOffset = startLane;
  target.lateralVelocity = 0;
  target.steerVisual = 0;
  target.slipDriftVel = 0;
  target.accelPitchOffset = 0;
  target.jumpState = blankJumpState();
  target.stunt = blankStuntState();
}

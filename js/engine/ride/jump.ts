/** Трамплин и прыжок байка. Без Three.js и DOM. */

import { clamp, lerp } from '../math.ts';
import { worldMeters } from './bike.ts';
import { GRAVITY } from './load.ts';

export interface RampDeck {
  s: number;
  length: number;
  width: number;
  height: number;
  lateralOffset: number;
}

export interface RampContact {
  progress: number;
  height: number;
  launch: boolean;
}

/** null, если байк не на трамплине. launch — нос дошёл до гребня или пересёк его за кадр. */
export function rampUnderBike(playerS: number, prevS: number, lane: number, ramp: RampDeck): RampContact | null {
  const halfL = ramp.length * 0.5;
  const dLat = Math.abs(lane - ramp.lateralOffset);
  if (dLat >= ramp.width * 0.5 + 0.35) return null;
  const from = Math.min(prevS, playerS);
  const to = Math.max(prevS, playerS);
  const start = ramp.s - halfL;
  const end = ramp.s + halfL;
  if (to < start || from > end) return null;
  const along = clamp(playerS - ramp.s, -halfL, halfL);
  const progress = (along + halfL) / ramp.length;
  const launchAt = start + ramp.length * 0.78;
  const onDeck = playerS >= start && playerS <= end;
  return {
    progress: onDeck ? progress : 1,
    height: (onDeck ? progress : 1) * ramp.height,
    launch: to >= launchAt && from <= end,
  };
}

/** Медленнее этого байк просто скатывается с настила, км/ч. */
export const LAUNCH_MIN_KMH = 20;

const LAUNCH = {
  /** Край настила подбрасывает чуть круче, чем он наклонён. */
  LIP: 1.1,
  /** Толчок разжавшейся подвески, м/с: тяжёлый байк она поднимает слабее. */
  POP_MS: 1.5,
  POP_FULL_KMH: 90,
  /** Быстрее этого вертикальную скорость съедает подвеска: проходит лишь такая доля. */
  SOFT_FROM_MS: 12,
  SOFT_SHARE: 0.45,
} as const;

/** Угол настила, рад. */
export const rampPitch = ({ height, length }: Pick<RampDeck, 'height' | 'length'>): number =>
  Math.atan2(height, length);

/** Вертикальная скорость на срезе, м/с: её задают скорость байка и угол трамплина. */
export function jumpLaunchVy(speedKmh: number, pitch: number, massFactor: number): number {
  const pop = LAUNCH.POP_MS * Math.min(1, speedKmh / LAUNCH.POP_FULL_KMH) * massFactor;
  const vy = worldMeters(speedKmh, 1) * Math.tan(pitch) * LAUNCH.LIP + pop;
  return vy <= LAUNCH.SOFT_FROM_MS ? vy : LAUNCH.SOFT_FROM_MS + (vy - LAUNCH.SOFT_FROM_MS) * LAUNCH.SOFT_SHARE;
}

export interface JumpMotion {
  /** Скорость и высота относительно дороги под байком. */
  vy: number;
  height: number;
  pitch: number;
  /** Скорость вращения, рад/с: >0 — назад. */
  spin: number;
}

export interface JumpStep extends JumpMotion {
  landed: boolean;
}

/** Наклон в обычном прыжке: нос идёт по дуге, газ его поднимает, тормоз опускает. */
const AIR_PITCH = {
  /** Нос смотрит по дуге: наклон на каждый м/с вертикальной скорости. */
  FOLLOW: 0.018,
  FOLLOW_MAX: 0.2,
  SPRING: 9,
  DAMPING: 5,
  /** Раскрученное или зажатое колесо крутит байк, рад/с². */
  TORQUE: 3.4,
} as const;

/** Полёт. `roadUp` — ускорение дороги вверх под байком (load.ts): над спуском лететь дольше, в подъём — короче. */
export function stepJump(jump: JumpMotion, dt: number, gas: boolean, brake: boolean, roadUp = 0): JumpStep {
  const vy = jump.vy - (GRAVITY + roadUp) * dt;
  const height = jump.height + vy * dt;
  const input = (gas ? 1 : 0) - (brake ? 1 : 0);
  const target = clamp(vy * AIR_PITCH.FOLLOW, -AIR_PITCH.FOLLOW_MAX, AIR_PITCH.FOLLOW_MAX);
  const turn = (target - jump.pitch) * AIR_PITCH.SPRING - jump.spin * AIR_PITCH.DAMPING + input * AIR_PITCH.TORQUE;
  const spin = jump.spin + turn * dt;
  return { vy, height, spin, pitch: jump.pitch + spin * dt, landed: height <= 0 };
}

export function stepGroundedPose(
  jump: Pick<JumpMotion, 'height' | 'pitch'>,
  dt: number,
  surfaceHeight: number,
  surfacePitch: number,
  accelPitch: number
): { height: number; pitch: number } {
  return {
    height: lerp(jump.height, surfaceHeight, dt * 18),
    pitch: lerp(jump.pitch, surfaceHeight > 0.05 ? surfacePitch : accelPitch, dt * 10),
  };
}

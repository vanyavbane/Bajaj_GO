/** Полёт с трамплина: сальто и посадка. Без Three.js и DOM. */

import { clamp } from '../math.ts';
import { type JumpMotion, stepJump } from './bike.ts';
import { HARD_LANDING_PITCH } from './rules.ts';

const FLIP = {
  /** Педаль раскручивает байк до этой скорости, рад/с, с таким ускорением, рад/с². */
  MAX_SPIN: 10.5,
  SPIN_UP: 50,
  /** Без педали вращение гаснет: отпускать надо заранее. */
  SPIN_DOWN: 24,
  /** Без педали почти ровный байк доводится до колёс сам: ближе этого угла, пружиной с затуханием. */
  ASSIST_RAD: 1.1,
  ASSIST: 60,
  ASSIST_DAMPING: 13,
  /** Посадка после вращения: ровная, мягкая, жёсткая; дальше — на голову. */
  PERFECT: 0.2,
  SOFT: 0.5,
  CRASH: 1.25,
  POINTS: 80,
  /** Ровная посадка дороже во столько раз. */
  PERFECT_BONUS: 1.5,
} as const;

export interface FlightMotion extends JumpMotion {
  /** Скорость вращения, рад/с: >0 — назад. */
  spin: number;
  /** Игрок начал сальто: дальше наклоном управляют педали. */
  flipping: boolean;
}

/** Угол от колёс вниз, −π…π: полный оборот — снова ноль. */
export function offWheels(pitch: number): number {
  return Math.atan2(Math.sin(pitch), Math.cos(pitch));
}

/** Полных оборотов сделано. */
export function flipsOf(pitch: number): number {
  return Math.round(Math.abs(pitch) / (Math.PI * 2));
}

/** `flip` — в этом шаге игрок попросил сальто: 1 назад, −1 вперёд. */
export function stepFlight(
  jump: FlightMotion,
  dt: number,
  gas: boolean,
  brake: boolean,
  flip: -1 | 0 | 1
): FlightMotion & { landed: boolean } {
  const flipping = jump.flipping || flip !== 0;
  const plain = stepJump(jump, dt, gas, brake);
  if (!flipping) return { ...plain, spin: 0, flipping };

  const input = (gas ? 1 : 0) - (brake ? 1 : 0);
  let { spin } = jump;
  if (input !== 0) {
    spin = clamp(spin + input * FLIP.SPIN_UP * dt, -FLIP.MAX_SPIN, FLIP.MAX_SPIN);
  } else {
    const off = offWheels(jump.pitch);
    if (Math.abs(off) < FLIP.ASSIST_RAD) spin -= (off * FLIP.ASSIST + spin * FLIP.ASSIST_DAMPING) * dt;
    else spin -= Math.sign(spin) * Math.min(Math.abs(spin), FLIP.SPIN_DOWN * dt);
  }
  return { ...plain, pitch: jump.pitch + spin * dt, spin, flipping };
}

export interface Landing {
  how: 'perfect' | 'soft' | 'hard' | 'crash';
  flips: number;
}

export function judgeLanding(pitch: number, flipping: boolean): Landing {
  const off = Math.abs(offWheels(pitch));
  if (!flipping) return { how: off > HARD_LANDING_PITCH ? 'hard' : 'soft', flips: 0 };
  const flips = flipsOf(pitch);
  if (off > FLIP.CRASH) return { how: 'crash', flips };
  if (off > FLIP.SOFT) return { how: 'hard', flips };
  return { how: off <= FLIP.PERFECT ? 'perfect' : 'soft', flips };
}

/** Второй оборот в одном прыжке дороже первого, третий — ещё дороже. */
export function flipBonus({ how, flips }: Landing): number {
  const base = (FLIP.POINTS * flips * (flips + 1)) / 2;
  if (how === 'crash') return 0;
  return Math.round(base * (how === 'perfect' ? FLIP.PERFECT_BONUS : how === 'hard' ? 0.5 : 1));
}

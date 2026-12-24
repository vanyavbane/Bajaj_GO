/** Полёт с трамплина: сальто и посадка. Без Three.js и DOM. */

import { clamp } from '../math.ts';
import { type JumpMotion, stepJump } from './jump.ts';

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
  flip: -1 | 0 | 1,
  roadUp = 0
): FlightMotion & { landed: boolean } {
  const flipping = jump.flipping || flip !== 0;
  const plain = stepJump(jump, dt, gas, brake, roadUp);
  if (!flipping) return { ...plain, flipping };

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

/** Посадка без сальто. */
const TOUCHDOWN = {
  /** Ровно: заднее колесо чуть раньше переднего. */
  CLEAN_FROM: 0.02,
  CLEAN_TO: 0.15,
  NOSE_HARD: -0.34,
  /** На заднее колесо прощается больше: его держит маятник. */
  TAIL_HARD: 0.45,
  /** Удар сильнее этого пробивает подвеску, м/с. Ровной посадке прощается больше. */
  HARD_MS: 17.5,
  CLEAN_ABSORB: 0.85,
} as const;

export interface Landing {
  how: 'perfect' | 'soft' | 'hard' | 'crash';
  flips: number;
}

/** `impact` — скорость навстречу дороге, м/с. */
export function judgeLanding(pitch: number, flipping: boolean, impact: number): Landing {
  const angle = offWheels(pitch);
  const off = Math.abs(angle);
  if (!flipping) {
    const clean = angle >= TOUCHDOWN.CLEAN_FROM && angle <= TOUCHDOWN.CLEAN_TO;
    const felt = impact * (clean ? TOUCHDOWN.CLEAN_ABSORB : 1);
    if (angle < TOUCHDOWN.NOSE_HARD || angle > TOUCHDOWN.TAIL_HARD || felt > TOUCHDOWN.HARD_MS)
      return { how: 'hard', flips: 0 };
    return { how: clean ? 'perfect' : 'soft', flips: 0 };
  }
  const flips = flipsOf(pitch);
  if (off > FLIP.CRASH) return { how: 'crash', flips };
  if (off > FLIP.SOFT || impact > TOUCHDOWN.HARD_MS) return { how: 'hard', flips };
  return { how: off <= FLIP.PERFECT ? 'perfect' : 'soft', flips };
}

/** Что посадка делает с байком дальше. */
export interface Touchdown {
  /** Доля скорости, которая остаётся. */
  keep: number;
  /** Столько секунд шины ещё ловят дорогу (load.ts). */
  settleS: number;
  wobbleS: number;
}

/** `sideways` — боковая скорость в момент касания, м/с: приземлиться боком — раскачать байк. */
export function touchdownOf({ how }: Landing, impact: number, sideways: number): Touchdown {
  const askew = clamp((Math.abs(sideways) - 9) * 0.09, 0, 0.4);
  if (how === 'hard' || how === 'crash') return { keep: 0.72, settleS: 0.6, wobbleS: 0.55 + askew };
  if (how === 'perfect') return { keep: 1, settleS: 0, wobbleS: askew };
  return {
    keep: 1 - clamp((impact - 8) * 0.008, 0, 0.08),
    settleS: clamp((impact - 5) * 0.035, 0, 0.35),
    wobbleS: askew,
  };
}

/** Второй оборот в одном прыжке дороже первого, третий — ещё дороже. */
export function flipBonus({ how, flips }: Landing): number {
  const base = (FLIP.POINTS * flips * (flips + 1)) / 2;
  if (how === 'crash') return 0;
  return Math.round(base * (how === 'perfect' ? FLIP.PERFECT_BONUS : how === 'hard' ? 0.5 : 1));
}

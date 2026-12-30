/**
 * Каличность водителя при падении. Без Three.js и DOM.
 *
 * После любого падения гонщик летит и бьётся 3 секунды (EVAL_WINDOW_S).
 * Стартовый удар зависит от скорости, дальнейшие удары о дорогу, отбойник и
 * машины, скольжение по асфальту и кувырки докручивают каличность до 0…100%.
 * Если за 3 секунды максимум (100%) не набран — можно вызвать скорую и
 * продолжить путь. Если размотало в 100% — только заново или в меню.
 */
import { clamp } from '../math.ts';

export const INJURY = {
  /** Время полёта, за которое считается каличность водителя, с. */
  EVAL_WINDOW_S: 3.0,
  /** Порог максимума: на 100% скорая уже не спасает. */
  MAX: 100,
  /** Минимальная сила удара, м/с, которая добавляет каличность. */
  IMPACT_THRESHOLD_MS: 2.2,
  /** Минимальная скорость скольжения по земле, м/с, которая стирает гонщика. */
  SLIDE_THRESHOLD_MS: 4.0,
  /** Минимальная угловая скорость кувырка, рад/с, которая добавляет урон. */
  SPIN_THRESHOLD_RAD_S: 5.0,
} as const;

export interface InjurySample {
  dt: number;
  /** Самый сильный удар тела за кадр, м/с. */
  impact: number;
  /** Ударила ли в этом кадре проезжающая машина. */
  hitByCar: boolean;
  grounded: boolean;
  /** Горизонтальная скорость тела, м/с. */
  speedMs: number;
  /** Модуль угловой скорости кувырка, рад/с. */
  spinRadS: number;
}

/** Стартовая каличность от самого столкновения (8…95%): 100% добирается уже в полёте/ударах. */
export function initialInjury(impactSpeedKmh: number): number {
  const speed = Math.max(0, Number.isFinite(impactSpeedKmh) ? impactSpeedKmh : 0);
  const raw = 8 + speed * 0.24 + (speed / 140) ** 2 * 22;
  return clamp(raw, 8, 95);
}

/** Прирост каличности за один кадр полёта рэгдолла. */
export function stepInjury(prev: number, sample: InjurySample): number {
  if (prev >= INJURY.MAX) return INJURY.MAX;
  const dt = Math.max(0, sample.dt);
  let delta = 0;

  if (sample.impact > INJURY.IMPACT_THRESHOLD_MS) {
    const excess = sample.impact - INJURY.IMPACT_THRESHOLD_MS;
    delta += excess * 3.8;
    if (sample.hitByCar) {
      delta += 26 + sample.impact * 2.2;
    }
  } else if (sample.hitByCar) {
    delta += 24;
  }

  if (sample.grounded && sample.speedMs > INJURY.SLIDE_THRESHOLD_MS) {
    delta += (sample.speedMs - INJURY.SLIDE_THRESHOLD_MS) * 1.1 * dt;
  }

  if (sample.spinRadS > INJURY.SPIN_THRESHOLD_RAD_S) {
    delta += (sample.spinRadS - INJURY.SPIN_THRESHOLD_RAD_S) * 0.7 * dt;
  }

  return clamp(prev + delta, 0, INJURY.MAX);
}

/** Можно ли вызвать скорую и продолжить путь после 3 секунд падения. */
export function canCallAmbulance(injury: number): boolean {
  return injury < INJURY.MAX;
}

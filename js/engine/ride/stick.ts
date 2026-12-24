/* =========================================================================
 * ДЖОЙСТИК: СДВИГ ПАЛЬЦА → РУЛЬ И ПЕДАЛЬ
 * -------------------------------------------------------------------------
 * Чистая функция: ни DOM, ни состояния. Пороги и кривую руля правят здесь.
 * ========================================================================= */
import { clamp } from '../math.ts';

export type StickPedal = 'idle' | 'gas' | 'brake';

export interface StickReading {
  /** Куда нарисовать ручку, пиксели от центра. */
  knobX: number;
  knobY: number;
  /** −1…1. */
  steer: number;
  pedal: StickPedal;
}

const RADIUS_PX = 50;
/** Небольшая мёртвая зона руля — точность по прямой без дрожи. */
const STEER_DEAD = 0.06;

/** С какой доли хода вверх — газ, вниз — тормоз. */
const PEDALS = {
  /** Широкий сектор газа, чтобы руление не обрывало разгон. */
  manual: { gas: 0.18, brake: 0.34 },
  /** Байк едет сам: вверх — это уже вилли, случайно не задеть. */
  autoGas: { gas: 0.4, brake: 0.28 },
} as const;

/** Мягко в центре, резко у края. */
function shapeSteer(raw: number): number {
  const abs = Math.abs(raw);
  if (abs < STEER_DEAD) return 0;
  const t = clamp((abs - STEER_DEAD) / (1 - STEER_DEAD), 0, 1);
  return Math.sign(raw) * (0.45 * t + 0.55 * t * t);
}

/** `dx`, `dy` — сдвиг пальца от центра стика, пиксели; вниз — плюс. */
export function readStick(dx: number, dy: number, autoGas: boolean): StickReading {
  const scale = Math.min(1, RADIUS_PX / (Math.hypot(dx, dy) || 1));
  const knobX = dx * scale;
  const knobY = dy * scale;
  const from = autoGas ? PEDALS.autoGas : PEDALS.manual;
  const down = knobY / RADIUS_PX;
  const pedal = down > from.brake ? 'brake' : down < -from.gas ? 'gas' : 'idle';
  return { knobX, knobY, steer: shapeSteer(knobX / RADIUS_PX), pedal };
}

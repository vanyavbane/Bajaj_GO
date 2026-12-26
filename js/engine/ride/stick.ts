/* =========================================================================
 * ДЖОЙСТИК: СДВИГ ПАЛЬЦА → РУЛЬ И ПЕДАЛЬ
 * -------------------------------------------------------------------------
 * Чистая функция: ни DOM, ни состояния. Пороги и кривую руля правят здесь.
 * ========================================================================= */
import { clamp } from '../math.ts';

export type StickPedal = 'idle' | 'gas' | 'brake';

/** Рывок стика до упора: им просят трюк. `aside` — палец ушёл вбок: это руль, начатый жест отменяется. */
export type StickPush = 'none' | 'up' | 'down' | 'aside';

export interface StickReading {
  /** Куда нарисовать ручку, пиксели от центра. */
  knobX: number;
  knobY: number;
  /** −1…1. */
  steer: number;
  pedal: StickPedal;
  push: StickPush;
}

/** Небольшая мёртвая зона руля — точность по прямой без дрожи. */
const STEER_DEAD = 0.06;

/** С какой доли хода вверх — газ, вниз — тормоз. */
const PEDALS = {
  /** Широкий сектор газа, чтобы руление не обрывало разгон. */
  manual: { gas: 0.18, brake: 0.34 },
  /** Байк едет сам: вверх только держит вилли и подгазовывает. */
  autoGas: { gas: 0.4, brake: 0.28 },
} as const;

/** Рывок: почти до упора и почти отвесно. Кончается, когда палец вернулся к центру. */
const PUSH = { from: 0.75, until: 0.45, maxSideShare: 0.5, aside: 0.5 } as const;

function readPush(x: number, down: number, prev: StickPush): StickPush {
  const reach = Math.abs(down);
  const side = down < 0 ? 'up' : 'down';
  if (prev === side && reach > PUSH.until) return side;
  if (reach >= PUSH.from && Math.abs(x) <= reach * PUSH.maxSideShare) return side;
  return Math.abs(x) > PUSH.aside ? 'aside' : 'none';
}

/** Линейный руль после небольшой мёртвой зоны (нелинейность задаётся единым коэффициентом в steer.ts). */
function shapeSteer(raw: number): number {
  const abs = Math.abs(raw);
  if (abs < STEER_DEAD) return 0;
  const t = clamp((abs - STEER_DEAD) / (1 - STEER_DEAD), 0, 1);
  return Math.sign(raw) * t;
}

/**
 * `dx`, `dy` — сдвиг пальца от центра стика, пиксели; вниз — плюс. `reach` — ход до упора, пиксели.
 * `prevPush` — рывок прошлого чтения.
 */
export function readStick(
  dx: number,
  dy: number,
  reach: number,
  autoGas: boolean,
  prevPush: StickPush = 'none'
): StickReading {
  const scale = Math.min(1, reach / (Math.hypot(dx, dy) || 1));
  const knobX = dx * scale;
  const knobY = dy * scale;
  const from = autoGas ? PEDALS.autoGas : PEDALS.manual;
  const down = knobY / reach;
  const pedal = down > from.brake ? 'brake' : down < -from.gas ? 'gas' : 'idle';
  const push = readPush(knobX / reach, down, prevPush);
  return { knobX, knobY, steer: shapeSteer(knobX / reach), pedal, push };
}

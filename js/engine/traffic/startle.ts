/** Водитель дёрнулся от удара: тормозит и виляет в своей полосе. Без Three.js и DOM. */

/** Сколько длится испуг, с. */
const STARTLE_S = 2.4;
/** Самый сильный занос от оси полосы, м: машина остаётся в своей полосе. */
const SWAY_M = 0.55;
/** Частота виляния, рад/с. */
const SWAY_RATE = 5.2;
/** Самый сильный испуг оставляет такую долю скорости полосы. */
const BRAKE_FLOOR = 0.25;
/** Медленнее этого машина почти не виляет, км/ч. */
const SWAY_FULL_KMH = 40;
/** С такой силы удара водитель включает аварийку. */
const HAZARD_FROM = 0.5;

export interface StartleState {
  /** Сколько ещё длится испуг, с. */
  left: number;
  /** 0 — ничего, 1 — самый сильный. */
  strength: number;
  /** Размах виляния со знаком первого рывка, м. */
  sway: number;
  /** Сдвиг кузова от полосы, м (вправо от дороги — плюс), и его скорость, м/с. */
  lateral: number;
  drift: number;
}

export function createStartle(): StartleState {
  return { left: 0, strength: 0, sway: 0, lateral: 0, drift: 0 };
}

/** Удар: `dir` — куда машину дёрнуло поперёк дороги. Слабый удар сильного испуга не перебивает. */
export function startle(state: StartleState, strength: number, dir: 1 | -1, speedKmh: number): void {
  if (!(strength > 0) || (state.left > 0 && strength <= state.strength)) return;
  // Новый удар посреди виляния начал бы его с нуля, и кузов прыгнул бы: виляние остаётся прежним.
  const swaying = state.left > 0;
  state.strength = Math.min(1, strength);
  if (swaying) return;
  state.left = STARTLE_S;
  state.sway = dir * SWAY_M * state.strength * Math.min(1, Math.max(0, speedKmh) / SWAY_FULL_KMH);
}

export function stepStartle(state: StartleState, dt: number): void {
  if (state.left <= 0) return;
  state.left = Math.max(0, state.left - dt);
  const was = state.lateral;
  const fade = state.left / STARTLE_S;
  state.lateral = state.sway * Math.sin((STARTLE_S - state.left) * SWAY_RATE) * fade * fade;
  state.drift = dt > 0 ? (state.lateral - was) / dt : 0;
  if (state.left === 0) Object.assign(state, createStartle());
}

/** Скорость, до которой испуганный водитель тормозит. Отпускает тормоз постепенно. */
export function startledSpeed(state: Readonly<StartleState>, laneKmh: number): number {
  if (state.left <= 0) return laneKmh;
  const press = state.strength * Math.min(1, (state.left / STARTLE_S) * 1.6);
  return laneKmh * (1 - (1 - BRAKE_FLOOR) * press);
}

export function hazardLights(state: Readonly<StartleState>): boolean {
  return state.left > 0 && state.strength >= HAZARD_FROM;
}

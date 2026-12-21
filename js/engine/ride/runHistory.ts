/**
 * История заезда для графиков окна смерти: значения счётчиков через равные
 * промежутки. Точек не больше MAX_POINTS: длинный заезд прореживается вдвое.
 */
const MAX_POINTS = 64;
const FIRST_STEP_S = 0.5;

export interface RunCounters {
  distanceKm: number;
  jumps: number;
  combos: number;
  chirks: number;
}

export interface RunHistory {
  /** Секунды заезда (без пауз). */
  time: number;
  stepS: number;
  /** Точка i снята на секунде i × stepS. */
  points: RunCounters[];
}

const ZERO: RunCounters = { distanceKm: 0, jumps: 0, combos: 0, chirks: 0 };

export function createHistory(): RunHistory {
  return { time: 0, stepS: FIRST_STEP_S, points: [{ ...ZERO }] };
}

export function recordHistory(history: RunHistory, dt: number, now: RunCounters): void {
  history.time += dt;
  while (history.time >= history.points.length * history.stepS) {
    history.points.push({ ...now });
    if (history.points.length > MAX_POINTS) {
      history.points = history.points.filter((_, i) => i % 2 === 0);
      history.stepS *= 2;
    }
  }
}

/** Точки вместе с последним мгновением заезда. */
export function finishHistory(history: RunHistory, now: RunCounters): RunCounters[] {
  return [...history.points, { ...now }];
}

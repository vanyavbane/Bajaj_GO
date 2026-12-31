/* =========================================================================
 * УПРАВЛЕНИЕ: СОСТОЯНИЕ
 * -------------------------------------------------------------------------
 * Датчик наклона и экранный стик. Пишет controls/, читает кадр.
 * Модуль без импортов кода: его можно подключать откуда угодно без циклов.
 * ========================================================================= */
import { STEER_NONLINEAR_DEFAULT } from '../engine/ride/steer.js';
import type { StickPush } from '../engine/ride/stick.js';
import type { TiltCalibration } from '../engine/save/schemas.js';

/** Датчик наклона: доступность, настройки, калибровка, сглаженное значение. */
export interface TiltState {
  available: boolean;
  /** Последнее сырое событие deviceorientation. */
  raw: { beta: number; gamma: number; alpha: number };
  sensitivity: number;
  invert: boolean;
  /** null — нуля ещё нет: руль стоит прямо, пока датчик не соберёт показания. */
  calibration: TiltCalibration | null;
  smoothed: number;
  /** Текущая ориентация экрана (0/90/180/270) и выбранная по ней ось наклона. */
  orientationAngle: number;
  axis: 'beta' | 'gamma';
  gotEvent: boolean;
  eventCount: number;
  lastEventAt: number;
  active: boolean;
  startedAt: number;
  calibrating: boolean;
  calibrationAutoStop: boolean;
  calibrationSamples: { beta: number; gamma: number }[];
}

export const tilt: TiltState = {
  available: false,
  raw: { beta: 0, gamma: 0, alpha: 0 },
  sensitivity: 1,
  invert: false,
  calibration: null,
  smoothed: 0,
  orientationAngle: 0,
  axis: 'gamma',
  gotEvent: false,
  eventCount: 0,
  lastEventAt: 0,
  active: false,
  startedAt: 0,
  calibrating: false,
  calibrationAutoStop: false,
  calibrationSamples: [],
};

/** Что показать в настройках управления: почему наклон не включился. */
export let controlNotice = '';

export function setControlNotice(text: string): void {
  controlNotice = text;
}

/** Экранный стик и свайп. Газ и тормоз стика лежат в G.keys: их держит источник 'stick' (held.ts). */
export interface StickState {
  /** −1…1, горизонталь джойстика. */
  steer: number;
  /** Рывок до упора: просьба о трюке. */
  push: StickPush;
  /** Палец на стике. Пока его нет, рулят клавиши. */
  held: boolean;
  /** Идёт ли свайп-руление на #view (перебивает наклон). */
  swipeActive: boolean;
  /** Активный pointerId на джойстике; null — джойстик отпущен. */
  pointerId: number | null;
}

export const stick: StickState = {
  steer: 0,
  push: 'none',
  held: false,
  swipeActive: false,
  pointerId: null,
};

/** Помощники управления: автогаз и коэффициент нелинейности руля (1.0 — линейный). */
export const assist = {
  autoGas: false,
  steerNonlinear: STEER_NONLINEAR_DEFAULT,
};

/** Удерживается ли клавиша физического «пихания» мотика (Shift). */
export const pump = {
  held: false,
};

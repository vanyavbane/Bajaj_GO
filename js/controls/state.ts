/* =========================================================================
 * УПРАВЛЕНИЕ: СОСТОЯНИЕ
 * -------------------------------------------------------------------------
 * Датчик наклона и экранный стик. Пишет controls/, читает кадр.
 * Модуль без импортов кода: его можно подключать откуда угодно без циклов.
 * ========================================================================= */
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

/** Экранный стик и свайп: руль, газ, тормоз, удержание. */
export interface StickState {
  /** −1…1, горизонталь джойстика. */
  steer: number;
  gas: boolean;
  brake: boolean;
  /** Палец на стике. Пока его нет, рулят клавиши. */
  held: boolean;
  /** Идёт ли свайп-руление на #view (перебивает наклон). */
  swipeActive: boolean;
  /** Активный pointerId на джойстике; null — джойстик отпущен. */
  pointerId: number | null;
}

export const stick: StickState = {
  steer: 0,
  gas: false,
  brake: false,
  held: false,
  swipeActive: false,
  pointerId: null,
};

export function placeStickKnob(x: number, y: number): void {
  const knob = document.getElementById('stick-knob');
  if (knob) knob.style.transform = `translate(${x}px, ${y}px)`;
}

/** Отпустить джойстик: руль в центр, газ и тормоз сняты. */
export function releaseStick(): void {
  stick.pointerId = null;
  stick.steer = 0;
  stick.gas = false;
  stick.brake = false;
  stick.held = false;
  placeStickKnob(0, 0);
}

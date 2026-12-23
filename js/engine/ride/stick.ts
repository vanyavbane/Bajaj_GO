/**
 * Отображение экранной площадки джойстика для езды по трассе без Three.js и DOM.
 *
 * Задней полуоси торможения у стика нет — тормоз вынесен на отдельную кнопку слева:
 *   - широкая прямоугольная площадка с плоским верхом: верхние углы не режут ни газ,
 *     ни полный руль;
 *   - горизонталь с плавной мёртвой зоной и прогрессивной кривой для точного удержания
 *     полосы и быстрого объезда;
 *   - вертикаль плавно задаёт аналоговый газ (0…1) от нижней линии наката до верхнего
 *     края площадки; ниже линии наката байк идёт накатом ('coast').
 */

import { clamp } from '../math.ts';

export type StickDrive = 'gas' | 'coast';

export interface StickInput {
  /** Руль −1…1: плавный старт от мёртвой зоны и прогрессивная чувствительность. */
  steer: number;
  /** Плавный газ 0…1: 0 на линии наката и ниже, 1 у верхнего края площадки. */
  throttle: number;
  /** Продольное действие: газ выше линии наката или накат у нижнего края. */
  drive: StickDrive;
  /** Координаты центра ручки относительно базовой линии площадки, пиксели. */
  knobX: number;
  knobY: number;
}

/** Полуоси прямоугольной площадки стика, пиксели: широкий руль и точный вертикальный ход газа. */
export const STICK_RADIUS_X = 90;
export const STICK_RADIUS_Y = 40;
/** Смещение вниз от базовой линии, с которого газ падает в 0 (накат), пиксели. */
export const STICK_COAST_FROM = 16;
/** Предел хода ручки вниз у нижнего края площадки, пиксели. */
export const STICK_COAST_Y = 18;
/** Доля высоты #stick-base от верхнего края до базовой линии площадки (67 / 112). */
export const STICK_ORIGIN_Y = 67 / 112;

/** Мёртвая зона и показатель прогрессивной кривой руля. */
export const STICK_DEADZONE = 0.08;
export const STICK_STEER_EXP = 1.35;

function steerCurve(nx: number): number {
  const abs = Math.abs(nx);
  if (abs <= STICK_DEADZONE) return 0;
  const t = (abs - STICK_DEADZONE) / (1 - STICK_DEADZONE);
  return Math.sign(nx) * t ** STICK_STEER_EXP;
}

export function mapStickInput(dx: number, dy: number): StickInput {
  const safeDx = Number.isFinite(dx) ? dx : 0;
  const safeDy = Number.isFinite(dy) ? dy : 0;

  const nx = clamp(safeDx / STICK_RADIUS_X, -1, 1);
  const throttle = clamp((STICK_COAST_FROM - safeDy) / (STICK_COAST_FROM + STICK_RADIUS_Y), 0, 1);
  const drive: StickDrive = throttle > 0 ? 'gas' : 'coast';

  const knobX = clamp(safeDx, -STICK_RADIUS_X, STICK_RADIUS_X) || 0;
  const knobY = clamp(safeDy, -STICK_RADIUS_Y, STICK_COAST_Y) || 0;

  return {
    steer: steerCurve(nx),
    throttle,
    drive,
    knobX,
    knobY,
  };
}

/**
 * Боковое место камеры за байком, в кадре дороги байка.
 *
 * Камера едет не ровно за байком, а чуть ближе к оси дороги: так видно всю
 * проезжую часть. На развязке ось меняется разом: на A байк был в 15 м от неё,
 * на съезде — на ней. Поэтому камера помнит, к какой линии её тянет (`axis`).
 * При смене дороги `lat` и `axis` переезжают в новый кадр вместе с байком,
 * камера в мире не сдвигается, а к новой оси линия подходит плавно.
 */

export interface ChaseLat {
  /** Сглаженный lat байка. */
  lat: number;
  /** Линия, к которой тянет камеру. На обычной дороге это ось, 0. */
  axis: number;
}

/** Скорость догона байка, 1/с. */
const LAT_RATE = 5.2;
/** Скорость подхода линии к оси новой дороги, 1/с: разворот камеры незаметен. */
const AXIS_RATE = 0.9;

/** `shift` — насколько за кадр сдвинулся отсчёт lat: сумма `shift` всех переходов. */
export function stepChaseLat(c: ChaseLat, target: number, shift: number, dt: number): ChaseLat {
  const lat = c.lat + shift;
  const axis = c.axis + shift;
  return {
    lat: lat + (target - lat) * Math.min(1, dt * LAT_RATE),
    axis: axis * Math.exp(-dt * AXIS_RATE),
  };
}

/** Точка между линией (`share` = 0) и байком (`share` = 1). */
export function chasePoint(c: ChaseLat, share: number): number {
  return c.axis + (c.lat - c.axis) * share;
}

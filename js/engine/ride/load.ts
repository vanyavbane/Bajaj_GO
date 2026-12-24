/** Вес на колёсах: перелом дороги и посадка меняют, сколько держат шины. Без Three.js и DOM. */
import { clamp, lerp } from '../math.ts';
import { worldMeters } from './bike.ts';

/** Тяжесть мира, м/с²: дорога длиннее настоящей, и падать надо быстрее, чтобы прыжок не висел. */
export const GRAVITY = 20.5;

/** Круче этого ускорения дорога под колёсами не уходит: стыки дорог дают выбросы. */
const MAX_ROAD_ACCEL = 14;
/** Шина с половиной веса держит больше половины: сцепление падает медленнее нагрузки. */
const GRIP_POWER = 0.15;
const MIN_LOAD = 0.3;
const MAX_LOAD = 1.6;
/** Сколько секунд шины ловят дорогу после удара и какую долю держака тогда теряют. */
const SETTLE_FULL_S = 0.3;
const SETTLE_LOSS = 0.4;

/** Ускорение дороги вверх под едущим байком, м/с². `bend` — изменение уклона на метр: гребень < 0, ложбина > 0. */
export function roadAccel(speedKmh: number, bend: number): number {
  const v = worldMeters(speedKmh, 1);
  return clamp(v * v * bend, -MAX_ROAD_ACCEL, MAX_ROAD_ACCEL);
}

/** 1 — обычный вес, меньше — байк облегчился на гребне, больше — вдавило в ложбине. */
export function stepLoad(load: number, dt: number, accel: number): number {
  return lerp(load, clamp(1 + accel / GRAVITY, MIN_LOAD, MAX_LOAD), Math.min(1, dt * 9));
}

/** Множитель сцепления от веса и от свежей посадки. */
export function loadGrip(load: number, settleS: number): number {
  return load ** GRIP_POWER * (1 - SETTLE_LOSS * Math.min(1, settleS / SETTLE_FULL_S));
}

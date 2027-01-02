/* =========================================================================
 * ЗАКАЗ НА ДОСТАВКУ: ДИСТАНЦИЯ, ТАЙМЕР, НАГРАДА
 * -------------------------------------------------------------------------
 * Чистый расчёт под байк. Таймер — впритык для штатной максималки: перекрут
 * выше лимита даёт запас времени и с ним полную награду.
 * ========================================================================= */
import { clamp } from '../math.ts';
import { worldMeters } from '../ride/bike.ts';

export interface DeliveryOrder {
  restaurant: string;
  targetS: number | null;
  remainingM: number;
  timeLimit: number;
  timeLeft: number;
  baseReward: number;
  penaltyApplied: boolean;
}

/** Кто повезёт: максималка и разгон с тюнингом, скорость в момент заказа, км/ч. */
export interface Courier {
  maxSpeed: number;
  accel: number;
  isWalker: boolean;
  speed: number;
}

/** Сколько секунд ехать на максималке: самый короткий и самый длинный заказ. */
const MIN_CRUISE_S = 16;
const MAX_CRUISE_S = 30;
const MIN_DIST_M = 120;
const MIN_SPREAD_M = 120;
const WALKER_MIN_DIST_M = 80;
const WALKER_MIN_SPREAD_M = 60;
/** Запас времени поверх идеального проезда. */
const RIDER_MARGIN = 1.035;
/** У пешего в подъём в горах скорость падает с 10 до 9 км/ч: закладываем честный запас. */
const WALKER_MARGIN = 1.38;
/** Средняя тяга разгона — доля от паспортной. */
const MEAN_ACCEL = 0.78;

const MIN_REWARD = 320;
const REWARD_SPREAD = 580;
/** Награда впритык — половина базы; с запасом в четверть времени — вся база. */
const TIGHT_SHARE = 0.5;
const FULL_PAY_SPARE = 0.25;

/** Самая короткая и самая длинная доставка для байка, метры. */
function distanceRange(maxSpeed: number, isWalker: boolean): { min: number; max: number } {
  const effectiveSpeed = isWalker ? Math.max(8, maxSpeed) : Math.max(12, maxSpeed);
  const perS = Math.max(isWalker ? 2.5 : 4, worldMeters(effectiveSpeed, 1));
  const tens = (m: number) => Math.round(m / 10) * 10;
  const minFloor = isWalker ? WALKER_MIN_DIST_M : MIN_DIST_M;
  const spreadFloor = isWalker ? WALKER_MIN_SPREAD_M : MIN_SPREAD_M;
  const min = Math.max(minFloor, tens(perS * MIN_CRUISE_S));
  return { min, max: Math.max(min + spreadFloor, tens(perS * MAX_CRUISE_S)) };
}

function timeLimit(distM: number, { maxSpeed, accel, isWalker, speed }: Courier): number {
  const top = isWalker ? Math.max(8, maxSpeed) : Math.max(12, maxSpeed);
  const from = Math.min(top, Math.max(isWalker ? 0 : 25, speed));
  const rampS = (top - from) / Math.max(6, accel * MEAN_ACCEL);
  const rampM = worldMeters((from + top) / 2, rampS);
  const cruiseS = Math.max(0, distM - rampM) / Math.max(1, worldMeters(top, 1));
  const margin = isWalker ? WALKER_MARGIN : RIDER_MARGIN;
  return Math.max(12, Math.ceil((rampS + cruiseS) * margin + 0.6));
}

/** Условия заказа. `roll` — случайное 0…1, `rewardMult` — множитель локации. */
export function offerOrder(
  roll: number,
  courier: Courier,
  rewardMult: number
): { distM: number; timeLimit: number; baseReward: number } {
  const { min, max } = distanceRange(courier.maxSpeed, courier.isWalker);
  const distM = Math.round(min + roll * (max - min));
  const share = (distM - min) / (max - min);
  return {
    distM,
    timeLimit: timeLimit(distM, courier),
    baseReward: Math.round((MIN_REWARD + share * REWARD_SPREAD) * rewardMult),
  };
}

export function orderPayout(order: Pick<DeliveryOrder, 'timeLeft' | 'timeLimit' | 'baseReward'>): number {
  const spare = clamp(order.timeLeft / Math.max(1, order.timeLimit), 0, 1);
  const bonus = Math.min(1, spare / FULL_PAY_SPARE);
  return Math.round(order.baseReward * (TIGHT_SHARE + (1 - TIGHT_SHARE) * bonus));
}

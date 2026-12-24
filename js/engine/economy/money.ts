/** Деньги и метры на экране: один вид для всех окон. */

/** Язык чисел и подписи единиц. Меняет только локализация (js/i18n/index.ts). */
let units = { intl: 'ru-RU', m: 'м', km: 'км' };

export function setUnits(next: typeof units): void {
  units = next;
}

export function grouped(amount: number): string {
  const n = Number(amount);
  const whole = Number.isFinite(n) ? Math.floor(n) : 0;
  return whole.toLocaleString(units.intl);
}

export function rubles(amount: number): string {
  return `${grouped(amount)} ₽`;
}

export function meters(amount: number): string {
  const n = Number(amount);
  const whole = Number.isFinite(n) ? Math.round(n) : 0;
  return `${whole.toLocaleString(units.intl)} ${units.m}`;
}

/** Пробег заезда: до километра в метрах, дальше с сотыми километра. */
export function runDistance(km: number): string {
  const n = Number(km);
  const safe = Number.isFinite(n) ? Math.max(0, n) : 0;
  const wholeMeters = safe * 1000;
  if (wholeMeters < 1000) return `${Math.round(wholeMeters)} ${units.m}`;
  return `${safe.toFixed(2)} ${units.km}`;
}

/** Рубли за очки заезда: 1 ₽ за 2,5 очка. */
export function creditRun(score: number): number {
  return Math.floor(score * 0.4);
}

/** Штраф за просроченный заказ: 35% базы, не меньше 100 и не больше банка. */
export function latePenalty(bank: number, baseReward: number): number {
  const penalty = Math.round((Number(baseReward) || 0) * 0.35);
  return Math.min(Math.floor(Number(bank) || 0), Math.max(100, penalty));
}

export function shortfall(price: number, bank: number): number {
  return Math.max(0, Math.ceil(price - bank));
}

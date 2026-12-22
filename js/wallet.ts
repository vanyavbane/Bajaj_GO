/* =========================================================================
 * КОШЕЛЁК
 * -------------------------------------------------------------------------
 * Баланс меняется только здесь и сразу сохраняется. Остальной код читает
 * G.bankPoints, а тратит и получает деньги через pay и earn.
 * ========================================================================= */
import { creditRun } from './engine/economy/money.js';
import { G } from './state.js';
import { readStorage, writeStorage } from './storage.js';

const BANK_KEY = 'bajajGO_bank';

/** Баланс — целые рубли, не меньше нуля. */
function setBalance(amount: number): void {
  G.bankPoints = Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 0;
}

export function loadWallet(): void {
  setBalance(Number(readStorage(BANK_KEY)));
}

export function earn(amount: number): void {
  setBalance(G.bankPoints + amount);
  writeStorage(BANK_KEY, String(G.bankPoints));
}

/** Списывает цену, если денег хватает. false — не хватило, баланс прежний. */
export function pay(price: number): boolean {
  if (G.bankPoints < price) return false;
  earn(-price);
  return true;
}

/** Заказы этого заезда уже на балансе: в конце их не зачисляют второй раз. */
let bankedOrders = 0;
/** Сколько из заработка заезда уже на балансе: вкладку могли спрятать посреди заезда. */
let bankedRun = 0;

export function earnOrder(reward: number): void {
  earn(reward);
  bankedOrders += reward;
}

export function resetRunEarnings(): void {
  bankedOrders = 0;
  bankedRun = 0;
}

/** Сколько заезд принёс сверх уже зачисленных заказов. */
export function runEarnings(): number {
  return creditRun(G.score, bankedOrders);
}

/**
 * Заработок заезда — на баланс. Возвращает его целиком; повторный вызов
 * зачисляет только разницу с прошлым.
 */
export function bankRun(): number {
  const earned = runEarnings();
  earn(earned - bankedRun);
  bankedRun = earned;
  return earned;
}

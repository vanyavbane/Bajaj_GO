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

/** Сколько заезд принёс сверх уже зачисленных заказов. */
export function runEarnings(): number {
  return creditRun(G.score, G.bankedOrderRun);
}

/** Конец заезда: заработанное — на баланс. Возвращает сумму. */
export function bankRun(): number {
  const earned = runEarnings();
  earn(earned);
  G.bankedOrderRun = 0;
  return earned;
}

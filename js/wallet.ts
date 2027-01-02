/* =========================================================================
 * КОШЕЛЁК
 * -------------------------------------------------------------------------
 * Баланс меняется только здесь и сразу сохраняется. Остальной код читает
 * G.bankPoints, а тратит и получает деньги через pay и earn.
 * ========================================================================= */
import { creditRun } from './engine/economy/money.js';
import { SAVE_KEYS } from './engine/save/keys.js';
import { createStoreSignal } from './engine/store.js';
import { G } from './state.js';
import { readStorage, writeStorage } from './storage.js';

const BANK_KEY = SAVE_KEYS.bank;

export const walletSignal = createStoreSignal();

/** Баланс — целые рубли, не меньше нуля. */
function setBalance(amount: number): void {
  const next = Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 0;
  if (next === G.bankPoints) return;
  G.bankPoints = next;
  walletSignal.notify();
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

/** Сколько из заработка заезда уже на балансе: вкладку могли спрятать посреди заезда. */
let bankedRun = 0;

export function resetRunEarnings(): void {
  bankedRun = 0;
}

/** Сколько принесли очки заезда. Заказы оплачиваются отдельно, при доставке. */
export function runEarnings(): number {
  return creditRun(G.score);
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

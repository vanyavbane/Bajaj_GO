/* =========================================================================
 * СЕЗОННЫЙ ПРОПУСК: СОСТОЯНИЕ, ХРАНЕНИЕ, НАГРАДЫ
 * -------------------------------------------------------------------------
 * Правила уровней и таблица наград — js/engine/economy/seasonPass.ts.
 * Наклейки из наград лежат там же, где купленные: js/customization/store.ts.
 * ========================================================================= */

import { ownSticker } from './customization/store.js';
import {
  advanceSeasonMeters,
  buildSeasonPassRewards,
  currentMonthKey,
  monthIndexFromKey,
  type SeasonPassSnapshot,
  type SeasonReward,
  seasonPassSnapshot,
} from './engine/economy/seasonPass.js';
import { emptySeason, SeasonPassSave } from './engine/save/schemas.js';
import { t } from './i18n/index.js';
import { getSeasonSticker, SEASON_STICKER_IDS } from './seasonCosmetics.js';
import { readSave, writeJsonStorage } from './storage.js';
import { showToast } from './ui/toast.js';
import { earn } from './wallet.js';

const STORE_KEY = 'bajajGO_seasonPass';
/** Наклейка из награды уже есть (год прошёл, таблица повторилась): взамен деньги. */
const REPEAT_STICKER_PAY = 100;

const REWARDS = buildSeasonPassRewards(SEASON_STICKER_IDS, (id) => getSeasonSticker(id)?.name ?? id);

let state = emptySeason();

export function saveSeasonPass(): void {
  writeJsonStorage(STORE_KEY, state);
}

function claim(reward: SeasonReward): void {
  state.claimed[reward.key] = true;
  for (const item of reward.items) {
    if (item.kind === 'money') earn(item.amount);
    else if (item.kind === 'tuning') state.freeTuningTokens += item.count;
    else if (item.kind === 'tow') state.towTokens += item.count;
    else if (!ownSticker(item.id)) earn(REPEAT_STICKER_PAY);
  }
}

const claimable = (reward: SeasonReward): boolean => state.level >= reward.level && !state.claimed[reward.key];

const monthRewards = (): SeasonReward[] => REWARDS[monthIndexFromKey(state.lastResetMonth)];

/** Забрать награду уровня: игрок нажал на неё. */
export function claimSeasonReward(level: number): boolean {
  startNewMonth();
  const reward = monthRewards()[level - 1];
  if (!reward || !claimable(reward)) return false;
  claim(reward);
  saveSeasonPass();
  showToast({ kicker: t('seasonPass'), title: t('seasonLevelGot', { n: reward.level }) });
  return true;
}

/** Новый месяц: незабранные награды выдаются сами, уровни с нуля. Наклейки и жетоны остаются. */
function startNewMonth(): void {
  const now = currentMonthKey();
  if (state.lastResetMonth === now) return;
  if (state.lastResetMonth) {
    const pending = monthRewards().filter(claimable);
    pending.forEach(claim);
    if (pending.length) showToast({ kicker: t('seasonPass'), title: t('seasonOldRewards', { n: pending.length }) });
    else if (state.level > 0 || state.progressM > 0) showToast({ kicker: t('seasonPass'), title: t('seasonNew') });
  }
  Object.assign(state, { level: 0, progressM: 0, claimed: {}, lastResetMonth: now });
  saveSeasonPass();
}

/** Метры заезда идут в сезон. */
export function addSeasonMeters(meters: number): void {
  startNewMonth();
  const next = advanceSeasonMeters(state, meters);
  state.level = next.level;
  state.progressM = next.progressM;
  if (next.opened > 0) showToast({ kicker: t('seasonPass'), title: t('seasonLevelOpened', { n: state.level }) });
}

export function getSeasonPass(): SeasonPassSnapshot {
  startNewMonth();
  return seasonPassSnapshot(state, REWARDS);
}

type Token = 'freeTuningTokens' | 'towTokens';

function spend(token: Token): boolean {
  if (state[token] <= 0) return false;
  state[token] -= 1;
  saveSeasonPass();
  return true;
}

export const getFreeTuningTokens = (): number => state.freeTuningTokens;
export const consumeFreeTuningToken = (): boolean => spend('freeTuningTokens');
export const getTowTokens = (): number => state.towTokens;
export const consumeTowToken = (): boolean => spend('towTokens');

/** После кастомизации: награды прошлого месяца дописываются к уже загруженным наклейкам. */
export function initSeasonPass(): void {
  state = readSave(STORE_KEY, SeasonPassSave, emptySeason());
  startNewMonth();
}

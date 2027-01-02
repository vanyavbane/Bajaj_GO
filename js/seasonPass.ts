/* =========================================================================
 * СЕЗОННЫЙ ПРОПУСК: СОСТОЯНИЕ, ХРАНЕНИЕ, НАГРАДЫ
 * -------------------------------------------------------------------------
 * Чистые правила и инварианты — js/engine/economy/seasonPass.ts.
 * Наклейки из наград лежат там же, где купленные: js/customization/store.ts.
 * Чтение (getSeasonPass) не имеет побочных эффектов; смена календарного
 * месяца синхронизируется явно через syncSeasonMonth() на старте и в меню.
 * ========================================================================= */

import { ownSticker } from './customization/store.js';
import {
  advanceSeasonMeters,
  buildSeasonPassRewards,
  currentMonthKey,
  isRewardClaimable,
  monthIndexFromKey,
  normalizeSeasonState,
  rolloverSeasonMonth,
  type SeasonPassSnapshot,
  type SeasonReward,
  seasonPassSnapshot,
} from './engine/economy/seasonPass.js';
import { SAVE_KEYS } from './engine/save/keys.js';
import { emptySeason, SeasonPassSave } from './engine/save/schemas.js';
import { createStoreSignal } from './engine/store.js';
import { t } from './i18n/index.js';
import { onLifecycle } from './lifecycle.js';
import { SEASON_STICKER_IDS } from './seasonCosmetics.js';
import { readSave, writeJsonStorage } from './storage.js';
import { showToast } from './ui/toast.js';
import { earn } from './wallet.js';

const STORE_KEY = SAVE_KEYS.seasonPass;
/** Наклейка из награды уже есть (год прошёл, таблица повторилась): взамен деньги. */
const REPEAT_STICKER_PAY = 100;

const REWARDS = buildSeasonPassRewards(SEASON_STICKER_IDS);

export const seasonPassSignal = createStoreSignal();

let state = emptySeason();
let dirty = false;
let pendingMonthNotice: { pendingCount: number; hadProgress: boolean } | null = null;

export function saveSeasonPass(): void {
  if (!dirty) return;
  if (writeJsonStorage(STORE_KEY, state)) dirty = false;
}

function grantReward(reward: SeasonReward): void {
  state.claimed[reward.key] = true;
  for (const item of reward.items) {
    if (item.kind === 'money') earn(item.amount);
    else if (item.kind === 'tuning') state.freeTuningTokens += item.count;
    else if (item.kind === 'tow') state.towTokens += item.count;
    else if (!ownSticker(item.id)) earn(REPEAT_STICKER_PAY);
  }
}

function monthRewards(): readonly SeasonReward[] {
  return REWARDS[monthIndexFromKey(state.lastResetMonth)] ?? REWARDS[0];
}

function announceMonthNotice(notice: { pendingCount: number; hadProgress: boolean }): void {
  if (notice.pendingCount > 0) {
    showToast({ kicker: t('seasonPass'), title: t('seasonOldRewards', { n: notice.pendingCount }) });
  } else if (notice.hadProgress) {
    showToast({ kicker: t('seasonPass'), title: t('seasonNew') });
  }
}

/** Показывает отложенное уведомление о смене месяца (если смена случилась при загрузке). */
export function flushSeasonMonthNotice(): void {
  if (!pendingMonthNotice) return;
  const notice = pendingMonthNotice;
  pendingMonthNotice = null;
  announceMonthNotice(notice);
}

/**
 * Проверяет смену календарного месяца: незабранные награды прошлого сезона
 * выдаются автоматически, уровни начинаются с 0, наклейки и жетоны остаются.
 * Вызывается на старте и в меню — не во время рендера React и не посреди заезда.
 */
export function syncSeasonMonth(announce = true): boolean {
  const result = rolloverSeasonMonth(state, currentMonthKey(), REWARDS);
  if (!result.changed) return false;

  state = result.state;
  for (const reward of result.pendingRewards) {
    for (const item of reward.items) {
      if (item.kind === 'money') earn(item.amount);
      else if (item.kind === 'tuning') state.freeTuningTokens += item.count;
      else if (item.kind === 'tow') state.towTokens += item.count;
      else if (!ownSticker(item.id)) earn(REPEAT_STICKER_PAY);
    }
  }
  dirty = true;
  saveSeasonPass();
  seasonPassSignal.notify();

  if (result.resetPrevious && (result.pendingRewards.length > 0 || result.hadProgress)) {
    const notice = { pendingCount: result.pendingRewards.length, hadProgress: result.hadProgress };
    if (announce) announceMonthNotice(notice);
    else pendingMonthNotice = notice;
  }
  return true;
}

/** Забрать награду уровня: игрок нажал на неё. */
export function claimSeasonReward(level: number): boolean {
  syncSeasonMonth();
  const reward = monthRewards()[level - 1];
  if (!reward || !isRewardClaimable(state, reward)) return false;
  grantReward(reward);
  dirty = true;
  saveSeasonPass();
  seasonPassSignal.notify();
  showToast({ kicker: t('seasonPass'), title: t('seasonLevelGot', { n: reward.level }) });
  return true;
}

/** Метры заезда идут в сезон (без сброса месяца посреди активного заезда). */
export function addSeasonMeters(meters: number): void {
  const next = advanceSeasonMeters(state, meters);
  if (next.level === state.level && next.progressM === state.progressM) return;
  state.level = next.level;
  state.progressM = next.progressM;
  dirty = true;
  seasonPassSignal.notify();
  if (next.opened > 0) {
    saveSeasonPass();
    showToast({ kicker: t('seasonPass'), title: t('seasonLevelOpened', { n: state.level }) });
  }
}

/** Чистый снимок для UI без побочных эффектов. */
export function getSeasonPass(): SeasonPassSnapshot {
  return seasonPassSnapshot(state, REWARDS);
}

type Token = 'freeTuningTokens' | 'towTokens';

function spend(token: Token): boolean {
  if (state[token] <= 0) return false;
  state[token] -= 1;
  dirty = true;
  saveSeasonPass();
  seasonPassSignal.notify();
  return true;
}

export const getFreeTuningTokens = (): number => state.freeTuningTokens;
export const consumeFreeTuningToken = (): boolean => spend('freeTuningTokens');
export const getTowTokens = (): number => state.towTokens;
export const consumeTowToken = (): boolean => spend('towTokens');

/** После кастомизации: награды прошлого месяца дописываются к уже загруженным наклейкам. */
export function initSeasonPass(): void {
  state = normalizeSeasonState(readSave(STORE_KEY, SeasonPassSave, emptySeason()));
  dirty = false;
  pendingMonthNotice = null;
  onLifecycle(
    'enterMenu',
    () => {
      syncSeasonMonth();
      flushSeasonMonthNotice();
    },
    'seasonPass:menu'
  );
  syncSeasonMonth(false);
  seasonPassSignal.notify();
}

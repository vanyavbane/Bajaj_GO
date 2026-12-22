/* =========================================================================
 * СЕЗОННЫЙ ПРОПУСК (обвязка состояния, хранилища и уведомлений)
 * -------------------------------------------------------------------------
 * Чистые правила уровней и таблицы наград — js/engine/economy/seasonPass.ts.
 * ========================================================================= */
import {
  SEASON_PASS_LEVELS,
  SEASON_PASS_LEVEL_DISTANCES,
  advanceSeasonMeters,
  buildSeasonPassRewards,
  currentMonthKey,
  monthIndexFromKey,
  normalizeSeasonPassState,
  seasonPassSnapshot,
  type SeasonPassSnapshot,
  type SeasonPassState,
  type SeasonReward,
} from './engine/economy/seasonPass.js';
import { SEASON_STICKER_IDS, getSeasonSticker, setSeasonPassUnlockedCosmetics } from './seasonCosmetics.js';
import { showToast } from './ui/toast.js';
import { readJsonStorage, writeJsonStorage } from './storage.js';
import { earn } from './wallet.js';
import { saveBikeCustomization } from './customization/store.js';
import { customization } from './customization/state.js';

export { SEASON_PASS_LEVELS, SEASON_PASS_LEVEL_DISTANCES };

const STORE_KEY = 'bajajGO_seasonPass';

const SEASON_PASS_REWARDS: SeasonReward[][] = buildSeasonPassRewards(SEASON_STICKER_IDS, (id) => {
  const sticker = getSeasonSticker(id);
  return sticker ? sticker.name : id;
});

let state: SeasonPassState = normalizeSeasonPassState(null, (id) => Boolean(getSeasonSticker(id)));

export function saveSeasonPass(): void {
  writeJsonStorage(STORE_KEY, state);
}

function syncUnlockedCosmetics(): void {
  setSeasonPassUnlockedCosmetics(state.unlockedCosmetics.slice());
}

function grantReward(reward: SeasonReward): void {
  for (const item of reward.items) {
    if (item.kind === 'money') {
      earn(item.amount);
    } else if (item.kind === 'tuning') {
      state.freeTuningTokens += Math.max(1, Number(item.count) || 1);
    } else if (item.kind === 'tow') {
      state.towTokens += Math.max(1, Number(item.count) || 1);
    } else if (item.kind === 'sticker') {
      if (state.unlockedCosmetics.includes(item.id)) {
        // Повтор через год (или ручная правка): компенсируем деньгами.
        earn(100);
      } else {
        state.unlockedCosmetics.push(item.id);
        if (!customization.stickers.includes(item.id)) customization.stickers.push(item.id);
        saveBikeCustomization();
      }
    }
  }
  syncUnlockedCosmetics();
}

function rewardForLevel(level: number): SeasonReward | null {
  const rewards = SEASON_PASS_REWARDS[monthIndexFromKey(state.lastResetMonth)] || [];
  return rewards[level - 1] || null;
}

/** Забрать награду уровня вручную (нажатием в UI). */
export function claimSeasonReward(levelOrKey: number | string): boolean {
  checkMonthlyReset(true);
  let reward: SeasonReward | null = null;
  if (typeof levelOrKey === 'number') {
    reward = rewardForLevel(levelOrKey);
  } else if (typeof levelOrKey === 'string') {
    const rewards = SEASON_PASS_REWARDS[monthIndexFromKey(state.lastResetMonth)] || [];
    reward = rewards.find((r) => r.key === levelOrKey) || null;
  }
  if (!reward || state.level < reward.level || state.claimed[reward.key]) return false;
  state.claimed[reward.key] = true;
  grantReward(reward);
  saveSeasonPass();
  showToast({ kicker: 'Сезонный пропуск', title: `Уровень ${reward.level} · награда получена` });
  return true;
}

/** Сброс раз в календарный месяц. Косметика и токены остаются у игрока. */
function checkMonthlyReset(silent = false): boolean {
  const now = currentMonthKey();
  if (state.lastResetMonth === now) return false;
  const hadProgress = state.level > 0 || state.progressM > 0 || Object.keys(state.claimed).length > 0;
  const pending = (SEASON_PASS_REWARDS[monthIndexFromKey(state.lastResetMonth)] || []).filter(
    (reward) => state.level >= reward.level && !state.claimed[reward.key]
  );
  for (const reward of pending) {
    state.claimed[reward.key] = true;
    grantReward(reward);
  }
  if (pending.length)
    showToast({ kicker: 'Сезонный пропуск', title: `Награды прошлого сезона: ${pending.length} · выданы` });
  state.level = 0;
  state.progressM = 0;
  state.claimed = {};
  state.lastResetMonth = now;
  saveSeasonPass();
  if (hadProgress && !silent) showToast({ kicker: 'Сезонный пропуск', title: 'Сезонный пропуск сброшен' });
  return true;
}

/** Метры заезда идут в сезон. */
export function addSeasonMeters(meters: number): void {
  checkMonthlyReset(false);
  const next = advanceSeasonMeters(state, meters);
  state.level = next.level;
  state.progressM = next.progressM;
  if (next.opened > 0) showToast({ kicker: 'Сезонный пропуск', title: `Уровень ${state.level} открыт` });
}

export function getSeasonPass(): SeasonPassSnapshot {
  return seasonPassSnapshot(state, SEASON_PASS_REWARDS);
}

export function getFreeTuningTokens(): number {
  checkMonthlyReset(true);
  return state.freeTuningTokens;
}

export function consumeFreeTuningToken(): boolean {
  checkMonthlyReset(true);
  if (state.freeTuningTokens <= 0) return false;
  state.freeTuningTokens -= 1;
  saveSeasonPass();
  return true;
}

export function getTowTokens(): number {
  checkMonthlyReset(true);
  return state.towTokens;
}

export function consumeTowToken(): boolean {
  checkMonthlyReset(true);
  if (state.towTokens <= 0) return false;
  state.towTokens -= 1;
  saveSeasonPass();
  return true;
}

export function initSeasonPass(): void {
  const saved = readJsonStorage(STORE_KEY, null);
  state = normalizeSeasonPassState(saved, (id) => Boolean(getSeasonSticker(id)));
  syncUnlockedCosmetics();

  checkMonthlyReset(true);

  saveSeasonPass();
}

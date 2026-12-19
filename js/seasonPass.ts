/* =========================================================================
 * СЕЗОННЫЙ ПРОПУСК (обвязка состояния, хранилища и уведомлений)
 * -------------------------------------------------------------------------
 * Чистые правила уровней и таблицы наград — js/engine/economy/seasonPass.ts.
 * ========================================================================= */
import { icon } from '@bajajgo/design';
import {
  SEASON_PASS_END_M,
  SEASON_PASS_LEVELS,
  SEASON_PASS_LEVEL_DISTANCES,
  SEASON_PASS_START_M,
  SEASON_PASS_STEP_M,
  SEASON_PASS_THRESHOLDS,
  TOW_TOKEN_LEVEL,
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
import { SEASON_STICKER_IDS, getSeasonSticker } from './seasonCosmetics.js';
import { G } from './state.js';
import { readJsonStorage, writeJsonStorage } from './storage.js';

export {
  SEASON_PASS_END_M,
  SEASON_PASS_LEVELS,
  SEASON_PASS_LEVEL_DISTANCES,
  SEASON_PASS_START_M,
  SEASON_PASS_STEP_M,
  SEASON_PASS_THRESHOLDS,
  TOW_TOKEN_LEVEL,
};

const STORE_KEY = 'bajajGO_seasonPass';

export const SEASON_PASS_REWARDS: SeasonReward[][] = buildSeasonPassRewards(
  SEASON_STICKER_IDS,
  (id) => {
    const sticker = getSeasonSticker(id);
    return sticker ? sticker.name : id;
  }
);

let state: SeasonPassState = normalizeSeasonPassState(null, (id) => Boolean(getSeasonSticker(id)));
let runCreditedM = 0;
let tickTimer = 0;
let saveTimer = 0;

function saveState(): void {
  writeJsonStorage(STORE_KEY, state);
}

let seasonToastEl: HTMLDivElement | null = null;
let seasonToastTimer = 0;

/** Небольшая плашка в стиле тоста достижений. */
function showSeasonToast(title: string): void {
  if (typeof document === 'undefined' || !title) return;
  if (!seasonToastEl) {
    seasonToastEl = document.createElement('div');
    seasonToastEl.className = 'ach-toast season-toast';
    seasonToastEl.innerHTML = `
      <span class="ach-toast-cup" aria-hidden="true">${icon('trophy')}</span>
      <span class="ach-toast-copy"><small>Сезонный пропуск</small><b class="ach-toast-title"></b></span>
    `;
    document.body.appendChild(seasonToastEl);
  }
  const titleEl = seasonToastEl.querySelector('.ach-toast-title');
  if (titleEl) titleEl.textContent = title;
  seasonToastEl.classList.remove('is-in', 'is-out');
  void seasonToastEl.offsetWidth;
  seasonToastEl.classList.add('is-in');
  clearTimeout(seasonToastTimer);
  seasonToastTimer = window.setTimeout(() => {
    seasonToastEl?.classList.remove('is-in');
    seasonToastEl?.classList.add('is-out');
  }, 3200);
}

function syncUnlockedCosmetics(): void {
  G.seasonPassUnlockedCosmetics = state.unlockedCosmetics.slice();
}

function grantReward(reward: SeasonReward): void {
  for (const item of reward.items) {
    if (item.kind === 'money') {
      G.bankPoints = (Number(G.bankPoints) || 0) + item.amount;
      if (typeof G.saveGarage === 'function') G.saveGarage();
    } else if (item.kind === 'tuning') {
      state.freeTuningTokens += Math.max(1, Number(item.count) || 1);
    } else if (item.kind === 'tow') {
      state.towTokens += Math.max(1, Number(item.count) || 1);
    } else if (item.kind === 'sticker') {
      if (state.unlockedCosmetics.includes(item.id)) {
        // Повтор через год (или ручная правка): компенсируем деньгами.
        G.bankPoints = (Number(G.bankPoints) || 0) + 100;
        if (typeof G.saveGarage === 'function') G.saveGarage();
      } else {
        state.unlockedCosmetics.push(item.id);
        if (Array.isArray(G.ownedStickers) && !G.ownedStickers.includes(item.id)) {
          G.ownedStickers.push(item.id);
        }
        if (typeof G.saveBikeCustomization === 'function') G.saveBikeCustomization();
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
function claimSeasonReward(levelOrKey: number | string): boolean {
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
  saveState();
  showSeasonToast(`Уровень ${reward.level} · награда получена`);
  return true;
}

/** Сброс раз в календарный месяц. Косметика и токены остаются у игрока. */
function checkMonthlyReset(silent = false): boolean {
  const now = currentMonthKey();
  if (state.lastResetMonth === now) return false;
  const hadProgress = state.level > 0 || state.progressM > 0 || Object.keys(state.claimed).length > 0;
  const pending = (SEASON_PASS_REWARDS[monthIndexFromKey(state.lastResetMonth)] || [])
    .filter((reward) => state.level >= reward.level && !state.claimed[reward.key]);
  for (const reward of pending) {
    state.claimed[reward.key] = true;
    grantReward(reward);
  }
  if (pending.length) showSeasonToast(`Награды прошлого сезона: ${pending.length} · выданы`);
  state.level = 0;
  state.progressM = 0;
  state.claimed = {};
  state.lastResetMonth = now;
  saveState();
  if (hadProgress && !silent) showSeasonToast('Сезонный пропуск сброшен');
  return true;
}

function addSeasonMeters(meters: number): number {
  const delta = Number(meters);
  if (!Number.isFinite(delta) || delta <= 0) return 0;
  checkMonthlyReset(false);
  const next = advanceSeasonMeters(state, delta);
  if (next.level === state.level && next.progressM === state.progressM) return 0;
  state.level = next.level;
  state.progressM = next.progressM;
  if (next.opened > 0) showSeasonToast(`Уровень ${state.level} открыт`);
  saveState();
  return delta;
}

/** Дописывает в сезон только новый кусок текущего заезда. */
export function creditSeasonPassDistance(): number {
  const totalM = Number(G.distance) * 1000;
  if (!Number.isFinite(totalM) || totalM < 0) {
    runCreditedM = 0;
    return 0;
  }
  const delta = totalM - runCreditedM;
  if (delta <= 0.5) return 0;
  runCreditedM = totalM;
  return addSeasonMeters(delta);
}

export function resetRunSeasonPass(): void {
  runCreditedM = 0;
  tickTimer = 0;
}

export function tickSeasonPass(dt: number): void {
  if (!G.started || G.ended) return;
  tickTimer += Number(dt) || 0;
  saveTimer += Number(dt) || 0;
  if (tickTimer < 1.2) return;
  tickTimer = 0;
  creditSeasonPassDistance();
  if (saveTimer >= 5) {
    saveTimer = 0;
    saveState();
  }
}

function getSeasonPass(): SeasonPassSnapshot {
  return seasonPassSnapshot(state, SEASON_PASS_REWARDS);
}

function syncSeasonPass(): void {
  checkMonthlyReset(false);
}

function getFreeTuningTokens(): number {
  checkMonthlyReset(true);
  return state.freeTuningTokens;
}

function consumeFreeTuningToken(): boolean {
  checkMonthlyReset(true);
  if (state.freeTuningTokens <= 0) return false;
  state.freeTuningTokens -= 1;
  saveState();
  return true;
}

function getTowTokens(): number {
  checkMonthlyReset(true);
  return state.towTokens;
}

function consumeTowToken(): boolean {
  checkMonthlyReset(true);
  if (state.towTokens <= 0) return false;
  state.towTokens -= 1;
  saveState();
  return true;
}

export function initSeasonPass(): void {
  const saved = readJsonStorage(STORE_KEY, null);
  state = normalizeSeasonPassState(saved, (id) => Boolean(getSeasonSticker(id)));
  syncUnlockedCosmetics();
  G.seasonPassActive = true;

  checkMonthlyReset(true);

  G.getSeasonPass = getSeasonPass;
  G.syncSeasonPass = syncSeasonPass;
  G.creditSeasonPassDistance = creditSeasonPassDistance;
  G.resetRunSeasonPass = resetRunSeasonPass;
  G.tickSeasonPass = tickSeasonPass;
  G.claimSeasonReward = claimSeasonReward;
  G.getFreeTuningTokens = getFreeTuningTokens;
  G.consumeFreeTuningToken = consumeFreeTuningToken;
  G.getTowTokens = getTowTokens;
  G.consumeTowToken = consumeTowToken;

  saveState();

  addEventListener('pagehide', () => { creditSeasonPassDistance(); saveState(); });
  addEventListener('beforeunload', () => { creditSeasonPassDistance(); saveState(); });
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      creditSeasonPassDistance();
      saveState();
    }
  });
}

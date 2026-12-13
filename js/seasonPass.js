/* =========================================================================
 * СЕЗОННЫЙ ПРОПУСК
 * -------------------------------------------------------------------------
 * 21 уровень за суммарный пробег сезона: L1 — 5 000 м, L21 — 15 000 м,
 * шаг 500 м. Пробег копится отдельно от общего одометра и сбрасывается
 * раз в календарный месяц. Награды (наклейки, деньги, бесплатный тюнинг,
 * жетон эвакуатора) выдаются автоматически и не отбираются при сбросе.
 * ========================================================================= */
import { G } from './state.js';
import { SEASON_STICKER_IDS, getSeasonSticker } from './seasonCosmetics.js';

const STORE_KEY = 'bajajGO_seasonPass';

export const SEASON_PASS_LEVELS = 21;
export const SEASON_PASS_START_M = 5000;
export const SEASON_PASS_STEP_M = 500;
export const SEASON_PASS_END_M = SEASON_PASS_START_M + (SEASON_PASS_LEVELS - 1) * SEASON_PASS_STEP_M;

/** threshold(N) = 5000 + (N − 1) × 500. */
export const SEASON_PASS_THRESHOLDS = Array.from(
  { length: SEASON_PASS_LEVELS },
  (_, index) => SEASON_PASS_START_M + index * SEASON_PASS_STEP_M
);

/** @typedef {{ kind: 'sticker', id: string, name: string } | { kind: 'money', amount: number } | { kind: 'tuning', count: number } | { kind: 'tow', count: number }} SeasonRewardItem */
/** @typedef {{ month: number, level: number, key: string, items: SeasonRewardItem[] }} SeasonReward */
/** @typedef {{ version: number, distanceM: number, lastResetMonth: string, claimed: Record<string, boolean>, unlockedCosmetics: string[], freeTuningTokens: number, towTokens: number }} SeasonPassState */

/** Жетон эвакуатора: бесплатный вызов при пустом баке. */
export const TOW_TOKEN_LEVEL = 10;

// Ритм наград внутри месяца: наклейки, деньги и бесплатный тюнинг,
// плюс жетон эвакуатора на L10 и «джекпот» на L21.
const BASE_REWARD_PATTERN = [
  'money', 'sticker', 'sticker', 'sticker', 'money',
  'sticker', 'tuning', 'sticker', 'sticker', 'money',
  'sticker', 'sticker', 'sticker', 'money', 'sticker',
  'tuning', 'sticker', 'sticker', 'sticker', 'sticker'
];

const MONTHS_IN_YEAR = 12;

function moneyFor(month, level) {
  return Math.max(100, Math.round((150 + level * 55 + month * 40) / 10) * 10);
}

function jackpotMoney(month) {
  return 1500 + month * 100;
}

/**
 * Таблица 12 × 21. Косметика раздаётся последовательно из пула, поэтому
 * за год ни одна наклейка не повторяется (180 из 300 предметов), а деньги,
 * тюнинг и жетоны эвакуатора дополняют награды.
 * @returns {SeasonReward[][]}
 */
function buildSeasonPassRewards() {
  /** @type {SeasonReward[][]} */
  const table = [];
  let stickerCursor = 0;

  for (let month = 0; month < MONTHS_IN_YEAR; month++) {
    /** @type {SeasonReward[]} */
    const levels = [];
    for (let level = 1; level <= SEASON_PASS_LEVELS; level++) {
      const kind = level === SEASON_PASS_LEVELS
        ? 'jackpot'
        : BASE_REWARD_PATTERN[(level - 1 + month * 3) % BASE_REWARD_PATTERN.length];
      /** @type {SeasonRewardItem[]} */
      const items = [];

      const addSticker = () => {
        const id = SEASON_STICKER_IDS[stickerCursor % SEASON_STICKER_IDS.length];
        stickerCursor += 1;
        const sticker = getSeasonSticker(id);
        items.push({ kind: 'sticker', id, name: sticker ? sticker.name : id });
      };

      if (level === TOW_TOKEN_LEVEL) {
        items.push({ kind: 'tow', count: 1 });
      }

      if (kind === 'money') {
        items.push({ kind: 'money', amount: moneyFor(month, level) });
      } else if (kind === 'tuning') {
        items.push({ kind: 'tuning', count: 1 });
      } else if (kind === 'sticker') {
        addSticker();
      } else {
        addSticker();
        items.push({ kind: 'money', amount: jackpotMoney(month) });
        items.push({ kind: 'tuning', count: 1 });
      }

      levels.push({ month, level, key: `${month}-${level}`, items });
    }
    table.push(levels);
  }

  return table;
}

export const SEASON_PASS_REWARDS = buildSeasonPassRewards();

function currentMonthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthIndexFromKey(key) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(key || ''));
  if (!match) return 0;
  return (Number(match[1]) * 12 + (Number(match[2]) - 1)) % MONTHS_IN_YEAR;
}

function nextResetLabel(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  if (!match) return 'в конце месяца';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const next = new Date(year, month, 1);
  return next.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

function clampNumber(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

/** @param {unknown} raw @returns {SeasonPassState} */
function normalizeState(raw) {
  const src = raw && typeof raw === 'object' ? /** @type {any} */ (raw) : {};
  const now = currentMonthKey();
  const lastResetMonth = /^\d{4}-\d{2}$/.test(String(src.lastResetMonth || ''))
    ? String(src.lastResetMonth)
    : now;

  /** @type {Record<string, boolean>} */
  const claimed = {};
  if (Array.isArray(src.claimed)) {
    for (const key of src.claimed) {
      if (typeof key === 'string') claimed[key] = true;
    }
  } else if (src.claimed && typeof src.claimed === 'object') {
    for (const [key, value] of Object.entries(src.claimed)) {
      if (value) claimed[key] = true;
    }
  }

  const unlockedCosmetics = [];
  if (Array.isArray(src.unlockedCosmetics)) {
    for (const id of src.unlockedCosmetics) {
      if (typeof id === 'string' && getSeasonSticker(id) && !unlockedCosmetics.includes(id)) {
        unlockedCosmetics.push(id);
      }
    }
  }

  return {
    version: 1,
    distanceM: clampNumber(src.distanceM, 0, 100_000_000),
    lastResetMonth,
    claimed,
    unlockedCosmetics,
    freeTuningTokens: Math.floor(clampNumber(src.freeTuningTokens, 0, 1000)),
    towTokens: Math.floor(clampNumber(src.towTokens, 0, 1000))
  };
}

/** @type {SeasonPassState} */
let state = normalizeState(null);
let runCreditedM = 0;
let tickTimer = 0;
let saveTimer = 0;

function saveState() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    // Приватный режим: прогресс сезона живёт до перезагрузки.
  }
}

function getLevelForDistance(distanceM) {
  let level = 0;
  for (let i = 0; i < SEASON_PASS_THRESHOLDS.length; i++) {
    if (distanceM >= SEASON_PASS_THRESHOLDS[i]) level = i + 1;
    else break;
  }
  return level;
}

let seasonToastEl = null;
let seasonToastTimer = null;

/** Небольшая плашка в стиле тоста достижений: «уровень N · награды получены». */
function showSeasonToast(title) {
  if (typeof document === 'undefined' || !title) return;
  if (!seasonToastEl) {
    seasonToastEl = document.createElement('div');
    seasonToastEl.className = 'ach-toast season-toast';
    seasonToastEl.innerHTML = `
      <span class="ach-toast-cup" aria-hidden="true">🎟️</span>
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
  seasonToastTimer = setTimeout(() => {
    seasonToastEl.classList.remove('is-in');
    seasonToastEl.classList.add('is-out');
  }, 3200);
}

function syncUnlockedCosmetics() {
  G.seasonPassUnlockedCosmetics = state.unlockedCosmetics.slice();
}

function grantReward(reward) {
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
        G.bankPoints = (Number(G.bankPoints) || 0) + 150;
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

/**
 * Выдаёт все награды достигнутых уровней текущего сезона. Повторно ничего
 * не начисляется: ключи лежат в claimed.
 * @param {boolean} silent
 */
function claimAvailable(silent) {
  const level = getLevelForDistance(state.distanceM);
  const rewards = SEASON_PASS_REWARDS[monthIndexFromKey(state.lastResetMonth)] || [];
  const newly = [];
  for (let i = 0; i < level; i++) {
    const reward = rewards[i];
    if (!reward || state.claimed[reward.key]) continue;
    state.claimed[reward.key] = true;
    grantReward(reward);
    newly.push(reward.level);
  }
  if (newly.length) {
    saveState();
    if (!silent) showSeasonToast(`Уровень ${Math.max(...newly)} · награды получены`);
  }
  return newly;
}

/** Сброс раз в календарный месяц. Косметика и токены остаются у игрока. */
function checkMonthlyReset(silent = false) {
  const now = currentMonthKey();
  if (state.lastResetMonth === now) return false;
  const hadProgress = state.distanceM > 0 || Object.keys(state.claimed).length > 0;
  state.distanceM = 0;
  state.claimed = {};
  state.lastResetMonth = now;
  saveState();
  if (hadProgress && !silent) showSeasonToast('Сезонный пропуск сброшен');
  return true;
}

function addSeasonMeters(meters) {
  const delta = Number(meters);
  if (!Number.isFinite(delta) || delta <= 0) return 0;
  checkMonthlyReset(false);
  const beforeLevel = getLevelForDistance(state.distanceM);
  state.distanceM += delta;
  const afterLevel = getLevelForDistance(state.distanceM);
  if (afterLevel > beforeLevel) claimAvailable(false);
  saveState();
  return delta;
}

/** Дописывает в сезон только новый кусок текущего заезда. */
function creditSeasonPassDistance() {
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

function resetRunSeasonPass() {
  runCreditedM = 0;
  tickTimer = 0;
}

function tickSeasonPass(dt) {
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

/** Снимок для экрана пропуска: уровень, пробег, награды месяца. */
function getSeasonPass() {
  const monthIndex = monthIndexFromKey(state.lastResetMonth);
  const rewards = SEASON_PASS_REWARDS[monthIndex] || [];
  const level = getLevelForDistance(state.distanceM);
  const nextThresholdM = level >= SEASON_PASS_LEVELS ? null : SEASON_PASS_THRESHOLDS[level];
  const toNextM = nextThresholdM === null ? 0 : Math.max(0, nextThresholdM - state.distanceM);
  return {
    level,
    distanceM: state.distanceM,
    nextThresholdM,
    toNextM,
    progressPct: clampNumber((state.distanceM / SEASON_PASS_END_M) * 100, 0, 100),
    monthIndex,
    monthKey: state.lastResetMonth,
    resetLabel: nextResetLabel(state.lastResetMonth),
    freeTuningTokens: state.freeTuningTokens,
    towTokens: state.towTokens,
    unlockedCosmetics: state.unlockedCosmetics.slice(),
    claimedKeys: Object.keys(state.claimed),
    rewards: rewards.map((reward) => ({
      ...reward,
      items: reward.items.map((item) => ({ ...item })),
      claimed: !!state.claimed[reward.key]
    }))
  };
}

function syncSeasonPass() {
  checkMonthlyReset(false);
  claimAvailable(false);
}

function getFreeTuningTokens() {
  checkMonthlyReset(true);
  return state.freeTuningTokens;
}

function consumeFreeTuningToken() {
  checkMonthlyReset(true);
  if (state.freeTuningTokens <= 0) return false;
  state.freeTuningTokens -= 1;
  saveState();
  return true;
}

function getTowTokens() {
  checkMonthlyReset(true);
  return state.towTokens;
}

function consumeTowToken() {
  checkMonthlyReset(true);
  if (state.towTokens <= 0) return false;
  state.towTokens -= 1;
  saveState();
  return true;
}

export function initSeasonPass() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
  } catch {
    saved = null;
  }
  state = normalizeState(saved);
  syncUnlockedCosmetics();
  G.seasonPassActive = true;

  // Сначала месяц: прогресс прошлого сезона не должен приносить награды
  // нового. Оба шага на загрузке молчаливые, чтобы не спорить с меню.
  checkMonthlyReset(true);

  // Награды за уже достигнутые уровни (например, после сбоя перед
  // сохранением) выдаём молча, чтобы они не терялись.
  claimAvailable(true);

  G.getSeasonPass = getSeasonPass;
  G.syncSeasonPass = syncSeasonPass;
  G.creditSeasonPassDistance = creditSeasonPassDistance;
  G.resetRunSeasonPass = resetRunSeasonPass;
  G.tickSeasonPass = tickSeasonPass;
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

/* =========================================================================
 * СЕЗОННЫЙ ПРОПУСК
 * -------------------------------------------------------------------------
 * 21 уровень за суммарный пробег сезона. Каждый уровень набирается отдельно
 * с нуля: L1 — 5 000 м, L2 — 5 500 м, ..., L21 — 15 000 м (шаг 500 м).
 * Пробег сезона сбрасывается раз в календарный месяц. Награды (наклейки,
 * деньги, бесплатный тюнинг, жетон эвакуатора) нужно забирать вручную
 * нажатием на награду и они не отбираются при сбросе.
 * ========================================================================= */
import { G } from './state.js';
import { SEASON_STICKER_IDS, getSeasonSticker } from './seasonCosmetics.js';

const STORE_KEY = 'bajajGO_seasonPass';

export const SEASON_PASS_LEVELS = 21;
export const SEASON_PASS_START_M = 5000;
export const SEASON_PASS_STEP_M = 500;
export const SEASON_PASS_END_M = SEASON_PASS_START_M + (SEASON_PASS_LEVELS - 1) * SEASON_PASS_STEP_M;

/** Сколько метров нужно проехать для каждого уровня (каждый — с нуля). */
export const SEASON_PASS_LEVEL_DISTANCES = Array.from(
  { length: SEASON_PASS_LEVELS },
  (_, index) => SEASON_PASS_START_M + index * SEASON_PASS_STEP_M
);

/** Совместимость: те же значения, что и дистанция уровня. */
export const SEASON_PASS_THRESHOLDS = SEASON_PASS_LEVEL_DISTANCES;

/** @typedef {{ kind: 'sticker', id: string, name: string } | { kind: 'money', amount: number } | { kind: 'tuning', count: number } | { kind: 'tow', count: number }} SeasonRewardItem */
/** @typedef {{ month: number, level: number, key: string, items: SeasonRewardItem[] }} SeasonReward */
/** @typedef {{ version: number, level: number, progressM: number, lastResetMonth: string, claimed: Record<string, boolean>, unlockedCosmetics: string[], freeTuningTokens: number, towTokens: number }} SeasonPassState */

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
  return Math.max(100, Math.round((75 + level * 28 + month * 20) / 10) * 10);
}

function jackpotMoney(month) {
  return 800 + month * 50;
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

function levelNeedM(level) {
  if (level >= SEASON_PASS_LEVELS) return SEASON_PASS_LEVEL_DISTANCES[SEASON_PASS_LEVELS - 1];
  return SEASON_PASS_LEVEL_DISTANCES[Math.max(0, level)];
}

/** Старые кумулятивные пороги (v1): 5000, 5500, 6000... */
function oldLevelForDistance(distanceM) {
  let level = 0;
  for (let i = 0; i < SEASON_PASS_LEVEL_DISTANCES.length; i++) {
    if (distanceM >= SEASON_PASS_LEVEL_DISTANCES[i]) level = i + 1;
    else break;
  }
  return level;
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

  // Миграция v1 (кумулятивный distanceM) -> v2 (прогресс внутри уровня).
  // Сохраняем достигнутый уровень, но текущий уровень начинаем с нуля.
  let level = Math.floor(clampNumber(src.level, 0, SEASON_PASS_LEVELS));
  let progressM = clampNumber(src.progressM, 0, 100_000_000);
  if (src.version !== 2) {
    const oldDistanceM = clampNumber(src.distanceM, 0, 100_000_000);
    level = oldLevelForDistance(oldDistanceM);
    progressM = 0;
  }
  if (level >= SEASON_PASS_LEVELS) {
    level = SEASON_PASS_LEVELS;
    progressM = 0;
  } else {
    progressM = Math.min(progressM, levelNeedM(level));
  }

  return {
    version: 2,
    level,
    progressM,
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

let seasonToastEl = null;
let seasonToastTimer = null;

/** Небольшая плашка в стиле тоста достижений. */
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

function rewardForLevel(level) {
  const rewards = SEASON_PASS_REWARDS[monthIndexFromKey(state.lastResetMonth)] || [];
  return rewards[level - 1] || null;
}

/**
 * Забрать награду уровня вручную (нажатием в UI). Награда доступна только
 * когда уровень достигнут и ещё не забран.
 * @param {number|string} levelOrKey
 */
function claimSeasonReward(levelOrKey) {
  checkMonthlyReset(true);
  let reward = null;
  if (typeof levelOrKey === 'number') {
    reward = rewardForLevel(levelOrKey);
  } else if (typeof levelOrKey === 'string') {
    const rewards = SEASON_PASS_REWARDS[monthIndexFromKey(state.lastResetMonth)] || [];
    reward = rewards.find((r) => r.key === levelOrKey) || null;
  }
  if (!reward) return false;
  if (state.level < reward.level) return false;
  if (state.claimed[reward.key]) return false;
  state.claimed[reward.key] = true;
  grantReward(reward);
  saveState();
  showSeasonToast(`Уровень ${reward.level} · награда получена`);
  return true;
}

/** Сброс раз в календарный месяц. Косметика и токены остаются у игрока. */
function checkMonthlyReset(silent = false) {
  const now = currentMonthKey();
  if (state.lastResetMonth === now) return false;
  const hadProgress = state.level > 0 || state.progressM > 0 || Object.keys(state.claimed).length > 0;
  // Достигнутые, но не забранные награды прошлого месяца не сгорают: выдаём
  // их перед сбросом. Таблица — ещё прошлого месяца (lastResetMonth не сменён).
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

function addSeasonMeters(meters) {
  const delta = Number(meters);
  if (!Number.isFinite(delta) || delta <= 0) return 0;
  checkMonthlyReset(false);
  if (state.level >= SEASON_PASS_LEVELS) return 0;

  let remaining = delta;
  let opened = 0;
  while (remaining > 0 && state.level < SEASON_PASS_LEVELS) {
    const need = levelNeedM(state.level);
    const left = Math.max(0, need - state.progressM);
    if (remaining >= left) {
      remaining -= left;
      state.level += 1;
      state.progressM = 0;
      opened += 1;
    } else {
      state.progressM += remaining;
      remaining = 0;
    }
  }
  if (state.level >= SEASON_PASS_LEVELS) {
    state.level = SEASON_PASS_LEVELS;
    state.progressM = 0;
  }
  if (opened > 0) showSeasonToast(`Уровень ${state.level} открыт`);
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

/** Снимок для экрана пропуска: уровень, прогресс уровня, награды месяца. */
function getSeasonPass() {
  const monthIndex = monthIndexFromKey(state.lastResetMonth);
  const rewards = SEASON_PASS_REWARDS[monthIndex] || [];
  const level = state.level;
  const nextLevel = level < SEASON_PASS_LEVELS ? level + 1 : null;
  const levelNeed = level >= SEASON_PASS_LEVELS ? levelNeedM(SEASON_PASS_LEVELS - 1) : levelNeedM(level);
  const progressM = level >= SEASON_PASS_LEVELS ? levelNeed : Math.min(state.progressM, levelNeed);
  const toNextM = level >= SEASON_PASS_LEVELS ? 0 : Math.max(0, levelNeed - progressM);
  const claimableCount = rewards.filter((r) => level >= r.level && !state.claimed[r.key]).length;
  return {
    level,
    nextLevel,
    distanceM: progressM,
    progressM,
    levelNeedM: levelNeed,
    nextThresholdM: level >= SEASON_PASS_LEVELS ? null : levelNeed,
    toNextM,
    progressPct: clampNumber((progressM / Math.max(1, levelNeed)) * 100, 0, 100),
    monthIndex,
    monthKey: state.lastResetMonth,
    resetLabel: nextResetLabel(state.lastResetMonth),
    freeTuningTokens: state.freeTuningTokens,
    towTokens: state.towTokens,
    unlockedCosmetics: state.unlockedCosmetics.slice(),
    claimedKeys: Object.keys(state.claimed),
    claimableCount,
    rewards: rewards.map((reward) => ({
      ...reward,
      items: reward.items.map((item) => ({ ...item })),
      claimed: !!state.claimed[reward.key],
      claimable: level >= reward.level && !state.claimed[reward.key]
    }))
  };
}

function syncSeasonPass() {
  checkMonthlyReset(false);
  // Награды выдаются вручную по нажатию (claimSeasonReward).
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
  // нового. Молча, чтобы не спорить с меню.
  checkMonthlyReset(true);

  // Награды не забираются автоматически: игрок забирает их вручную в UI.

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

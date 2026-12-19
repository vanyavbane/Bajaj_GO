/* =========================================================================
 * ДВИЖОК ЭКОНОМИКИ: СЕЗОННЫЙ ПРОПУСК (чистая логика)
 * -------------------------------------------------------------------------
 * 21 уровень за суммарный пробег сезона. Каждый уровень набирается с нуля:
 * L1 — 5 000 м, L2 — 5 500 м, ..., L21 — 15 000 м (шаг 500 м).
 * Без DOM, localStorage и G — проверяется в seasonPass.check.ts.
 * ========================================================================= */

export const SEASON_PASS_LEVELS = 21;
export const SEASON_PASS_START_M = 5000;
export const SEASON_PASS_STEP_M = 500;
export const SEASON_PASS_END_M = SEASON_PASS_START_M + (SEASON_PASS_LEVELS - 1) * SEASON_PASS_STEP_M;
export const TOW_TOKEN_LEVEL = 10;
export const MONTHS_IN_YEAR = 12;

/** Сколько метров нужно проехать для каждого уровня (каждый — с нуля). */
export const SEASON_PASS_LEVEL_DISTANCES: readonly number[] = Array.from(
  { length: SEASON_PASS_LEVELS },
  (_, index) => SEASON_PASS_START_M + index * SEASON_PASS_STEP_M
);

/** Совместимость: те же значения, что и дистанция уровня. */
export const SEASON_PASS_THRESHOLDS: readonly number[] = SEASON_PASS_LEVEL_DISTANCES;

export type SeasonRewardItem =
  | { kind: 'sticker'; id: string; name: string }
  | { kind: 'money'; amount: number }
  | { kind: 'tuning'; count: number }
  | { kind: 'tow'; count: number };

export interface SeasonReward {
  month: number;
  level: number;
  key: string;
  items: SeasonRewardItem[];
}

export interface SeasonRewardView extends SeasonReward {
  claimed: boolean;
  claimable: boolean;
}

export interface SeasonPassState {
  version: 2;
  level: number;
  progressM: number;
  lastResetMonth: string;
  claimed: Record<string, boolean>;
  unlockedCosmetics: string[];
  freeTuningTokens: number;
  towTokens: number;
}

export interface SeasonPassSnapshot {
  level: number;
  nextLevel: number | null;
  distanceM: number;
  progressM: number;
  levelNeedM: number;
  nextThresholdM: number | null;
  toNextM: number;
  progressPct: number;
  monthIndex: number;
  monthKey: string;
  resetLabel: string;
  freeTuningTokens: number;
  towTokens: number;
  unlockedCosmetics: string[];
  claimedKeys: string[];
  claimableCount: number;
  rewards: SeasonRewardView[];
}

const BASE_REWARD_PATTERN = [
  'money', 'sticker', 'sticker', 'sticker', 'money',
  'sticker', 'tuning', 'sticker', 'sticker', 'money',
  'sticker', 'sticker', 'sticker', 'money', 'sticker',
  'tuning', 'sticker', 'sticker', 'sticker', 'sticker',
] as const;

export function moneyFor(month: number, level: number): number {
  return Math.max(100, Math.round((75 + level * 28 + month * 20) / 10) * 10);
}

export function jackpotMoney(month: number): number {
  return 800 + month * 50;
}

/**
 * Таблица 12 × 21. Косметика раздаётся последовательно из пула, поэтому
 * за год ни одна наклейка не повторяется, а деньги, тюнинг и жетоны
 * эвакуатора дополняют награды.
 */
export function buildSeasonPassRewards(
  stickerIds: readonly string[],
  resolveName: (id: string) => string
): SeasonReward[][] {
  const table: SeasonReward[][] = [];
  let stickerCursor = 0;

  for (let month = 0; month < MONTHS_IN_YEAR; month++) {
    const levels: SeasonReward[] = [];
    for (let level = 1; level <= SEASON_PASS_LEVELS; level++) {
      const kind = level === SEASON_PASS_LEVELS
        ? 'jackpot'
        : BASE_REWARD_PATTERN[(level - 1 + month * 3) % BASE_REWARD_PATTERN.length];
      const items: SeasonRewardItem[] = [];

      const addSticker = () => {
        if (!stickerIds.length) return;
        const id = stickerIds[stickerCursor % stickerIds.length];
        stickerCursor += 1;
        items.push({ kind: 'sticker', id, name: resolveName(id) || id });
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

export function currentMonthKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function monthIndexFromKey(key: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec(String(key || ''));
  if (!match) return 0;
  return (Number(match[1]) * 12 + (Number(match[2]) - 1)) % MONTHS_IN_YEAR;
}

export function nextResetLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  if (!match) return 'в конце месяца';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const next = new Date(year, month, 1);
  return next.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

function clampNumber(value: unknown, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function levelNeedM(level: number): number {
  if (level >= SEASON_PASS_LEVELS) return SEASON_PASS_LEVEL_DISTANCES[SEASON_PASS_LEVELS - 1];
  return SEASON_PASS_LEVEL_DISTANCES[Math.max(0, level)];
}

/** Старые кумулятивные пороги (v1): 5000, 5500, 6000... */
export function oldLevelForDistance(distanceM: number): number {
  let level = 0;
  for (let i = 0; i < SEASON_PASS_LEVEL_DISTANCES.length; i++) {
    if (distanceM >= SEASON_PASS_LEVEL_DISTANCES[i]) level = i + 1;
    else break;
  }
  return level;
}

export function normalizeSeasonPassState(
  raw: unknown,
  isKnownSticker: (id: string) => boolean,
  nowMonthKey: string = currentMonthKey()
): SeasonPassState {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawMonth = String(src.lastResetMonth || '');
  const lastResetMonth = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : nowMonthKey;

  const claimed: Record<string, boolean> = {};
  if (Array.isArray(src.claimed)) {
    for (const key of src.claimed) {
      if (typeof key === 'string') claimed[key] = true;
    }
  } else if (src.claimed && typeof src.claimed === 'object') {
    for (const [key, value] of Object.entries(src.claimed as Record<string, unknown>)) {
      if (value) claimed[key] = true;
    }
  }

  const unlockedCosmetics: string[] = [];
  if (Array.isArray(src.unlockedCosmetics)) {
    for (const id of src.unlockedCosmetics) {
      if (typeof id === 'string' && isKnownSticker(id) && !unlockedCosmetics.includes(id)) {
        unlockedCosmetics.push(id);
      }
    }
  }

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
    towTokens: Math.floor(clampNumber(src.towTokens, 0, 1000)),
  };
}

/** Прибавляет пройденные метры к прогрессу сезона (чистая функция). */
export function advanceSeasonMeters(
  state: SeasonPassState,
  meters: number
): { level: number; progressM: number; opened: number } {
  if (!Number.isFinite(meters) || meters <= 0 || state.level >= SEASON_PASS_LEVELS) {
    return { level: state.level, progressM: state.progressM, opened: 0 };
  }

  let level = state.level;
  let progressM = state.progressM;
  let remaining = meters;
  let opened = 0;

  while (remaining > 0 && level < SEASON_PASS_LEVELS) {
    const need = levelNeedM(level);
    const left = Math.max(0, need - progressM);
    if (remaining >= left) {
      remaining -= left;
      level += 1;
      progressM = 0;
      opened += 1;
    } else {
      progressM += remaining;
      remaining = 0;
    }
  }

  if (level >= SEASON_PASS_LEVELS) {
    level = SEASON_PASS_LEVELS;
    progressM = 0;
  }

  return { level, progressM, opened };
}

export function seasonPassSnapshot(
  state: SeasonPassState,
  rewardsTable: readonly (readonly SeasonReward[])[]
): SeasonPassSnapshot {
  const monthIndex = monthIndexFromKey(state.lastResetMonth);
  const rewards = rewardsTable[monthIndex] || [];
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
      claimed: Boolean(state.claimed[reward.key]),
      claimable: level >= reward.level && !state.claimed[reward.key],
    })),
  };
}

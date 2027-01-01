/* =========================================================================
 * ДВИЖОК ЭКОНОМИКИ: СЕЗОННЫЙ ПРОПУСК (чистая логика)
 * -------------------------------------------------------------------------
 * 21 уровень за суммарный пробег сезона. Каждый уровень набирается с нуля:
 * L1 — 5 000 м, L2 — 5 500 м, ..., L21 — 15 000 м (шаг 500 м).
 * Все переходы состояния (нормализация, начисление метров, смена месяца,
 * снимок для UI) чистые и не зависят от DOM, localStorage и G.
 * ========================================================================= */

import { SEASON_MONTH_KEY_RE, SEASON_PASS_MAX_LEVEL, type SeasonPassState } from '../save/schemas.ts';

export const SEASON_PASS_LEVELS = SEASON_PASS_MAX_LEVEL;
export const SEASON_PASS_START_M = 5000;
const SEASON_PASS_STEP_M = 500;
export const SEASON_PASS_END_M = SEASON_PASS_START_M + (SEASON_PASS_LEVELS - 1) * SEASON_PASS_STEP_M;
export const TOW_TOKEN_LEVEL = 10;
export const MONTHS_IN_YEAR = 12;

/** Сколько метров нужно проехать для каждого уровня (каждый — с нуля). */
export const SEASON_PASS_LEVEL_DISTANCES: readonly number[] = Array.from(
  { length: SEASON_PASS_LEVELS },
  (_, index) => SEASON_PASS_START_M + index * SEASON_PASS_STEP_M
);

export type SeasonRewardItem =
  | { kind: 'sticker'; id: string }
  | { kind: 'money'; amount: number }
  | { kind: 'tuning'; count: number }
  | { kind: 'tow'; count: number };

export interface SeasonReward {
  month: number;
  level: number;
  key: string;
  items: SeasonRewardItem[];
}

interface SeasonRewardView extends SeasonReward {
  claimed: boolean;
  claimable: boolean;
}

export interface SeasonPassSnapshot {
  level: number;
  nextLevel: number | null;
  completed: boolean;
  progressM: number;
  levelNeedM: number;
  progressPct: number;
  /** Текущий месяц сезона в формате YYYY-MM (или пустая строка до старта). */
  monthKey: string;
  /** Первый день текущего месяца сезона (для отображения названия сезона). */
  seasonDate: Date | null;
  /** Когда уровни начнутся с нуля. */
  resetAt: Date | null;
  freeTuningTokens: number;
  towTokens: number;
  claimableCount: number;
  rewards: SeasonRewardView[];
}

export interface SeasonRolloverResult {
  changed: boolean;
  /** true, если сбросился реальный прогресс прошлого месяца (не первый запуск). */
  resetPrevious: boolean;
  state: SeasonPassState;
  pendingRewards: SeasonReward[];
  hadProgress: boolean;
}

const BASE_REWARD_PATTERN = [
  'money',
  'sticker',
  'sticker',
  'sticker',
  'money',
  'sticker',
  'tuning',
  'sticker',
  'sticker',
  'money',
  'sticker',
  'sticker',
  'sticker',
  'money',
  'sticker',
  'tuning',
  'sticker',
  'sticker',
  'sticker',
  'sticker',
] as const;

function moneyFor(month: number, level: number): number {
  return Math.max(100, Math.round((75 + level * 28 + month * 20) / 10) * 10);
}

function jackpotMoney(month: number): number {
  return 800 + month * 50;
}

/**
 * Таблица 12 × 21. Косметика раздаётся последовательно из пула, поэтому
 * за год ни одна наклейка не повторяется, а деньги, тюнинг и жетоны
 * эвакуатора дополняют награды.
 */
export function buildSeasonPassRewards(stickerIds: readonly string[]): SeasonReward[][] {
  const table: SeasonReward[][] = [];
  let stickerCursor = 0;

  for (let month = 0; month < MONTHS_IN_YEAR; month++) {
    const levels: SeasonReward[] = [];
    for (let level = 1; level <= SEASON_PASS_LEVELS; level++) {
      const kind =
        level === SEASON_PASS_LEVELS
          ? 'jackpot'
          : BASE_REWARD_PATTERN[(level - 1 + month * 3) % BASE_REWARD_PATTERN.length];
      const items: SeasonRewardItem[] = [];

      const addSticker = () => {
        if (!stickerIds.length) return;
        const id = stickerIds[stickerCursor % stickerIds.length];
        stickerCursor += 1;
        items.push({ kind: 'sticker', id });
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

function parseMonthKey(key: string): { year: number; month: number } | null {
  const raw = String(key || '');
  if (!SEASON_MONTH_KEY_RE.test(raw)) return null;
  const year = Number(raw.slice(0, 4));
  const month = Number(raw.slice(5, 7));
  return { year, month };
}

/** Индекс месяца в таблице наград 0..11; при битом ключе безопасно возвращает 0. */
export function monthIndexFromKey(key: string): number {
  const parsed = parseMonthKey(key);
  if (!parsed) return 0;
  const raw = (parsed.year * MONTHS_IN_YEAR + (parsed.month - 1)) % MONTHS_IN_YEAR;
  return (raw + MONTHS_IN_YEAR) % MONTHS_IN_YEAR;
}

/** Первый день текущего месяца сезона; null — месяц ещё не записан. */
function seasonStartDate(monthKey: string): Date | null {
  const parsed = parseMonthKey(monthKey);
  return parsed ? new Date(parsed.year, parsed.month - 1, 1) : null;
}

/** Первый день следующего месяца; null — месяц ещё не записан. */
function nextReset(monthKey: string): Date | null {
  const parsed = parseMonthKey(monthKey);
  return parsed ? new Date(parsed.year, parsed.month, 1) : null;
}

function levelNeedM(level: number): number {
  if (level >= SEASON_PASS_LEVELS) return SEASON_PASS_LEVEL_DISTANCES[SEASON_PASS_LEVELS - 1];
  return SEASON_PASS_LEVEL_DISTANCES[Math.max(0, Math.floor(level))];
}

function safeNonNegativeInt(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/**
 * Приводит состояние пропуска к строгим инвариантам:
 * - `level` всегда в `0..SEASON_PASS_LEVELS`
 * - на максимуме `progressM === 0`
 * - излишек `progressM >= levelNeedM(level)` переносится в уровни без потерь
 * - `lastResetMonth` либо валидный `YYYY-MM`, либо `''`.
 */
export function normalizeSeasonState(state: SeasonPassState): SeasonPassState {
  let level = Math.min(SEASON_PASS_LEVELS, safeNonNegativeInt(state.level));
  let progressM = Number.isFinite(state.progressM) && state.progressM > 0 ? state.progressM : 0;

  while (level < SEASON_PASS_LEVELS) {
    const need = levelNeedM(level);
    if (progressM < need) break;
    progressM -= need;
    level += 1;
  }

  if (level >= SEASON_PASS_LEVELS) {
    level = SEASON_PASS_LEVELS;
    progressM = 0;
  }

  const lastResetMonth = parseMonthKey(state.lastResetMonth) ? state.lastResetMonth : '';
  return {
    level,
    progressM,
    lastResetMonth,
    claimed: { ...state.claimed },
    freeTuningTokens: safeNonNegativeInt(state.freeTuningTokens),
    towTokens: safeNonNegativeInt(state.towTokens),
  };
}

/** Прибавляет пройденные метры к прогрессу сезона (чистая функция с защитой от переполнения). */
export function advanceSeasonMeters(
  state: SeasonPassState,
  meters: number
): { level: number; progressM: number; opened: number } {
  const base = normalizeSeasonState(state);
  const startLevel = base.level;

  if (!Number.isFinite(meters) || meters <= 0 || base.level >= SEASON_PASS_LEVELS) {
    return { level: base.level, progressM: base.progressM, opened: 0 };
  }

  const next = normalizeSeasonState({ ...base, progressM: base.progressM + meters });
  return {
    level: next.level,
    progressM: next.progressM,
    opened: Math.max(0, next.level - startLevel),
  };
}

export function isRewardClaimable(state: Pick<SeasonPassState, 'level' | 'claimed'>, reward: SeasonReward): boolean {
  return state.level >= reward.level && state.claimed[reward.key] !== true;
}

/**
 * Чистый переход на новый календарный месяц.
 * - Первый запуск (`lastResetMonth === ''`): просто привязывает текущий месяц без сброса прогресса.
 * - Смена месяца: собирает незабранные награды прошлого сезона и начинает уровни с 0,
 *   сохраняя жетоны тюнинга и эвакуатора.
 */
export function rolloverSeasonMonth(
  state: SeasonPassState,
  nowMonthKey: string,
  rewardsTable: readonly (readonly SeasonReward[])[]
): SeasonRolloverResult {
  const normalized = normalizeSeasonState(state);
  if (!parseMonthKey(nowMonthKey) || normalized.lastResetMonth === nowMonthKey) {
    return { changed: false, resetPrevious: false, state: normalized, pendingRewards: [], hadProgress: false };
  }

  if (!normalized.lastResetMonth) {
    return {
      changed: true,
      resetPrevious: false,
      state: { ...normalized, lastResetMonth: nowMonthKey },
      pendingRewards: [],
      hadProgress: false,
    };
  }

  const prevMonthRewards = rewardsTable[monthIndexFromKey(normalized.lastResetMonth)] ?? [];
  const pendingRewards = prevMonthRewards.filter((reward) => isRewardClaimable(normalized, reward));
  const hadProgress = normalized.level > 0 || normalized.progressM > 0;

  return {
    changed: true,
    resetPrevious: true,
    state: {
      ...normalized,
      level: 0,
      progressM: 0,
      claimed: {},
      lastResetMonth: nowMonthKey,
    },
    pendingRewards,
    hadProgress,
  };
}

export function seasonPassSnapshot(
  state: SeasonPassState,
  rewardsTable: readonly (readonly SeasonReward[])[]
): SeasonPassSnapshot {
  const safe = normalizeSeasonState(state);
  const completed = safe.level >= SEASON_PASS_LEVELS;
  const need = levelNeedM(safe.level);
  const progressM = completed ? need : Math.min(safe.progressM, need);
  const monthRewards = rewardsTable[monthIndexFromKey(safe.lastResetMonth)] ?? [];
  const rewards: SeasonRewardView[] = monthRewards.map((reward) => ({
    ...reward,
    claimed: safe.claimed[reward.key] === true,
    claimable: isRewardClaimable(safe, reward),
  }));
  const claimableCount = rewards.reduce((sum, reward) => sum + (reward.claimable ? 1 : 0), 0);

  return {
    level: safe.level,
    nextLevel: completed ? null : safe.level + 1,
    completed,
    progressM,
    levelNeedM: need,
    progressPct: completed ? 100 : Math.max(0, Math.min(100, (progressM / need) * 100)),
    monthKey: safe.lastResetMonth,
    seasonDate: seasonStartDate(safe.lastResetMonth),
    resetAt: nextReset(safe.lastResetMonth),
    freeTuningTokens: safe.freeTuningTokens,
    towTokens: safe.towTokens,
    claimableCount,
    rewards,
  };
}

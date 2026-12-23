/* =========================================================================
 * ДВИЖОК ЭКОНОМИКИ: СЕЗОННЫЙ ПРОПУСК (чистая логика)
 * -------------------------------------------------------------------------
 * 21 уровень за суммарный пробег сезона. Каждый уровень набирается с нуля:
 * L1 — 5 000 м, L2 — 5 500 м, ..., L21 — 15 000 м (шаг 500 м).
 * Без DOM, localStorage и G — проверяется в seasonPass.check.ts.
 * ========================================================================= */

import type { SeasonPassState } from '../save/schemas.ts';

export const SEASON_PASS_LEVELS = 21;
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

interface SeasonRewardView extends SeasonReward {
  claimed: boolean;
  claimable: boolean;
}

export interface SeasonPassSnapshot {
  level: number;
  nextLevel: number | null;
  progressM: number;
  levelNeedM: number;
  progressPct: number;
  resetLabel: string;
  freeTuningTokens: number;
  towTokens: number;
  rewards: SeasonRewardView[];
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
export function buildSeasonPassRewards(
  stickerIds: readonly string[],
  resolveName: (id: string) => string
): SeasonReward[][] {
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

function nextResetLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  if (!match) return 'в конце месяца';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const next = new Date(year, month, 1);
  return next.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

function levelNeedM(level: number): number {
  if (level >= SEASON_PASS_LEVELS) return SEASON_PASS_LEVEL_DISTANCES[SEASON_PASS_LEVELS - 1];
  return SEASON_PASS_LEVEL_DISTANCES[Math.max(0, level)];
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
  const { level, claimed } = state;
  const done = level >= SEASON_PASS_LEVELS;
  const need = levelNeedM(level);
  const progressM = done ? need : Math.min(state.progressM, need);
  return {
    level,
    nextLevel: done ? null : level + 1,
    progressM,
    levelNeedM: need,
    progressPct: (progressM / need) * 100,
    resetLabel: nextResetLabel(state.lastResetMonth),
    freeTuningTokens: state.freeTuningTokens,
    towTokens: state.towTokens,
    rewards: rewardsTable[monthIndexFromKey(state.lastResetMonth)].map((reward) => ({
      ...reward,
      claimed: claimed[reward.key] === true,
      claimable: level >= reward.level && !claimed[reward.key],
    })),
  };
}

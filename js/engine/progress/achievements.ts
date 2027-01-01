/* =========================================================================
 * ДВИЖОК ПРОГРЕССА: ДОСТИЖЕНИЯ (чистая логика)
 * -------------------------------------------------------------------------
 * Единая таблица правил: что считаем (value), пороги уровней (levels) и
 * единица отображения (unit). Тексты локализации привязаны через
 * ACHIEVEMENT_KEYS (js/i18n/achievementKeys.ts).
 * Чистый модуль: без DOM, localStorage и G — проверяется в achievements.check.ts.
 * ========================================================================= */
import type { PlayerStats } from '../save/schemas.ts';
import { BIOMES } from '../world/biomes.ts';

export type AchievementUnit = 'm' | 'kmh' | 's';

interface AchievementDef {
  id: string;
  icon: string;
  /** Единица показа: метры, км/ч, секунды или штуки. */
  unit?: AchievementUnit;
  /** Порог каждого уровня по возрастанию. Один порог — достижение без уровней: есть или нет. */
  levels: readonly number[];
  value: (stats: PlayerStats) => number;
}

/** Пробег в одном биоме, метры: пять уровней у каждого. */
const BIOME_KM = [5000, 20000, 60000, 150000, 400000] as const;

const TABLE = [
  {
    id: 'pilot',
    icon: '🪽',
    unit: 'm',
    levels: [1000, 5000, 15000, 50000, 150000],
    value: (s) => s.flightDistanceM,
  },
  {
    id: 'closeCall',
    icon: '⚡',
    levels: [3, 8, 15, 30, 50],
    value: (s) => s.maxCombo,
  },
  {
    id: 'dealer',
    icon: '🔧',
    levels: [1, 5, 15, 40, 100],
    value: (s) => s.stoRepairs,
  },
  {
    id: 'towCalled',
    icon: '🚚',
    levels: [1, 3, 10, 25, 50],
    value: (s) => s.fuelTowCalls,
  },
  {
    id: 'towRefused',
    icon: '💰',
    levels: [1, 3, 10, 25, 50],
    value: (s) => s.fuelTowRefusals,
  },
  {
    id: 'collector',
    icon: '🏍️',
    levels: [1, 2, 4, 7, 12],
    value: (s) => s.bikesBought,
  },
  {
    id: 'courier',
    icon: '📦',
    levels: [1, 10, 30, 75, 150],
    value: (s) => s.successfulDeliveries,
  },
  {
    id: 'trucker',
    icon: '🛣️',
    unit: 'm',
    levels: [10000, 50000, 150000, 500000, 1500000],
    value: (s) => Object.values(s.biomeDistanceM).reduce((sum, m) => sum + (Number.isFinite(m) && m > 0 ? m : 0), 0),
  },
  {
    id: 'petersburger',
    icon: '🌉',
    unit: 'm',
    levels: BIOME_KM,
    value: (s) => s.biomeDistanceM.embankment ?? 0,
  },
  {
    id: 'forester',
    icon: '🌲',
    unit: 'm',
    levels: BIOME_KM,
    value: (s) => s.biomeDistanceM.forest ?? 0,
  },
  {
    id: 'disturber',
    icon: '🏙️',
    unit: 'm',
    levels: BIOME_KM,
    value: (s) => s.biomeDistanceM.city ?? 0,
  },
  {
    id: 'mountaineer',
    icon: '⛰️',
    unit: 'm',
    levels: BIOME_KM,
    value: (s) => s.biomeDistanceM.mountain ?? 0,
  },
  {
    id: 'mkadWarrior',
    icon: '🛣️',
    unit: 'm',
    levels: BIOME_KM,
    value: (s) => s.biomeDistanceM.mkad ?? 0,
  },
  {
    id: 'speedDemon',
    icon: '🏁',
    unit: 'kmh',
    levels: [80, 120, 160, 220, 300],
    value: (s) => s.maxSpeedKmh,
  },
  {
    id: 'leftTurner',
    icon: '↗️',
    levels: [1, 10, 30, 75, 150],
    value: (s) => s.rampChoices,
  },
  {
    id: 'wheelieRider',
    icon: '🐐',
    unit: 'm',
    levels: [200, 1000, 3000, 8000, 20000],
    value: (s) => s.wheelieDistanceM,
  },
  {
    id: 'stoppieRider',
    icon: '🛑',
    unit: 'm',
    levels: [200, 1000, 3000, 8000, 20000],
    value: (s) => s.stoppieDistanceM,
  },
  {
    id: 'flipper',
    icon: '🤸',
    levels: [1, 10, 40, 120, 300],
    value: (s) => s.flips,
  },
  {
    id: 'worm',
    icon: '🪱',
    unit: 'm',
    levels: [500, 2000, 6000, 20000, 60000],
    value: (s) => s.tunnelDistanceM,
  },
  {
    id: 'mirrorWorld',
    icon: '🪞',
    levels: [10, 50, 100, 250, 500],
    value: (s) => s.chirks,
  },
  {
    id: 'overdriveMaster',
    icon: '🔥',
    unit: 's',
    levels: [5, 12, 25, 45, 75],
    value: (s) => s.maxOverdriveHoldS,
  },
  {
    id: 'traveler',
    icon: '🧭',
    levels: [1],
    value: (s) => (BIOMES.every((b) => s.biomesVisited[b.id]) ? 1 : 0),
  },
] as const satisfies readonly AchievementDef[];

export type AchievementId = (typeof TABLE)[number]['id'];
export type Achievement = AchievementDef & { id: AchievementId };

export const ACHIEVEMENTS: readonly Achievement[] = TABLE;

export interface AchievementSnapshot {
  id: AchievementId;
  icon: string;
  unit?: AchievementUnit;
  value: number;
  level: number;
  maxLevel: number;
  done: boolean;
  inProgress: boolean;
  locked: boolean;
  singleStep: boolean;
  nextThreshold: number | null;
  progressPct: number;
}

export interface AchievementsSummary {
  opened: number;
  maxed: number;
  total: number;
}

const ROMAN_LEVELS = ['—', 'I', 'II', 'III', 'IV', 'V'] as const;

export function achievementRoman(level: number): string {
  if (!Number.isFinite(level) || level <= 0) return ROMAN_LEVELS[0];
  const idx = Math.floor(level);
  return idx < ROMAN_LEVELS.length ? ROMAN_LEVELS[idx] : String(idx);
}

/** Сколько порогов взято: 0 — ещё закрыто. */
export function achievementLevel(value: number, levels: readonly number[]): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  let level = 0;
  while (level < levels.length && value >= levels[level]) level += 1;
  return level;
}

/** Полный расчёт состояния одного достижения для UI и проверок. */
export function achievementProgress(def: Achievement, stats: PlayerStats): AchievementSnapshot {
  const raw = def.value(stats);
  const value = Number.isFinite(raw) && raw > 0 ? raw : 0;
  const maxLevel = def.levels.length;
  const level = achievementLevel(value, def.levels);
  const done = level >= maxLevel;
  const singleStep = maxLevel <= 1;
  const prevThreshold = level > 0 ? def.levels[level - 1] : 0;
  const nextThreshold = done ? null : def.levels[level];
  const span = nextThreshold !== null ? Math.max(1e-6, nextThreshold - prevThreshold) : 1;
  const progressPct = done ? 100 : Math.max(0, Math.min(100, ((value - prevThreshold) / span) * 100));

  return {
    id: def.id,
    icon: def.icon,
    unit: def.unit,
    value,
    level,
    maxLevel,
    done,
    inProgress: level > 0 && !done,
    locked: level === 0,
    singleStep,
    nextThreshold,
    progressPct,
  };
}

export function achievementSnapshots(stats: PlayerStats): AchievementSnapshot[] {
  return ACHIEVEMENTS.map((def) => achievementProgress(def, stats));
}

export function achievementsSummary(stats: PlayerStats): AchievementsSummary {
  let opened = 0;
  let maxed = 0;
  for (const def of ACHIEVEMENTS) {
    const lvl = achievementLevel(def.value(stats), def.levels);
    if (lvl > 0) opened += 1;
    if (lvl >= def.levels.length) maxed += 1;
  }
  return { opened, maxed, total: ACHIEVEMENTS.length };
}

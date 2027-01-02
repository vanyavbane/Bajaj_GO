/**
 * Счётчики игрока за всё время и уровни достижений по ним.
 * Чистые правила и расчёт прогресса — js/engine/progress/achievements.ts.
 */

import { biomeDominant } from './biomeState.js';
import {
  ACHIEVEMENTS,
  type AchievementId,
  type AchievementSnapshot,
  type AchievementsSummary,
  achievementLevel,
  achievementSnapshots,
  achievementsSummary,
} from './engine/progress/achievements.js';
import { SAVE_KEYS } from './engine/save/keys.js';
import { emptyStats, type PlayerStats, PlayerStatsSave } from './engine/save/schemas.js';
import { createStoreSignal } from './engine/store.js';
import { BIOMES } from './engine/world/biomes.js';
import { ACHIEVEMENT_KEYS } from './i18n/achievementKeys.js';
import { t } from './i18n/index.js';
import { world } from './roads/world.js';
import { readSave, writeJsonStorage } from './storage.js';
import { onAchievementUnlock } from './ui/toast.js';

const STATS_KEY = SAVE_KEYS.playerStats;

export const playerStatsSignal = createStoreSignal();

/** Счётчики. Менять — через track и trackMax: они следят за достижениями. */
export let playerStats: PlayerStats = emptyStats();

let dirty = false;
const levels = new Map<AchievementId, number>();

/** Взятый уровень достижения, 0 — закрыто. */
export const levelOf = (id: AchievementId): number => levels.get(id) ?? 0;

export function getAchievementSnapshots(): AchievementSnapshot[] {
  return achievementSnapshots(playerStats);
}

export function getAchievementsSummary(): AchievementsSummary {
  return achievementsSummary(playerStats);
}

function updateLevels(announce: boolean): void {
  for (const { id, icon, value, levels: steps } of ACHIEVEMENTS) {
    const level = achievementLevel(value(playerStats), steps);
    if (level === levelOf(id)) continue;
    levels.set(id, level);
    if (announce && level > 0) onAchievementUnlock({ title: t(ACHIEVEMENT_KEYS[id].title), icon });
  }
}

function changed(): void {
  dirty = true;
  updateLevels(true);
  playerStatsSignal.notify();
}

type Counter = { [K in keyof PlayerStats]: PlayerStats[K] extends number ? K : never }[keyof PlayerStats];

export function track(counter: Counter, amount = 1): void {
  if (!Number.isFinite(amount) || amount <= 0) return;
  playerStats[counter] += amount;
  changed();
}

export function trackMax(counter: 'maxCombo' | 'maxSpeedKmh' | 'maxOverdriveHoldS', value: number): void {
  if (!Number.isFinite(value) || value <= playerStats[counter]) return;
  playerStats[counter] = value;
  changed();
}

export function trackBiomeVisit(index: number): void {
  const biome = BIOMES[index];
  if (!biome || playerStats.biomesVisited[biome.id]) return;
  playerStats.biomesVisited[biome.id] = true;
  changed();
}

/** Метры заезда достаются биому, где байк сейчас. */
export function addBiomeMeters(meters: number): void {
  if (!Number.isFinite(meters) || meters <= 0) return;
  const biome = BIOMES[biomeDominant] ?? BIOMES[0];
  if (!biome) return;
  playerStats.biomeDistanceM[biome.id] = (playerStats.biomeDistanceM[biome.id] ?? 0) + meters;
  changed();
}

export function savePlayerStats(): void {
  if (dirty && writeJsonStorage(STATS_KEY, playerStats)) dirty = false;
}

export function initPlayerStats(): void {
  playerStats = readSave(STATS_KEY, PlayerStatsSave, emptyStats());
  dirty = false;
  // Биомы, где игрок бывал до появления статистики, помнит план дорог.
  BIOMES.forEach(({ id }, i) => {
    if (world.plan.visits[i] > 0) playerStats.biomesVisited[id] = true;
  });
  updateLevels(false);
  playerStatsSignal.notify();
}

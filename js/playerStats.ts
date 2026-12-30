/**
 * Счётчики игрока за всё время и уровни достижений по ним.
 */

import { biomeDominant } from './biomeState.js';
import { ACHIEVEMENTS, type AchievementId, achievementLevel } from './engine/progress/achievements.js';
import { emptyStats, type PlayerStats, PlayerStatsSave } from './engine/save/schemas.js';
import { BIOMES } from './engine/world/biomes.js';
import { ACHIEVEMENT_KEYS } from './i18n/achievementKeys.js';
import { t } from './i18n/index.js';
import { world } from './roads/world.js';
import { readSave, writeJsonStorage } from './storage.js';
import { onAchievementUnlock } from './ui/toast.js';

const STATS_KEY = 'bajajGO_playerStats';

/** Счётчики. Менять — через track и trackMax: они следят за достижениями. */
export let playerStats: PlayerStats;

let dirty = false;
const levels = new Map<AchievementId, number>();

/** Взятый уровень достижения, 0 — закрыто. */
export const levelOf = (id: AchievementId): number => levels.get(id) ?? 0;

export const openAchievements = (): number => ACHIEVEMENTS.filter(({ id }) => levelOf(id) > 0).length;

function updateLevels(announce: boolean): void {
  for (const { id, icon, value, levels: steps } of ACHIEVEMENTS) {
    const level = achievementLevel(value(playerStats), steps);
    if (level === levelOf(id)) continue;
    levels.set(id, level);
    if (announce) onAchievementUnlock({ title: t(ACHIEVEMENT_KEYS[id].title), icon });
  }
}

function changed(): void {
  dirty = true;
  updateLevels(true);
}

type Counter = { [K in keyof PlayerStats]: PlayerStats[K] extends number ? K : never }[keyof PlayerStats];

export function track(counter: Counter, amount = 1): void {
  if (amount <= 0) return;
  playerStats[counter] += amount;
  changed();
}

export function trackMax(counter: 'maxCombo' | 'maxSpeedKmh' | 'maxOverdriveHoldS', value: number): void {
  if (value <= playerStats[counter]) return;
  playerStats[counter] = value;
  changed();
}

export function trackBiomeVisit(index: number): void {
  const { id } = BIOMES[index];
  if (playerStats.biomesVisited[id]) return;
  playerStats.biomesVisited[id] = true;
  changed();
}

/** Метры заезда достаются биому, где байк сейчас. */
export function addBiomeMeters(meters: number): void {
  const { id } = BIOMES[biomeDominant];
  playerStats.biomeDistanceM[id] = (playerStats.biomeDistanceM[id] ?? 0) + meters;
  changed();
}

export function savePlayerStats(): void {
  if (dirty && writeJsonStorage(STATS_KEY, playerStats)) dirty = false;
}

export function initPlayerStats(): void {
  playerStats = readSave(STATS_KEY, PlayerStatsSave, emptyStats());
  // Биомы, где игрок бывал до появления статистики, помнит план дорог.
  BIOMES.forEach(({ id }, i) => {
    if (world.plan.visits[i] > 0) playerStats.biomesVisited[id] = true;
  });
  updateLevels(false);
}

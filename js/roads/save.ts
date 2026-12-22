/* =========================================================================
 * ДОРОГИ: ПЛАН МЕЖДУ ЗАЕЗДАМИ
 * -------------------------------------------------------------------------
 * Текущий биом, визиты и пробег всех заездов: bajajGO_roadPlan (v2).
 * Старые ключи (bajajGO_currentBiome, _visitCounts, _biomeKm) читаются один
 * раз и переводятся в план (js/engine/road/plan.ts). Пишется при смене биома
 * и вместе с остальным прогрессом заезда (js/progress.ts).
 * ========================================================================= */
import { ROAD_PLAN_KEY, readPlan, storePlan, visitAfter } from '../engine/road/plan.js';
import { G } from '../state.js';
import { readStorage as readRawStorage, writeJsonStorage } from '../storage.js';
import { world } from './world.js';
import { onBiomeEntered } from '../biome.js';

const LEGACY_KEYS = {
  currentBiome: 'bajajGO_currentBiome',
  visitCounts: 'bajajGO_visitCounts',
  biomeKm: 'bajajGO_biomeKm',
};

function readStorage(key: string): unknown {
  const raw = readRawStorage(key);
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/** План из сохранения в world.plan. Без визитов текущий биом считается посещённым. */
export function loadPlan(): void {
  const saved = readPlan({
    roadPlan: readStorage(ROAD_PLAN_KEY),
    currentBiome: readStorage(LEGACY_KEYS.currentBiome),
    visitCounts: readStorage(LEGACY_KEYS.visitCounts),
    biomeKm: readStorage(LEGACY_KEYS.biomeKm),
  });
  const plan = world.plan;
  plan.biome = saved.biome;
  plan.visits = saved.visits.some((n) => n > 0) ? saved.visits : visitAfter(saved.visits, saved.biome);
  plan.odometer = saved.odometer;
  G.currentBiome = plan.biome;
}

export function persist(): void {
  writeJsonStorage(ROAD_PLAN_KEY, storePlan(world.plan));
}

/** Байк въехал в другой биом: план запоминает визит, остальные модули узнают через хук. */
export function noteBiome(here: number): void {
  const plan = world.plan;
  if (here === plan.biome) return;
  plan.biome = here;
  plan.visits = visitAfter(plan.visits, here);
  G.currentBiome = here;
  onBiomeEntered(here);
  persist();
}

/** Общий пробег: по нему план следующего заезда выбирает зону. */
export function addOdometer(meters: number): void {
  world.plan.odometer += meters;
}

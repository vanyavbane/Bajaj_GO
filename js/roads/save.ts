/* =========================================================================
 * ДОРОГИ: ПЛАН МЕЖДУ ЗАЕЗДАМИ
 * -------------------------------------------------------------------------
 * Текущий биом, визиты и пробег всех заездов: bajajGO_roadPlan (v2).
 * Старые ключи (bajajGO_currentBiome, _visitCounts, _biomeKm) читаются один
 * раз и переводятся в план (js/engine/road/plan.ts). Пишется на ходу раз
 * в SAVE_EVERY_S, при смене биома, в конце заезда и когда вкладку закрыли.
 * ========================================================================= */
import { ROAD_PLAN_KEY, readPlan, storePlan, visitAfter } from '../engine/road/plan.js';
import { G } from '../state.js';
import { readStorage as readRawStorage, writeJsonStorage } from '../storage.js';
import { world } from './world.js';
import { onBiomeEntered } from '../biome.js';

export let visitCounts: number[];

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
  visitCounts = plan.visits;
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
  visitCounts = plan.visits;
  onBiomeEntered(here);
  persist();
}

/** Метры этого заезда зачисляются в план, когда заезд кончился. */
export function creditRun(): void {
  world.plan.odometer += Math.max(0, G.playerS);
  persist();
}

/** Сохранение, когда вкладку закрыли или спрятали. */
export function bindPersistence(): void {
  addEventListener('pagehide', persist);
  addEventListener('beforeunload', persist);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') persist();
  });
}

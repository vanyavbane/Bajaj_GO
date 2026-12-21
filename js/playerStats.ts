import { G } from './state.js';
import { readJsonStorage, writeJsonStorage } from './storage.js';
import { BIOMES } from './engine/world/biomes.js';
import { ACHIEVEMENT_DEFS, evaluateAchievements } from './achievements.js';
import { onAchievementUnlock } from './ui/achievementToast.js';
import { biomeDominant } from './biome.js';
import { ownedBikes } from './catalog.js';
import { visitCounts } from './roads/save.js';

/**
 * Статистика игрока и вычисление достижений.
 */
const STATS_KEY = 'bajajGO_playerStats';
const BIOME_IDS = BIOMES.map((b) => b.id);

interface RawStats {
  flightDistanceM: number;
  wheelieDistanceM: number;
  stoppieDistanceM: number;
  maxCombo: number;
  maxSpeedKmh: number;
  stoRepairs: number;
  fuelTowCalls: number;
  fuelTowRefusals: number;
  bikesBought: number;
  successfulDeliveries: number;
  biomeDistanceM: Record<string, number>;
  biomesVisited: Record<string, boolean>;
  rampChoices: number;
  /** Метры по одометру в биоме «Тоннель». */
  tunnelDistanceM: number;
  /** Чирки о борта машин и кромку дороги. */
  chirks: number;
}

function emptyBiomeMap(fill = 0): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of BIOME_IDS) out[id] = fill;
  return out;
}

function emptyBiomeFlags(fill = false): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const id of BIOME_IDS) out[id] = fill;
  return out;
}

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toNonNegativeInt(v: unknown, fallback = 0): number {
  return Math.max(0, Math.floor(toNum(v, fallback)));
}

function toNonNegativeNum(v: unknown, fallback = 0): number {
  return Math.max(0, toNum(v, fallback));
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

/** `bikesOwned` — сколько мотоциклов в гараже: из него выводим покупки для старых сохранений. */
function normalizeStats(raw: unknown, bikesOwned = 1): RawStats {
  const src = asRecord(raw);
  const biomeDistanceM = emptyBiomeMap(0);
  const rawBiomeDist = asRecord(src.biomeDistanceM);
  for (const id of BIOME_IDS) biomeDistanceM[id] = toNonNegativeNum(rawBiomeDist[id], 0);

  const biomesVisited = emptyBiomeFlags(false);
  const rawVisited = asRecord(src.biomesVisited);
  for (const id of BIOME_IDS) biomesVisited[id] = Boolean(rawVisited[id]);

  return {
    flightDistanceM: toNonNegativeNum(src.flightDistanceM, 0),
    wheelieDistanceM: toNonNegativeNum(src.wheelieDistanceM, 0),
    stoppieDistanceM: toNonNegativeNum(src.stoppieDistanceM, 0),
    maxCombo: toNonNegativeInt(src.maxCombo, 0),
    maxSpeedKmh: toNonNegativeNum(src.maxSpeedKmh, 0),
    stoRepairs: toNonNegativeInt(src.stoRepairs, 0),
    fuelTowCalls: toNonNegativeInt(src.fuelTowCalls, 0),
    fuelTowRefusals: toNonNegativeInt(src.fuelTowRefusals, 0),
    bikesBought: toNonNegativeInt(src.bikesBought, Math.max(0, bikesOwned - 1)),
    successfulDeliveries: toNonNegativeInt(src.successfulDeliveries, 0),
    biomeDistanceM,
    biomesVisited,
    tunnelDistanceM: toNonNegativeNum(src.tunnelDistanceM, 0),
    chirks: toNonNegativeInt(src.chirks, 0),
    // Съезды на развязке. До графа дорог это был «левый поворот на развилке»:
    // старый счётчик переносится, чтобы прогресс достижения не пропал.
    rampChoices: toNonNegativeInt(src.rampChoices ?? src.forkLeftChoices, 0),
  };
}

/** Снимок статистики с вычисленными достижениями. */
export type PlayerStatsSnapshot = ReturnType<typeof snapshotStats>;

let stats = normalizeStats(null);
let runBiomeCreditedM = 0;
let saveTimer = 0;
let dirty = false;
let ready = false;
const prevAch = new Map<string, { level: number; unlocked: boolean }>();

function snapshotStats() {
  const base = {
    ...stats,
    biomeDistanceM: { ...stats.biomeDistanceM },
    biomesVisited: { ...stats.biomesVisited },
    totalBiomeDistanceM: BIOME_IDS.reduce((sum, id) => sum + (stats.biomeDistanceM[id] || 0), 0),
    allBiomesVisited: BIOME_IDS.every((id) => Boolean(stats.biomesVisited[id])),
  };
  return { ...base, achievements: evaluateAchievements(base) };
}

export function savePlayerStats(force = false): void {
  if (!force && !dirty) return;
  if (writeJsonStorage(STATS_KEY, snapshotStats())) dirty = false;
}

function seedPrevAchievements(list: ReturnType<typeof evaluateAchievements>): void {
  prevAch.clear();
  for (const a of list || []) prevAch.set(a.id, { level: a.level || 0, unlocked: Boolean(a.unlocked) });
}

function checkAchievementUnlocks(): void {
  if (!ready) return;
  const snap = snapshotStats();
  const list = Array.isArray(snap.achievements) ? snap.achievements : [];
  for (const a of list) {
    const prev = prevAch.get(a.id) || { level: 0, unlocked: false };
    const levelUp = (a.level || 0) > (prev.level || 0);
    const unlockedNow = Boolean(a.unlocked) && !prev.unlocked;
    if (levelUp || unlockedNow) {
      const def = ACHIEVEMENT_DEFS.find((d) => d.id === a.id);
      if (def) {
        onAchievementUnlock({ title: def.title, icon: def.icon });
      }
    }
    prevAch.set(a.id, { level: a.level || 0, unlocked: Boolean(a.unlocked) });
  }
}

function markDirty(): void {
  dirty = true;
  checkAchievementUnlocks();
}

export function getPlayerStats(): PlayerStatsSnapshot {
  return snapshotStats();
}

export function trackMaxCombo(combo: number): void {
  const n = toNonNegativeInt(combo, 0);
  if (n > stats.maxCombo) {
    stats.maxCombo = n;
    markDirty();
  }
}

export function trackMaxSpeed(speedKmh: number): void {
  const n = toNonNegativeNum(speedKmh, 0);
  if (n > stats.maxSpeedKmh) {
    stats.maxSpeedKmh = n;
    markDirty();
  }
}

export function trackFlightDistance(meters: number): void {
  const n = toNonNegativeNum(meters, 0);
  if (n <= 0) return;
  stats.flightDistanceM += n;
  markDirty();
}

export function trackWheelieDistance(meters: number): void {
  const n = toNonNegativeNum(meters, 0);
  if (n <= 0) return;
  stats.wheelieDistanceM += n;
  markDirty();
}

export function trackStoppieDistance(meters: number): void {
  const n = toNonNegativeNum(meters, 0);
  if (n <= 0) return;
  stats.stoppieDistanceM += n;
  markDirty();
}

export function trackTunnelDistance(meters: number): void {
  const n = toNonNegativeNum(meters, 0);
  if (n <= 0) return;
  stats.tunnelDistanceM += n;
  markDirty();
}
export function trackChirk(): void {
  stats.chirks += 1;
  markDirty();
}
export function trackStoRepair(): void {
  stats.stoRepairs += 1;
  markDirty();
}
export function trackFuelTowCall(): void {
  stats.fuelTowCalls += 1;
  markDirty();
}
export function trackFuelTowRefusal(): void {
  stats.fuelTowRefusals += 1;
  markDirty();
}
export function trackBikeBought(): void {
  stats.bikesBought += 1;
  markDirty();
}
export function trackSuccessfulDelivery(): void {
  stats.successfulDeliveries += 1;
  markDirty();
}
export function trackRampChoice(): void {
  stats.rampChoices += 1;
  markDirty();
}

export function trackBiomeVisitByIndex(index: number): void {
  const biome = BIOMES[index];
  if (!biome) return;
  if (!stats.biomesVisited[biome.id]) {
    stats.biomesVisited[biome.id] = true;
    markDirty();
  }
}

function trackAllBiomeVisitsFromCounts(): void {
  const counts = visitCounts;
  if (!Array.isArray(counts)) return;
  for (let i = 0; i < BIOMES.length; i++) {
    if ((counts[i] || 0) > 0) trackBiomeVisitByIndex(i);
  }
}

export function creditRunBiomeDistance(): void {
  const km = toNonNegativeNum(G.distance, 0);
  const meters = km * 1000;
  const delta = meters - runBiomeCreditedM;
  if (delta <= 0.05) return;
  runBiomeCreditedM = meters;

  const idx = Number.isInteger(biomeDominant) ? biomeDominant : G.currentBiome;
  const biome = BIOMES[idx];
  if (!biome) return;
  stats.biomeDistanceM[biome.id] = toNonNegativeNum(stats.biomeDistanceM[biome.id], 0) + delta;
  markDirty();
}

export function resetRunPlayerStats(): void {
  runBiomeCreditedM = 0;
}

export function tickPlayerStats(dt: number): void {
  if (!G.started || G.ended) return;
  creditRunBiomeDistance();
  saveTimer += dt;
  if (saveTimer >= 2.5) {
    saveTimer = 0;
    savePlayerStats();
  }
}

/** Загружает статистику, подписывается на развязки и закрытие страницы. */
export function initPlayerStats(): void {
  const saved = readJsonStorage<unknown>(STATS_KEY, null);
  if (saved) stats = normalizeStats(saved, ownedBikes.length);

  addEventListener('pagehide', () => {
    creditRunBiomeDistance();
    savePlayerStats(true);
  });
  addEventListener('beforeunload', () => {
    creditRunBiomeDistance();
    savePlayerStats(true);
  });
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      creditRunBiomeDistance();
      savePlayerStats(true);
    }
  });

  // Засчитываем уже посещённые биомы из существующих счётчиков.
  trackAllBiomeVisitsFromCounts();
  seedPrevAchievements(snapshotStats().achievements);
  ready = true;
  savePlayerStats(true);
}

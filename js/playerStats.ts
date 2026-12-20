import { G } from './state.js';
import { readJsonStorage, writeJsonStorage } from './storage.js';
import { BIOMES } from './engine/world/biomes.js';
import { ACHIEVEMENT_DEFS, evaluateAchievements } from './achievements.js';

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

function normalizeStats(raw: unknown): RawStats {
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
    bikesBought: toNonNegativeInt(src.bikesBought, Math.max(0, (G.ownedBikes?.length || 1) - 1)),
    successfulDeliveries: toNonNegativeInt(src.successfulDeliveries, 0),
    biomeDistanceM,
    biomesVisited,
    // Съезды на развязке. До графа дорог это был «левый поворот на развилке»:
    // старый счётчик переносится, чтобы прогресс достижения не пропал.
    rampChoices: toNonNegativeInt(src.rampChoices ?? src.forkLeftChoices, 0),
  };
}

export function initPlayerStats(): void {
  let stats = normalizeStats(null);
  let runBiomeCreditedM = 0;
  let saveTimer = 0;
  let dirty = false;
  let ready = false;
  const prevAch = new Map<string, { level: number; unlocked: boolean }>();

  const saved = readJsonStorage<unknown>(STATS_KEY, null);
  if (saved) stats = normalizeStats(saved);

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

  function saveStats(force = false): void {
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
        if (def && typeof G.onAchievementUnlock === 'function') {
          G.onAchievementUnlock({
            id: def.id,
            title: def.title,
            icon: def.icon,
            level: a.level || 0,
            unlocked: Boolean(a.unlocked),
            type: def.type,
          });
        }
      }
      prevAch.set(a.id, { level: a.level || 0, unlocked: Boolean(a.unlocked) });
    }
  }

  function markDirty(): void {
    dirty = true;
    checkAchievementUnlocks();
  }

  function getPlayerStats() {
    return snapshotStats();
  }

  function trackMaxCombo(combo: number): void {
    const n = toNonNegativeInt(combo, 0);
    if (n > stats.maxCombo) { stats.maxCombo = n; markDirty(); }
  }

  function trackMaxSpeed(speedKmh: number): void {
    const n = toNonNegativeNum(speedKmh, 0);
    if (n > stats.maxSpeedKmh) { stats.maxSpeedKmh = n; markDirty(); }
  }

  function trackFlightDistance(meters: number): void {
    const n = toNonNegativeNum(meters, 0);
    if (n <= 0) return;
    stats.flightDistanceM += n;
    markDirty();
  }

  function trackWheelieDistance(meters: number): void {
    const n = toNonNegativeNum(meters, 0);
    if (n <= 0) return;
    stats.wheelieDistanceM += n;
    markDirty();
  }

  function trackStoppieDistance(meters: number): void {
    const n = toNonNegativeNum(meters, 0);
    if (n <= 0) return;
    stats.stoppieDistanceM += n;
    markDirty();
  }

  function trackStoRepair(): void { stats.stoRepairs += 1; markDirty(); }
  function trackFuelTowCall(): void { stats.fuelTowCalls += 1; markDirty(); }
  function trackFuelTowRefusal(): void { stats.fuelTowRefusals += 1; markDirty(); }
  function trackBikeBought(): void { stats.bikesBought += 1; markDirty(); }
  function trackSuccessfulDelivery(): void { stats.successfulDeliveries += 1; markDirty(); }
  function trackRampChoice(): void { stats.rampChoices += 1; markDirty(); }

  function trackBiomeVisitByIndex(index: number): void {
    const biome = BIOMES[index];
    if (!biome) return;
    if (!stats.biomesVisited[biome.id]) {
      stats.biomesVisited[biome.id] = true;
      markDirty();
    }
  }

  function trackAllBiomeVisitsFromCounts(): void {
    const counts = G.visitCounts;
    if (!Array.isArray(counts)) return;
    for (let i = 0; i < BIOMES.length; i++) {
      if ((counts[i] || 0) > 0) trackBiomeVisitByIndex(i);
    }
  }

  function creditRunBiomeDistance(): void {
    const km = toNonNegativeNum(G.distance, 0);
    const meters = km * 1000;
    const delta = meters - runBiomeCreditedM;
    if (delta <= 0.05) return;
    runBiomeCreditedM = meters;

    const idx = Number.isInteger(G.biomeDominant) ? G.biomeDominant : G.currentBiome;
    const biome = BIOMES[idx];
    if (!biome) return;
    stats.biomeDistanceM[biome.id] = toNonNegativeNum(stats.biomeDistanceM[biome.id], 0) + delta;
    markDirty();
  }

  function resetRunPlayerStats(): void {
    runBiomeCreditedM = 0;
  }

  function tickPlayerStats(dt: number): void {
    if (!G.started || G.ended) return;
    creditRunBiomeDistance();
    saveTimer += dt;
    if (saveTimer >= 2.5) {
      saveTimer = 0;
      saveStats();
    }
  }

  G.getPlayerStats = getPlayerStats;
  G.trackMaxCombo = trackMaxCombo;
  G.trackMaxSpeed = trackMaxSpeed;
  G.trackFlightDistance = trackFlightDistance;
  G.trackWheelieDistance = trackWheelieDistance;
  G.trackStoppieDistance = trackStoppieDistance;
  G.trackStoRepair = trackStoRepair;
  G.trackFuelTowCall = trackFuelTowCall;
  G.trackFuelTowRefusal = trackFuelTowRefusal;
  G.trackBikeBought = trackBikeBought;
  G.trackSuccessfulDelivery = trackSuccessfulDelivery;
  G.trackBiomeVisitByIndex = trackBiomeVisitByIndex;
  // Байк ушёл с шоссе на съезд развязки.
  G.onRoadHandoff = (event) => {
    if (event.kind === 'diverge') trackRampChoice();
  };
  G.creditRunBiomeDistance = creditRunBiomeDistance;
  G.resetRunPlayerStats = resetRunPlayerStats;
  G.tickPlayerStats = tickPlayerStats;
  G.savePlayerStats = (force = false) => saveStats(force);

  addEventListener('pagehide', () => { creditRunBiomeDistance(); saveStats(true); });
  addEventListener('beforeunload', () => { creditRunBiomeDistance(); saveStats(true); });
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { creditRunBiomeDistance(); saveStats(true); }
  });

  // Засчитываем уже посещённые биомы из существующих счётчиков.
  trackAllBiomeVisitsFromCounts();
  seedPrevAchievements(snapshotStats().achievements);
  ready = true;
  saveStats(true);
}

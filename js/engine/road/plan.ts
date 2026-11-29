/**
 * План маршрута: какие биомы ждут на развязке.
 * Пара {straight, exit} фиксируется, когда шоссе построено, а не когда игрок выбрал.
 * Поэтому у шоссе B есть биом, даже если на него не съехали, и его видно с моста.
 */

import { BIOMES, storedBiomeIndex, storedVisits, transitionIndexes } from '../world/biomes.ts';

/** Две дороги развязки. Порядок — как на баннере: прямо, направо. */
export interface ZoneChoice {
  straight: number;
  exit: number;
}

const TRANSITIONS = transitionIndexes();

function onRoute(b: number): boolean {
  return !!BIOMES[b]?.route;
}

/**
 * Пара биомов после текущего. Биом, где уже было два визита, уступает место,
 * если остаётся другой допустимый. Пара всегда из двух разных биомов маршрута.
 */
export function biomeChoices(current: number, visits: readonly number[]): ZoneChoice {
  const cur = Math.max(0, Math.min(BIOMES.length - 1, Math.round(current)));
  const allowed = (TRANSITIONS[cur] ?? TRANSITIONS[0] ?? []).filter((b) => b !== cur);
  const seen = (b: number): number => {
    const n = Number(visits[b]);
    return Number.isFinite(n) ? n : 0;
  };
  let pool = allowed.filter((b) => onRoute(b) && seen(b) < 2);
  if (pool.length === 0) pool = allowed.filter(onRoute);
  if (pool.length === 0) pool = BIOMES.map((_, index) => index).filter((b) => b !== cur && onRoute(b));

  let first = pool[0] ?? 0;
  let second: number | undefined = pool[1];
  if (second == null) {
    const rest: number[] = [];
    for (let b = 0; b < BIOMES.length; b++) if (b !== cur && b !== first && onRoute(b)) rest.push(b);
    rest.sort((a, b) => seen(a) - seen(b) || a - b);
    second = rest[0];
  }
  if (second == null || second === first || !onRoute(second)) {
    const alternate = allowed.find((b) => b !== first && onRoute(b));
    second = alternate ?? BIOMES.findIndex((_, index) => index !== first && onRoute(index));
  }
  if (!onRoute(first)) first = BIOMES.findIndex((_, index) => index !== cur && onRoute(index));
  return { straight: first, exit: second };
}

/** Счётчики после въезда в биом. Больше двух не копится. */
export function visitAfter(visits: readonly number[], biome: number): number[] {
  const next = visits.slice();
  next[biome] = Math.min(2, (next[biome] ?? 0) + 1);
  return next;
}

/** Новое сохранение плана. Старое (`bajajGO_biomePlan`) читается один раз и больше не пишется. */
export const ROAD_PLAN_KEY = 'bajajGO_roadPlan';

export interface StoredRoadPlan {
  v: 2;
  /** Биом шоссе, на котором стоит игрок. */
  biome: string;
  visits: Record<string, number>;
  /** Сколько метров пройдено всего: зоны, очки, километраж. */
  odometer: number;
}

export interface RoadPlanState {
  biome: number;
  visits: number[];
  odometer: number;
}

function visitRecord(visits: readonly number[]): Record<string, number> {
  const out: Record<string, number> = {};
  BIOMES.forEach((biome, index) => {
    out[biome.id] = visits[index] ?? 0;
  });
  return out;
}

export function storePlan(state: RoadPlanState): StoredRoadPlan {
  return {
    v: 2,
    biome: BIOMES[state.biome]?.id ?? BIOMES[0]!.id,
    visits: visitRecord(state.visits),
    odometer: Math.max(0, state.odometer),
  };
}

export interface LegacySave {
  /** bajajGO_roadPlan, если он уже есть. */
  roadPlan?: unknown;
  /** bajajGO_currentBiome */
  currentBiome?: unknown;
  /** bajajGO_visitCounts */
  visitCounts?: unknown;
  /** bajajGO_biomeKm, в километрах */
  biomeKm?: unknown;
}

/**
 * План из сохранения. Новый ключ главнее. Из старых ключей берутся биом,
 * визиты и километраж: развилки и выборы старого плана в новом графе смысла не имеют.
 */
export function readPlan(save: LegacySave): RoadPlanState {
  const fresh = save.roadPlan as Partial<StoredRoadPlan> | null | undefined;
  if (fresh && typeof fresh === 'object' && fresh.v === 2) {
    const biome = storedBiomeIndex(fresh.biome);
    const odometer = Number(fresh.odometer);
    return {
      biome: biome ?? 0,
      visits: storedVisits(fresh.visits),
      odometer: Number.isFinite(odometer) && odometer > 0 ? odometer : 0,
    };
  }
  const biome = storedBiomeIndex(save.currentBiome);
  const km = Number(save.biomeKm);
  return {
    biome: biome ?? 0,
    visits: storedVisits(save.visitCounts),
    odometer: Number.isFinite(km) && km > 0 ? km * 1000 : 0,
  };
}

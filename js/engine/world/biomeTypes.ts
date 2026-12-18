/** Типы каталога локаций: что описывает одна запись. Сами записи — в biomes.ts. */

import type { LaneSet } from '../road/lanes.ts';
import type { Wave } from '../road/profile.ts';

export const TRAFFIC_MODELS = [
  'sedan',
  'hatchback',
  'crossover',
  'taxi',
  'suv',
  'gazelle_flatbed',
  'gazelle_van',
  'kamaz',
  'truck',
  'bus',
  'qute_traffic',
] as const;

export type TrafficModel = (typeof TRAFFIC_MODELS)[number];

export type BiomeId = 'city' | 'field' | 'forest' | 'mountain' | 'mkad' | 'embankment' | 'cable_bridge' | 'tunnel';

/** Кто рисует локацию. `slots` — общий пул в biome.js, остальные — свой модуль. */
export const BIOME_DECORS = ['roadside', 'slots', 'forest', 'mountain', 'embankment', 'cable_bridge', 'tunnel'] as const;
export type BiomeDecor = (typeof BIOME_DECORS)[number];

export interface BiomeTraffic {
  count: number;
  pref: readonly TrafficModel[];
}

/** Волны плана и профиля. Из них profile.ts считает значение и обе производные. */
export interface BiomeRoad {
  x: readonly Wave[];
  y: readonly Wave[];
}

/** Зелёный указатель над дорогой. */
export interface BiomeSign {
  title: string;
  subtitle: string;
}

/** Сколько процедурных щитов собирает roadside.js. Индекс в `boards` меньше этого числа. */
export const PROCEDURAL_BOARDS = 9;

/** Множители неба поверх времени суток. Цвета — 0xRRGGBB. */
export interface BiomeSky {
  top: number;
  mid: number;
  bot: number;
  fog: number;
  cloud: number;
  fogMul: number;
  cloudY: number;
  cloudScale: number;
}

export interface BiomeDef {
  id: BiomeId;
  name: string;
  icon: string;
  sub: string;
  short: string;
  accent: number;
  lanes: number;
  oncoming: number;
  laneWidth: number;
  speeds: readonly number[];
  sceneryScale: number;
  /** Кто рисует обочину. Город и слоты не делят один модуль с лесом. */
  decor: BiomeDecor;
  /** Цвет земли, 0xRRGGBB. */
  ground: number;
  road: BiomeRoad;
  sky: BiomeSky;
  /** 2 — съезды МКАД с двумя стрелками, 1 — табличка локации. */
  signArrows: 1 | 2;
  signs: readonly BiomeSign[];
  /** Индексы процедурных щитов этой локации. */
  boards: readonly number[];
  /**
   * false — запись собрана, но в развилку не входит.
   * Так набережная остаётся в каталоге, пока берег не доделан.
   */
  route: boolean;
  traffic: BiomeTraffic;
}

/** Дорога биома. Полосы — то, из чего она собрана. Остальное повторяет их. */
export interface LaneLayout extends LaneSet {
  id: BiomeId;
}

/** Профиль дороги в одной точке s. */
export interface RoadSample {
  id: BiomeId;
  x: number;
  dx: number;
  ddx: number;
  y: number;
  dy: number;
  ddy: number;
}

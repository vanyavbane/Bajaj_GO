/**
 * Чистая логика дорожного лута: семейства мотоциклов, каталог хлама/деталей/редких модулей
 * и вероятности выпадения по биому. Без DOM и Three.js — проверяется в Node (`loot.check.ts`).
 */

import type { BiomeId } from './biomeTypes.ts';

/** Пять линеек техники Bajaj, под которые падают запчасти на трассе. */
export type BikeFamily = 'boxer' | 'pulsar' | 'avenger' | 'dominar' | 'qute';

export const BIKE_FAMILIES: readonly BikeFamily[] = ['boxer', 'pulsar', 'avenger', 'dominar', 'qute'];

/** Редкость / тип предмета на трассе — определяет 3D-модель, подсветку и применение в гараже. */
export type LootTier = 'scrap' | 'family' | 'rare';

export interface BikeFamilyMeta {
  id: BikeFamily;
  /** Короткое название линейки (бренд-латиница, едино для всех локалей). */
  label: string;
  /** Иконка из packages/design/icons.ts. */
  icon: string;
  /** Акцентный цвет для 3D-подсветки на трассе. */
  accentHex: number;
}

export const BIKE_FAMILY_META: Readonly<Record<BikeFamily, BikeFamilyMeta>> = {
  boxer: { id: 'boxer', label: 'Boxer', icon: 'gear', accentHex: 0xd4a017 },
  pulsar: { id: 'pulsar', label: 'Pulsar', icon: 'lightning-charge', accentHex: 0xe53935 },
  avenger: { id: 'avenger', label: 'Avenger', icon: 'wind', accentHex: 0xab6cff },
  dominar: { id: 'dominar', label: 'Dominar', icon: 'rocket-takeoff', accentHex: 0x4caf50 },
  qute: { id: 'qute', label: 'Qute', icon: 'ev-front', accentHex: 0x00bcd4 },
};

/** Ключи локализации предметов дорожного лута (синхронизированы с js/i18n/ru.ts). */
type LootNameKey =
  | 'lootScrapBolt'
  | 'lootScrapWire'
  | 'lootScrapGasket'
  | 'lootScrapMuffler'
  | 'lootPartBoxer'
  | 'lootPartPulsar'
  | 'lootPartAvenger'
  | 'lootPartDominar'
  | 'lootPartQute'
  | 'lootRareBoxerCarb'
  | 'lootRarePulsarSprocket'
  | 'lootRareAvengerWind'
  | 'lootRareDominarBrakes'
  | 'lootRareQuteTires';

export interface LootItemDef {
  id: string;
  tier: LootTier;
  /** Линейка техники или null для универсального дорожного хлама. */
  family: BikeFamily | null;
  /** Для редких модулей — конкретный id улучшения из tuningCatalog. */
  upgradeId: string | null;
  /** Сколько шагов счётчика тюнинга добавляет одна деталь (0 для хлама). */
  tuningProgress: number;
  /** Сколько универсальных ремдеталей даёт разбор на верстаке. */
  repairParts: number;
  /** Цена продажи на скупке в гараже, ₽. */
  sellPrice: number;
  /** Иконка из packages/design/icons.ts. */
  icon: string;
  /** Ключ локализации названия предмета. */
  nameKey: LootNameKey;
}

/**
 * Каталог дорожного лута:
 * - 4 вида универсального хлама («шлак»): на разбор в ремдетали или продажу за рубли;
 * - 5 узлов по семействам: +1 к любому незавершённому тюнингу этой линейки, либо разбор/продажа;
 * - 5 редких тюнинг-комплектов: +1..+2 к профильному апгрейду линейки, либо много ремдеталей/рублей.
 */
export const LOOT_CATALOG: readonly LootItemDef[] = [
  // --- Универсальный дорожный хлам («шлак») ---
  {
    id: 'scrap_bolt',
    tier: 'scrap',
    family: null,
    upgradeId: null,
    tuningProgress: 0,
    repairParts: 1,
    sellPrice: 40,
    icon: 'wrench',
    nameKey: 'lootScrapBolt',
  },
  {
    id: 'scrap_wire',
    tier: 'scrap',
    family: null,
    upgradeId: null,
    tuningProgress: 0,
    repairParts: 1,
    sellPrice: 50,
    icon: 'link-45deg',
    nameKey: 'lootScrapWire',
  },
  {
    id: 'scrap_gasket',
    tier: 'scrap',
    family: null,
    upgradeId: null,
    tuningProgress: 0,
    repairParts: 1,
    sellPrice: 60,
    icon: 'circle',
    nameKey: 'lootScrapGasket',
  },
  {
    id: 'scrap_muffler',
    tier: 'scrap',
    family: null,
    upgradeId: null,
    tuningProgress: 0,
    repairParts: 2,
    sellPrice: 85,
    icon: 'tools',
    nameKey: 'lootScrapMuffler',
  },

  // --- Полезные детали по линейкам мотоциклов ---
  {
    id: 'part_boxer',
    tier: 'family',
    family: 'boxer',
    upgradeId: null,
    tuningProgress: 1,
    repairParts: 2,
    sellPrice: 120,
    icon: 'gear',
    nameKey: 'lootPartBoxer',
  },
  {
    id: 'part_pulsar',
    tier: 'family',
    family: 'pulsar',
    upgradeId: null,
    tuningProgress: 1,
    repairParts: 2,
    sellPrice: 150,
    icon: 'lightning-charge',
    nameKey: 'lootPartPulsar',
  },
  {
    id: 'part_avenger',
    tier: 'family',
    family: 'avenger',
    upgradeId: null,
    tuningProgress: 1,
    repairParts: 2,
    sellPrice: 170,
    icon: 'wind',
    nameKey: 'lootPartAvenger',
  },
  {
    id: 'part_dominar',
    tier: 'family',
    family: 'dominar',
    upgradeId: null,
    tuningProgress: 1,
    repairParts: 3,
    sellPrice: 240,
    icon: 'rocket-takeoff',
    nameKey: 'lootPartDominar',
  },
  {
    id: 'part_qute',
    tier: 'family',
    family: 'qute',
    upgradeId: null,
    tuningProgress: 1,
    repairParts: 3,
    sellPrice: 220,
    icon: 'ev-front',
    nameKey: 'lootPartQute',
  },

  // --- Редкие профильные тюнинг-наборы ---
  {
    id: 'rare_boxer_carb',
    tier: 'rare',
    family: 'boxer',
    upgradeId: 'carb_replace',
    tuningProgress: 2,
    repairParts: 4,
    sellPrice: 280,
    icon: 'gear',
    nameKey: 'lootRareBoxerCarb',
  },
  {
    id: 'rare_pulsar_sprocket',
    tier: 'rare',
    family: 'pulsar',
    upgradeId: 'speed_sprocket',
    tuningProgress: 2,
    repairParts: 4,
    sellPrice: 340,
    icon: 'link-45deg',
    nameKey: 'lootRarePulsarSprocket',
  },
  {
    id: 'rare_avenger_wind',
    tier: 'rare',
    family: 'avenger',
    upgradeId: 'windshield',
    tuningProgress: 2,
    repairParts: 4,
    sellPrice: 320,
    icon: 'moisture',
    nameKey: 'lootRareAvengerWind',
  },
  {
    id: 'rare_dominar_brakes',
    tier: 'rare',
    family: 'dominar',
    upgradeId: 'new_brakes',
    tuningProgress: 2,
    repairParts: 5,
    sellPrice: 400,
    icon: 'stop-circle',
    nameKey: 'lootRareDominarBrakes',
  },
  {
    id: 'rare_qute_tires',
    tier: 'rare',
    family: 'qute',
    upgradeId: 'wide_tires',
    tuningProgress: 1,
    repairParts: 5,
    sellPrice: 460,
    icon: 'vinyl',
    nameKey: 'lootRareQuteTires',
  },
];

const BY_ID = new Map<string, LootItemDef>(LOOT_CATALOG.map((item) => [item.id, item]));
const SCRAP_ITEMS = LOOT_CATALOG.filter((item) => item.tier === 'scrap');
const FAMILY_ITEMS = new Map<BikeFamily, LootItemDef>(
  LOOT_CATALOG.filter((item) => item.tier === 'family' && item.family !== null).map((item) => [
    item.family as BikeFamily,
    item,
  ])
);
const RARE_ITEMS = new Map<BikeFamily, LootItemDef>(
  LOOT_CATALOG.filter((item) => item.tier === 'rare' && item.family !== null).map((item) => [
    item.family as BikeFamily,
    item,
  ])
);

export function lootItemById(id: string): LootItemDef | undefined {
  return BY_ID.get(id);
}

/** Определяет линейку техники по id из bikeCatalog. Walker и неизвестные — null. */
export function bikeFamily(bikeId: string): BikeFamily | null {
  if (bikeId.startsWith('boxer')) return 'boxer';
  if (bikeId === 'ns125' || bikeId === 'ns200' || bikeId === 'n250' || bikeId.startsWith('pulsar')) return 'pulsar';
  if (bikeId.startsWith('avenger')) return 'avenger';
  if (bikeId.startsWith('dominar')) return 'dominar';
  if (bikeId.startsWith('qute')) return 'qute';
  return null;
}

/** Подходит ли предмет для вложения в конкретное улучшение данного мотоцикла. */
export function lootMatchesUpgrade(item: LootItemDef, bikeId: string, upgradeId: string): boolean {
  if (item.tuningProgress <= 0 || item.family === null) return false;
  const fam = bikeFamily(bikeId);
  if (fam !== item.family) return false;
  if (item.upgradeId !== null && item.upgradeId !== upgradeId) return false;
  return true;
}

/**
 * Находит лучший предмет со склада для данного мотоцикла и улучшения:
 * сначала редкий профильный модуль, затем общую деталь линейки.
 */
export function bestStashLootForUpgrade(
  stash: Readonly<Record<string, number>>,
  bikeId: string,
  upgradeId: string
): LootItemDef | null {
  let fallback: LootItemDef | null = null;
  for (const item of LOOT_CATALOG) {
    if ((stash[item.id] ?? 0) <= 0) continue;
    if (!lootMatchesUpgrade(item, bikeId, upgradeId)) continue;
    if (item.tier === 'rare') return item;
    fallback ??= item;
  }
  return fallback;
}

/** Веса выпадения линеек по биому: везде можно найти всё, но каждый биом чуть щедрее на «своих». */
const BIOME_FAMILY_WEIGHTS: Readonly<Record<BiomeId, Readonly<Record<BikeFamily, number>>>> = {
  city: { boxer: 2, pulsar: 4, avenger: 2, dominar: 2, qute: 4 },
  field: { boxer: 5, pulsar: 2, avenger: 3, dominar: 1, qute: 2 },
  forest: { boxer: 4, pulsar: 2, avenger: 4, dominar: 2, qute: 1 },
  mountain: { boxer: 1, pulsar: 3, avenger: 3, dominar: 5, qute: 1 },
  mkad: { boxer: 1, pulsar: 4, avenger: 2, dominar: 5, qute: 2 },
  embankment: { boxer: 2, pulsar: 3, avenger: 4, dominar: 2, qute: 3 },
  cable_bridge: { boxer: 1, pulsar: 3, avenger: 2, dominar: 5, qute: 3 },
  tunnel: { boxer: 2, pulsar: 4, avenger: 2, dominar: 4, qute: 2 },
};

/** Шанс редкого модуля чуть выше на скоростных и сложных участках. */
const HIGH_TIER_BIOMES: ReadonlySet<BiomeId> = new Set(['mountain', 'mkad', 'cable_bridge', 'tunnel']);

function clampUnit(roll: number): number {
  if (!Number.isFinite(roll)) return 0.5;
  return Math.max(0, Math.min(0.999999, roll));
}

function pickWeightedFamily(biome: BiomeId, roll: number): BikeFamily {
  const weights = BIOME_FAMILY_WEIGHTS[biome];
  let total = 0;
  for (const fam of BIKE_FAMILIES) total += weights[fam];
  let cursor = clampUnit(roll) * total;
  for (const fam of BIKE_FAMILIES) {
    cursor -= weights[fam];
    if (cursor < 0) return fam;
  }
  return BIKE_FAMILIES[BIKE_FAMILIES.length - 1];
}

/** Выбирает редкость дорожного подбора по биому и случайному числу [0, 1). */
export function rollLootTier(biome: BiomeId, roll: number): LootTier {
  const r = clampUnit(roll);
  const rareCut = HIGH_TIER_BIOMES.has(biome) ? 0.22 : 0.15;
  const familyCut = rareCut + 0.37;
  if (r < rareCut) return 'rare';
  if (r < familyCut) return 'family';
  return 'scrap';
}

/** Полностью детерминированный бросок дорожного лута по биому и двум числам [0, 1). */
export function rollRoadLoot(biome: BiomeId, tierRoll: number, itemRoll: number): LootItemDef {
  const tier = rollLootTier(biome, tierRoll);
  if (tier === 'scrap') {
    const idx = Math.floor(clampUnit(itemRoll) * SCRAP_ITEMS.length);
    return SCRAP_ITEMS[idx];
  }
  const fam = pickWeightedFamily(biome, itemRoll);
  if (tier === 'rare') return RARE_ITEMS.get(fam) as LootItemDef;
  return FAMILY_ITEMS.get(fam) as LootItemDef;
}

/**
 * Каталог локаций. Имя — идентичность записи: полосы, волны дороги, земля,
 * небо и развилка лежат здесь. Порядок массива — только номер в сохранении
 * (текущий биом, счётчики посещений, план зон). Новую локацию добавляют
 * в конец, не в середину.
 */

import { roadFrom, type LanePiece } from '../road/lanes.ts';
import { cos, sin } from '../road/profile.ts';
import { defineBiome } from './defineBiome.ts';
import { TRAFFIC_MODELS } from './biomeTypes.ts';
import type { BiomeDef, BiomeId, BiomeSign, LaneLayout, TrafficModel } from './biomeTypes.ts';

export * from './biomeTypes.ts';

const BIOME_IDS = [
  'city',
  'field',
  'forest',
  'mountain',
  'mkad',
  'embankment',
  'cable_bridge',
  'tunnel',
] as const satisfies readonly BiomeId[];

const ALL_BOARDS = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;

/** Город и МКАД делят один список съездов, чтобы щиты не разъехались. */
const RING_SIGNS: readonly BiomeSign[] = [
  { title: 'САДОВОД · 14 КМ', subtitle: 'МЕГА БЕЛАЯ ДАЧА' },
  { title: 'ТРК VEGAS · 24 КМ', subtitle: 'КАШИРСКОЕ ШОССЕ' },
  { title: 'КРОКУС СИТИ · 66 КМ', subtitle: 'ВОЛОКОЛАМСКОЕ Ш.' },
  { title: 'ЛОСИНЫЙ ОСТРОВ · 95 КМ', subtitle: 'ЯРОСЛАВСКОЕ ШОССЕ' },
  { title: 'ЩЁЛКОВСКОЕ Ш. · 104 КМ', subtitle: 'ЦЕНТР · БАЛАШИХА' },
  { title: 'ХИМКИ · 74 КМ', subtitle: 'ЛЕНИНГРАДСКОЕ ШОССЕ' },
];

export const BIOMES: readonly BiomeDef[] = [
  defineBiome({
    id: 'city',
    name: 'ГОРОД',
    icon: 'buildings',
    sub: 'МНОГОЭТАЖКИ · ВЫВЕСКИ · ПЕШЕХОДЫ',
    short: 'Город',
    accent: 0x4fc3f7,
    difficulty: 45,
    lanes: 4,
    oncoming: 2,
    laneWidth: 4.75,
    speeds: [40, 60, 70, 55],
    sceneryScale: 1,
    decor: 'roadside',
    ground: 0x2a4d31,
    road: {
      x: [sin(34, 0.0042), cos(48, 0.0021)],
      y: [sin(1.65, 0.055), cos(1.15, 0.029)],
    },
    sky: {
      top: 0xffffff,
      mid: 0xffffff,
      bot: 0xffffff,
      fog: 0xf4f6fa,
      cloud: 0xffffff,
      fogMul: 1,
      cloudY: 0,
      cloudScale: 1,
    },
    signArrows: 2,
    signs: RING_SIGNS,
    boards: ALL_BOARDS,
    traffic: {
      count: 25,
      pref: [
        'sedan',
        'taxi',
        'moto',
        'hatchback',
        'crossover',
        'qashqai',
        'bus',
        'qute_traffic',
        'suv',
        'gazelle_flatbed',
        'gazelle_van',
        'kamaz',
        'truck',
      ],
    },
  }),
  defineBiome({
    id: 'field',
    name: 'ПОЛЯ',
    icon: 'flower1',
    sub: 'ПШЕНИЦА · ВЕТРЯКИ · АМБАРЫ',
    short: 'Поля',
    accent: 0xffb300,
    difficulty: 20,
    lanes: 4,
    oncoming: 2,
    laneWidth: 4.75,
    speeds: [40, 55, 65, 55],
    sceneryScale: 1,
    decor: 'slots',
    ground: 0x6f6a36,
    road: {
      x: [sin(14, 0.0035), cos(7, 0.0014)],
      y: [sin(0.55, 0.0062), cos(0.35, 0.0031)],
    },
    sky: {
      top: 0xdce9ff,
      mid: 0xffeed0,
      bot: 0xfff3dd,
      fog: 0xf6e9d0,
      cloud: 0xfff6e4,
      fogMul: 0.78,
      cloudY: 5,
      cloudScale: 1.05,
    },
    signArrows: 1,
    signs: [{ title: 'ПОДМОСКОВНЫЕ ПОЛЯ', subtitle: 'ПШЕНИЦА · ВЕТРЯКИ · АМБАРЫ' }],
    boards: [2, 0, 8],
    traffic: {
      count: 19,
      pref: [
        'gazelle_flatbed',
        'gazelle_van',
        'kamaz',
        'truck',
        'moto',
        'bus',
        'sedan',
        'taxi',
        'crossover',
        'qashqai',
        'suv',
        'hatchback',
        'qute_traffic',
      ],
    },
  }),
  defineBiome({
    id: 'forest',
    name: 'ЛЕС',
    icon: 'tree',
    sub: 'ЕЛИ · ВАЛУНЫ · ЛЕСНАЯ ДОРОГА',
    short: 'Лес',
    accent: 0x66bb6a,
    difficulty: 50,
    lanes: 4,
    oncoming: 2,
    laneWidth: 4.75,
    speeds: [35, 50, 60, 50],
    sceneryScale: 1,
    decor: 'forest',
    ground: 0x1e3d29,
    road: {
      x: [sin(18, 0.006), cos(10, 0.0027), sin(6, 0.0011)],
      y: [sin(1.2, 0.008), cos(0.7, 0.0042)],
    },
    sky: {
      top: 0xcfe1d2,
      mid: 0xd9e8d1,
      bot: 0xdde9d4,
      fog: 0xccdcc6,
      cloud: 0xdfe9da,
      fogMul: 1.3,
      cloudY: 2,
      cloudScale: 1.02,
    },
    signArrows: 1,
    signs: [{ title: 'ЛЕСНАЯ ДОРОГА', subtitle: 'ЕЛИ · ВАЛУНЫ · ПРОСЕКИ' }],
    boards: [2, 0],
    traffic: {
      count: 18,
      pref: [
        'sedan',
        'moto',
        'hatchback',
        'crossover',
        'qashqai',
        'suv',
        'taxi',
        'qute_traffic',
        'bus',
        'gazelle_van',
        'gazelle_flatbed',
        'kamaz',
        'truck',
      ],
    },
  }),
  defineBiome({
    id: 'mountain',
    name: 'ГОРЫ',
    icon: 'geo-alt',
    sub: 'СЕРПАНТИН · СКАЛЫ · ПЕРЕВАЛ',
    short: 'Горы',
    accent: 0xb0bec5,
    difficulty: 92,
    lanes: 2,
    oncoming: 1,
    laneWidth: 4.6,
    speeds: [40, 55],
    sceneryScale: 2.15,
    decor: 'mountain',
    ground: 0x5a6066,
    road: {
      x: [sin(46, 0.028), sin(22, 0.013), cos(9, 0.0045)],
      y: [sin(30, 0.006), cos(14, 0.01), sin(6, 0.019)],
    },
    sky: {
      top: 0xc6daf4,
      mid: 0xdbe9f8,
      bot: 0xe6f0fa,
      fog: 0xd6e3f2,
      cloud: 0xeaf1fa,
      fogMul: 1.12,
      cloudY: -22,
      cloudScale: 1.16,
    },
    signArrows: 1,
    signs: [
      { title: 'ГОРНЫЙ СЕРПАНТИН', subtitle: 'ПЕРЕВАЛ · СМОТРОВАЯ ПЛОЩАДКА' },
      { title: 'ПЕРЕВАЛ', subtitle: 'ВНИМАНИЕ · КРУТЫЕ ПОВОРОТЫ' },
      { title: 'СМОТРОВАЯ ПЛОЩАДКА', subtitle: 'ОСТАНОВКА · ОТДЫХ · ВИД' },
    ],
    boards: [1, 2],
    traffic: {
      count: 10,
      pref: [
        'truck',
        'kamaz',
        'moto',
        'gazelle_flatbed',
        'gazelle_van',
        'bus',
        'suv',
        'crossover',
        'qashqai',
        'sedan',
        'hatchback',
        'taxi',
        'qute_traffic',
      ],
    },
  }),
  defineBiome({
    id: 'mkad',
    name: 'МКАД',
    icon: 'signpost-split',
    sub: '8 ПОЛОС · ЭСТАКАДЫ · РАЗВЯЗКИ',
    short: 'МКАД',
    accent: 0xff7043,
    difficulty: 78,
    lanes: 8,
    oncoming: 4,
    laneWidth: 4.3,
    speeds: [50, 65, 75, 85, 85, 75, 65, 55],
    sceneryScale: 1.45,
    decor: 'slots',
    ground: 0x3a4048,
    road: {
      // МКАД: прямая магистраль, как поле — только шире и с другой декорацией.
      x: [sin(14, 0.0035), cos(7, 0.0014)],
      y: [sin(0.55, 0.0062), cos(0.35, 0.0031)],
    },
    sky: {
      top: 0xdfe6ee,
      mid: 0xf0e7dc,
      bot: 0xf6ece2,
      fog: 0xe4ded6,
      cloud: 0xf1eae1,
      fogMul: 1.06,
      cloudY: -2,
      cloudScale: 1.08,
    },
    signArrows: 2,
    signs: RING_SIGNS,
    boards: ALL_BOARDS,
    traffic: {
      count: 44,
      pref: [
        'sedan',
        'moto',
        'crossover',
        'qashqai',
        'suv',
        'taxi',
        'hatchback',
        'bus',
        'gazelle_van',
        'kamaz',
        'truck',
        'gazelle_flatbed',
        'qute_traffic',
      ],
    },
  }),
  defineBiome({
    id: 'embankment',
    name: 'НАБЕРЕЖНАЯ',
    icon: 'water',
    sub: 'НЕВА · КЛАССИЦИЗМ · ПАРАПЕТ И ФОНАРИ',
    short: 'Набережная',
    accent: 0x7fb3d5,
    difficulty: 35,
    lanes: 4,
    oncoming: 2,
    laneWidth: 4.75,
    speeds: [40, 60, 70, 55],
    sceneryScale: 1,
    decor: 'embankment',
    ground: 0x5a6670,
    road: {
      x: [sin(18, 0.0032), cos(9, 0.0013)],
      y: [sin(0.5, 0.006), cos(0.3, 0.003)],
    },
    sky: {
      top: 0xd8ecff,
      mid: 0xeaf6ff,
      bot: 0xf4fbff,
      fog: 0xdceef8,
      cloud: 0xffffff,
      fogMul: 0.72,
      cloudY: 8,
      cloudScale: 1.04,
    },
    signArrows: 1,
    signs: [{ title: 'ДВОРЦОВАЯ НАБЕРЕЖНАЯ', subtitle: 'НЕВА · ПАРАПЕТ · ФОНАРИ' }],
    boards: [0, 2, 8],
    route: true,
    traffic: {
      count: 18,
      pref: [
        'sedan',
        'moto',
        'taxi',
        'hatchback',
        'crossover',
        'qashqai',
        'bus',
        'qute_traffic',
        'suv',
        'gazelle_flatbed',
        'gazelle_van',
        'kamaz',
        'truck',
      ],
    },
  }),
  defineBiome({
    id: 'cable_bridge',
    name: 'ВАНТОВЫЙ МОСТ',
    icon: 'water',
    sub: 'ПРОЛЁТ · ПИЛОНЫ · ВАНТЫ · ВОДА',
    short: 'Мост',
    accent: 0x5ec8e8,
    difficulty: 55,
    lanes: 4,
    oncoming: 2,
    laneWidth: 4.75,
    speeds: [45, 65, 75, 60],
    sceneryScale: 1,
    decor: 'cable_bridge',
    ground: 0x2e5a76,
    road: {
      // Прямой пролёт: ненулевая частота нужна проверке каталога, амплитуда нулевая.
      x: [sin(0, 0.0001)],
      y: [sin(0, 0.0001)],
    },
    sky: {
      top: 0xcfe7f7,
      mid: 0xe4f2fb,
      bot: 0xf0f7fb,
      fog: 0xd6e8f2,
      cloud: 0xffffff,
      fogMul: 1.1,
      cloudY: 4,
      cloudScale: 1.05,
    },
    signArrows: 1,
    signs: [{ title: 'ВАНТОВЫЙ МОСТ', subtitle: 'ПРОЛЁТ · ВОДА · ПИЛОНЫ' }],
    boards: [0, 2],
    route: true,
    traffic: {
      count: 24,
      pref: [
        'sedan',
        'moto',
        'taxi',
        'hatchback',
        'crossover',
        'qashqai',
        'bus',
        'suv',
        'gazelle_van',
        'gazelle_flatbed',
        'kamaz',
        'truck',
        'qute_traffic',
      ],
    },
  }),
  defineBiome({
    id: 'tunnel',
    name: 'ТОННЕЛЬ',
    icon: 'signpost-2',
    sub: 'НАТРИЙ · БЕТОН · 4 ПОЛОСЫ',
    short: 'Тоннель',
    accent: 0xffb35a,
    difficulty: 65,
    lanes: 4,
    oncoming: 2,
    laneWidth: 4.75,
    speeds: [45, 60, 70, 60],
    sceneryScale: 1,
    decor: 'tunnel',
    // Тоннель идёт сквозь гору: на развязках, где свода нет, вокруг горный грунт.
    ground: 0x5a6066,
    road: {
      // Почти прямой тоннель с очень плавным изгибом (TODO: подобрать).
      x: [sin(8, 0.0018)],
      y: [sin(0, 0.0001)],
    },
    // Тёплый оранжевый «натриевый» туман и тёмное небо внутри.
    sky: {
      top: 0x2a1a12,
      mid: 0x3a2418,
      bot: 0x4a2e1c,
      fog: 0x6a3e24,
      cloud: 0x3a2a20,
      fogMul: 2.4,
      cloudY: 0,
      cloudScale: 0.6,
    },
    signArrows: 1,
    signs: [{ title: 'ТОННЕЛЬ', subtitle: 'ОГРАНИЧЕНИЕ ВЫСОТЫ 4.0 М' }],
    boards: [0, 2],
    route: true,
    traffic: {
      count: 20,
      pref: [
        'sedan',
        'moto',
        'taxi',
        'hatchback',
        'crossover',
        'qashqai',
        'bus',
        'suv',
        'gazelle_van',
        'gazelle_flatbed',
        'kamaz',
        'truck',
        'qute_traffic',
      ],
    },
  }),
];

/** Куда ведёт развилка: левый слот и правый. Свой биом в паре не стоит. */
export const BIOME_NEXT: Record<BiomeId, readonly [BiomeId, BiomeId]> = {
  city: ['mountain', 'mkad'],
  field: ['city', 'forest'],
  forest: ['field', 'mountain'],
  // TODO: подобрать связи тоннеля. Портал в скале логичен из гор; выезд — к набережной/полю.
  mountain: ['tunnel', 'forest'],
  mkad: ['city', 'embankment'],
  embankment: ['city', 'cable_bridge'],
  cable_bridge: ['embankment', 'field'],
  tunnel: ['embankment', 'field'],
};

function assertCatalog(): void {
  const seen = new Set<string>();
  for (const biome of BIOMES) {
    if (seen.has(biome.id)) throw new Error(`Биом ${biome.id} записан дважды`);
    seen.add(biome.id);
  }
  for (const id of BIOME_IDS) {
    if (!seen.has(id)) throw new Error(`В каталоге нет биома ${id}`);
    const next = BIOME_NEXT[id];
    if (next[0] === next[1] || next[0] === id || next[1] === id) {
      throw new Error(`Переходы из ${id} должны вести в два других биома`);
    }
    for (const target of next) {
      const biome = BIOMES.find((item) => item.id === target);
      if (!biome?.route) throw new Error(`Переход из ${id} ведёт в ${target}, а эта локация не на маршруте`);
    }
  }
}

assertCatalog();

export function isTrafficModel(type: string): type is TrafficModel {
  return (TRAFFIC_MODELS as readonly string[]).includes(type);
}

export function biomeIndexOf(id: BiomeId): number {
  const index = BIOMES.findIndex((biome) => biome.id === id);
  if (index < 0) throw new Error(`В каталоге нет биома ${id}`);
  return index;
}

/** Множитель денежной награды за сложность биома: 1.00× при 0% → 1.80× при 100%. */
export function biomeRewardMultiplier(difficulty: number): number {
  const clamped = Number.isFinite(difficulty) ? Math.max(0, Math.min(100, difficulty)) : 0;
  return 1 + (clamped / 100) * 0.8;
}

/** Краткий уровень сложности локации для HUD и меню. */
export type DifficultyTier = 'easy' | 'medium' | 'hard' | 'insane';

export function difficultyTierOf(difficulty: number): DifficultyTier {
  const clamped = Number.isFinite(difficulty) ? Math.max(0, Math.min(100, difficulty)) : 0;
  if (clamped < 35) return 'easy';
  if (clamped < 60) return 'medium';
  if (clamped < 80) return 'hard';
  return 'insane';
}

function clampVisit(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(2, Math.round(n)));
}

/**
 * Номер локации из сохранения.
 * Имя — текущая запись. Целое число — старый номер в каталоге.
 * Чужое имя и номер вне каталога не становятся локацией.
 */
export function storedBiomeIndex(value: unknown): number | null {
  if (typeof value === 'string' && !/^\d+$/.test(value)) {
    const index = BIOMES.findIndex((biome) => biome.id === value);
    return index >= 0 ? index : null;
  }
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isInteger(n) || n < 0 || n >= BIOMES.length) return null;
  return n;
}

/** Счётчики посещений. Объект по имени — новая запись, массив — старые номера. */
export function storedVisits(value: unknown): number[] {
  const visits = BIOMES.map(() => 0);
  if (Array.isArray(value)) {
    for (let i = 0; i < visits.length; i++) visits[i] = clampVisit(value[i]);
    return visits;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (let i = 0; i < BIOMES.length; i++) visits[i] = clampVisit(record[BIOMES[i]!.id]);
  }
  return visits;
}

/** Индексы пары развилки в том же порядке, что и BIOMES. */
export function transitionIndexes(): number[][] {
  return BIOMES.map((biome) => BIOME_NEXT[biome.id].map((id) => biomeIndexOf(id)));
}

/** Дорога биома, собранная из его полос. Крайняя правая — старт байка. */
export function laneLayoutOf(biome: BiomeDef): LaneLayout {
  const half = (biome.lanes - 1) * 0.5;
  const pieces: LanePiece[] = [];
  for (let i = 0; i < biome.lanes; i++) {
    const speed = biome.speeds[i];
    pieces.push({
      offset: (i - half) * biome.laneWidth,
      speed: typeof speed === 'number' ? speed : 0,
      direction: i < biome.oncoming ? 'against' : 'with',
    });
  }
  return { id: biome.id, ...roadFrom(pieces, biome.laneWidth) };
}

/** Предвычисленные индексы биомов по имени: единый источник вместо локальных biomeIndexOf(...). */
export const BIOME_INDEX = {
  city: biomeIndexOf('city'),
  mkad: biomeIndexOf('mkad'),
  embankment: biomeIndexOf('embankment'),
  field: biomeIndexOf('field'),
  forest: biomeIndexOf('forest'),
  mountain: biomeIndexOf('mountain'),
  cableBridge: biomeIndexOf('cable_bridge'),
  tunnel: biomeIndexOf('tunnel'),
} as const;

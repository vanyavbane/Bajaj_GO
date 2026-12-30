/* =========================================================================
 * ДОСТИЖЕНИЯ
 * -------------------------------------------------------------------------
 * Одна таблица: что считаем (value) и сколько нужно на каждый уровень
 * (levels). Пороги пока на глаз — подбирать под реальный темп игры.
 * Чистый модуль: счётчики ведёт js/playerStats.ts.
 * ========================================================================= */
import type { PlayerStats } from '../save/schemas.ts';
import { BIOMES } from '../world/biomes.ts';

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  /** Единица показа: метры, км/ч, секунды или штуки. */
  unit?: 'm' | 'kmh' | 's';
  /** Порог каждого уровня по возрастанию. Один порог — достижение без уровней: есть или нет. */
  levels: readonly number[];
  value: (stats: PlayerStats) => number;
}

/** Пробег в одном биоме, метры: пять уровней у каждого. */
const BIOME_KM = [5000, 20000, 60000, 150000, 400000];

const TABLE = [
  {
    id: 'pilot',
    title: 'Лётчик',
    description: 'Суммарное расстояние в полёте на мотоцикле.',
    icon: '🪽',
    unit: 'm',
    levels: [1000, 5000, 15000, 50000, 150000],
    value: (s) => s.flightDistanceM,
  },
  {
    id: 'closeCall',
    title: 'В притирку',
    description: 'Максимальное накопленное комбо.',
    icon: '⚡',
    levels: [3, 8, 15, 30, 50],
    value: (s) => s.maxCombo,
  },
  {
    id: 'dealer',
    title: 'Официальный диллер',
    description: 'Заезды на СТО с выполненным ремонтом.',
    icon: '🔧',
    levels: [1, 5, 15, 40, 100],
    value: (s) => s.stoRepairs,
  },
  {
    id: 'towCalled',
    title: 'Расчётливый',
    description: 'Вызовы эвакуатора при пустом баке.',
    icon: '🚚',
    levels: [1, 3, 10, 25, 50],
    value: (s) => s.fuelTowCalls,
  },
  {
    id: 'towRefused',
    title: 'Сэкономил — заработал',
    description: 'Отказы от эвакуатора при пустом баке.',
    icon: '💰',
    levels: [1, 3, 10, 25, 50],
    value: (s) => s.fuelTowRefusals,
  },
  {
    id: 'collector',
    title: 'Коллекционер',
    description: 'Куплено мотоциклов в магазине.',
    icon: '🏍️',
    levels: [1, 2, 4, 7, 12],
    value: (s) => s.bikesBought,
  },
  {
    id: 'courier',
    title: 'Успешный курьер',
    description: 'Успешно доставленные заказы.',
    icon: '📦',
    levels: [1, 10, 30, 75, 150],
    value: (s) => s.successfulDeliveries,
  },
  {
    id: 'trucker',
    title: 'Дальнобойщик',
    description: 'Общий пробег по всем биомам.',
    icon: '🛣️',
    unit: 'm',
    levels: [10000, 50000, 150000, 500000, 1500000],
    value: (s) => Object.values(s.biomeDistanceM).reduce((sum, m) => sum + m, 0),
  },
  {
    id: 'petersburger',
    title: 'Питербуржец',
    description: 'Пробег по биому «Набережная».',
    icon: '🌉',
    unit: 'm',
    levels: BIOME_KM,
    value: (s) => s.biomeDistanceM.embankment ?? 0,
  },
  {
    id: 'forester',
    title: 'Лесник',
    description: 'Пробег по биому «Лес».',
    icon: '🌲',
    unit: 'm',
    levels: BIOME_KM,
    value: (s) => s.biomeDistanceM.forest ?? 0,
  },
  {
    id: 'disturber',
    title: 'Нарушитель спокойствия',
    description: 'Пробег по биому «Город».',
    icon: '🏙️',
    unit: 'm',
    levels: BIOME_KM,
    value: (s) => s.biomeDistanceM.city ?? 0,
  },
  {
    id: 'mountaineer',
    title: 'Горец',
    description: 'Пробег по биому «Горы».',
    icon: '⛰️',
    unit: 'm',
    levels: BIOME_KM,
    value: (s) => s.biomeDistanceM.mountain ?? 0,
  },
  {
    id: 'mkadWarrior',
    title: 'МКАД-ый воин',
    description: 'Пробег по биому «МКАД».',
    icon: '🛣️',
    unit: 'm',
    levels: BIOME_KM,
    value: (s) => s.biomeDistanceM.mkad ?? 0,
  },
  {
    id: 'speedDemon',
    title: 'Бл#ь я второй',
    description: 'Максимальная скорость на любом мотоцикле.',
    icon: '🏁',
    unit: 'kmh',
    levels: [80, 120, 160, 220, 300],
    value: (s) => s.maxSpeedKmh,
  },
  {
    id: 'leftTurner',
    title: 'Ходок',
    description: 'Съезд на другое шоссе на развязке.',
    icon: '↗️',
    levels: [1, 10, 30, 75, 150],
    value: (s) => s.rampChoices,
  },
  {
    id: 'wheelieRider',
    title: 'На козла',
    description: 'Проезд на заднем колесе.',
    icon: '🐐',
    unit: 'm',
    levels: [200, 1000, 3000, 8000, 20000],
    value: (s) => s.wheelieDistanceM,
  },
  {
    id: 'stoppieRider',
    title: 'Стоппи',
    description: 'Проезд на переднем колесе.',
    icon: '🛑',
    unit: 'm',
    levels: [200, 1000, 3000, 8000, 20000],
    value: (s) => s.stoppieDistanceM,
  },
  {
    id: 'flipper',
    title: 'Кувырком',
    description: 'Сальто с трамплина.',
    icon: '🤸',
    levels: [1, 10, 40, 120, 300],
    value: (s) => s.flips,
  },
  {
    id: 'worm',
    title: 'Червь',
    description: 'Пробег по тоннелям.',
    icon: '🪱',
    unit: 'm',
    levels: [500, 2000, 6000, 20000, 60000],
    value: (s) => s.tunnelDistanceM,
  },
  {
    id: 'mirrorWorld',
    title: 'Зазеркалье',
    description: 'Чирки о машины и кромку дороги.',
    icon: '🪞',
    levels: [10, 50, 100, 250, 500],
    value: (s) => s.chirks,
  },
  {
    id: 'overdriveMaster',
    title: 'На грани разноса',
    description: 'Непрерывное удержание распердола на максимуме.',
    icon: '🔥',
    unit: 's',
    levels: [5, 12, 25, 45, 75],
    value: (s) => s.maxOverdriveHoldS,
  },
  {
    id: 'traveler',
    title: 'Путешественник',
    description: 'Посетить все биомы.',
    icon: '🧭',
    levels: [1],
    value: (s) => (BIOMES.every((b) => s.biomesVisited[b.id]) ? 1 : 0),
  },
] as const satisfies readonly Achievement[];

export type AchievementId = (typeof TABLE)[number]['id'];

export const ACHIEVEMENTS: readonly (Achievement & { id: AchievementId })[] = TABLE;

/** Сколько порогов взято: 0 — ещё закрыто. */
export function achievementLevel(value: number, levels: readonly number[]): number {
  let level = 0;
  while (level < levels.length && value >= levels[level]) level++;
  return level;
}

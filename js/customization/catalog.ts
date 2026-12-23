/* =========================================================================
 * КАСТОМИЗАЦИЯ: КАТАЛОГИ ОПЦИЙ
 * -------------------------------------------------------------------------
 * Цвета, наклейки, выхлоп, фары, шины, цвет дыма и базовые хелперы поиска.
 * ========================================================================= */
import type { AchievementId } from '../engine/progress/achievements.js';
import { SEASON_STICKERS, type SeasonSticker } from '../seasonCosmetics.js';

export const SEASON_PASS_ACTIVE = true;
export const STICKER_PRICE = 100;
export const STICKER_LIMIT = 30;

export interface UnlockRule {
  achievement?: AchievementId;
  level?: number;
  seasonPass?: boolean;
  reward?: boolean;
  label?: string;
}

export interface StickerPlacement {
  uid: string;
  id: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

export interface BikeCustomization {
  color: number | null;
  sticker: string;
  stickers: StickerPlacement[];
  exhaust: string;
  headlight: string;
  tires: string;
  smokeColor: string;
}

export interface ColorOption {
  id: string;
  name: string;
  hex: number | null;
  season?: boolean;
  unlock: UnlockRule | null;
}

interface BasicStickerOption {
  id: string;
  name: string;
  group: 'basic' | 'biome' | 'slogan';
  unlock: UnlockRule | null;
}

export type StickerOption = BasicStickerOption | SeasonSticker;

export interface ExhaustOption {
  id: string;
  name: string;
  desc: string;
  smoke: boolean;
  unlock: UnlockRule | null;
}

export interface HeadlightOption {
  id: string;
  name: string;
  desc: string;
  color: number;
  emissive: number;
  intensity: number;
  glow: number;
  unlock: UnlockRule | null;
}

export interface TireOption {
  id: string;
  name: string;
  desc: string;
  gripMult: number;
  tread: 'road' | 'sport' | 'offroad';
  unlock: UnlockRule | null;
}

export interface SmokeColorOption {
  id: string;
  name: string;
  hex: number;
  unlock: UnlockRule | null;
}

export const CUSTOM_COLORS: readonly ColorOption[] = [
  { id: 'default', name: 'Заводской', hex: null, unlock: null },
  { id: 'white', name: 'Белый', hex: 0xf2f4f7, unlock: null },
  { id: 'black', name: 'Чёрный', hex: 0x1a1d22, unlock: null },
  { id: 'blue', name: 'Синий', hex: 0x1e88e5, unlock: null },
  { id: 'orange', name: 'Оранжевый', hex: 0xff8f00, unlock: null },
  { id: 'lime', name: 'Лайм', hex: 0xaeea00, unlock: null },
  {
    id: 'gold',
    name: 'Золото',
    hex: 0xffc107,
    unlock: { achievement: 'collector', level: 2, label: '«Коллекционер» II' },
  },
  {
    id: 'neon',
    name: 'Неон',
    hex: 0x00e5ff,
    unlock: { achievement: 'speedDemon', level: 1, label: '«Бл#ь я второй» I' },
  },
  {
    id: 'crimson',
    name: 'Багровый',
    hex: 0xb71c1c,
    unlock: { achievement: 'closeCall', level: 1, label: '«В притирку» I' },
  },
];

const SEASON_COLOR_DEFS: readonly [string, string, number][] = [
  ['sp_mint', 'Мята', 0x26e0b0],
  ['sp_aqua', 'Аква', 0x00d4ff],
  ['sp_sky', 'Небо', 0x64b5f6],
  ['sp_indigo', 'Индиго', 0x3949ab],
  ['sp_violet', 'Фиолет', 0x8e24aa],
  ['sp_magenta', 'Маджента', 0xe91e8c],
  ['sp_pink', 'Розовый', 0xff80ab],
  ['sp_rose', 'Роза', 0xff5252],
  ['sp_red', 'Алый', 0xe53935],
  ['sp_rust', 'Ржавый', 0xb44a2a],
  ['sp_sand', 'Песок', 0xd7b26b],
  ['sp_cream', 'Крем', 0xfff1c1],
  ['sp_olive', 'Олива', 0x8b9a2b],
  ['sp_forest', 'Хвоя', 0x1b5e20],
  ['sp_teal', 'Бирюза', 0x00796b],
  ['sp_steel', 'Сталь', 0x78909c],
  ['sp_graphite', 'Графит', 0x37474f],
  ['sp_silver', 'Серебро', 0xc9d1d9],
  ['sp_copper', 'Медь', 0xc06a3a],
  ['sp_bronze', 'Бронза', 0x8d6e3a],
  ['sp_champagne', 'Шампань', 0xe6d3a3],
  ['sp_acid', 'Кислота', 0xccff00],
  ['sp_cyan', 'Циан', 0x18ffff],
  ['sp_tangerine', 'Мандарин', 0xff6d00],
];

export const SEASON_COLORS: readonly ColorOption[] = SEASON_COLOR_DEFS.map(([id, name, hex]) => ({
  id,
  name,
  hex,
  season: true,
  unlock: { seasonPass: true, label: 'Сезонный пропуск' },
}));

export const STICKERS: readonly StickerOption[] = [
  { id: 'none', name: 'Нет', group: 'basic', unlock: null },
  { id: 'heart', name: 'В сердечке', group: 'basic', unlock: null },
  {
    id: 'sela_dala',
    name: 'Села-дала',
    group: 'basic',
    unlock: { achievement: 'closeCall', level: 1, label: '«В притирку» I' },
  },
  {
    id: 'motocentrik',
    name: 'Мотоцентрик',
    group: 'basic',
    unlock: { achievement: 'collector', level: 1, label: '«Коллекционер» I' },
  },
  {
    id: 'speed',
    name: 'Скорость',
    group: 'basic',
    unlock: { achievement: 'speedDemon', level: 2, label: '«Бл#ь я второй» II' },
  },
  {
    id: 'mountain',
    name: 'Горы',
    group: 'biome',
    unlock: { achievement: 'mountaineer', level: 1, label: '«Горец» I' },
  },
  { id: 'desert', name: 'Пустыня', group: 'biome', unlock: null },
  { id: 'forest', name: 'Лес', group: 'biome', unlock: null },
  { id: 'city', name: 'Город', group: 'biome', unlock: null },
  { id: 'sea', name: 'Море', group: 'biome', unlock: null },
  { id: 'turn_away', name: 'Отвернись', group: 'slogan', unlock: null },
  { id: 'smile', name: 'Улыбнись', group: 'slogan', unlock: null },
  { id: 'flip', name: 'Перевернись', group: 'slogan', unlock: null },
  { id: 'not_critical', name: '#Затоневкритит', group: 'slogan', unlock: null },
  { id: '4k', name: '4K', group: 'slogan', unlock: null },
  { id: 'dolbit_normalno', name: 'Dolbit normalno', group: 'slogan', unlock: null },
  ...SEASON_STICKERS,
];

export const EXHAUST_OPTIONS: readonly ExhaustOption[] = [
  { id: 'stock', name: 'Сток', desc: 'Без дыма', smoke: false, unlock: null },
  { id: 'sport', name: 'Спорт', desc: 'Лёгкий дым', smoke: true, unlock: null },
  {
    id: 'straight',
    name: 'Прямоток',
    desc: 'Густой дым',
    smoke: true,
    unlock: { achievement: 'speedDemon', level: 2, label: '«Бл#ь я второй» II' },
  },
];

export const HEADLIGHT_OPTIONS: readonly HeadlightOption[] = [
  {
    id: 'halogen',
    name: 'Галогенки',
    desc: 'Тёплый свет',
    color: 0xfff0c8,
    emissive: 0xffe4a8,
    intensity: 1.0,
    glow: 1.0,
    unlock: null,
  },
  {
    id: 'diode',
    name: 'Диоды',
    desc: 'Яркий белый',
    color: 0xf4fbff,
    emissive: 0xdaf3ff,
    intensity: 1.7,
    glow: 1.25,
    unlock: { achievement: 'mountaineer', level: 1, label: '«Горец» I' },
  },
];

export const TIRE_OPTIONS: readonly TireOption[] = [
  { id: 'road', name: 'Дорожные', desc: 'Баланс', gripMult: 1.0, tread: 'road', unlock: null },
  { id: 'sport', name: 'Спорт', desc: 'Лучше на асфальте', gripMult: 1.08, tread: 'sport', unlock: null },
  {
    id: 'offroad',
    name: 'Внедорожные',
    desc: 'Увереннее на обочине',
    gripMult: 1.14,
    tread: 'offroad',
    unlock: { achievement: 'mountaineer', level: 2, label: '«Горец» II' },
  },
];

export const SMOKE_COLORS: readonly SmokeColorOption[] = [
  { id: 'gray', name: 'Серый', hex: 0x3a3f45, unlock: null },
  { id: 'blue', name: 'Синий', hex: 0x3b82d8, unlock: { seasonPass: true, label: 'Сезонный пропуск' } },
  { id: 'red', name: 'Красный', hex: 0xd84a4a, unlock: { seasonPass: true, label: 'Сезонный пропуск' } },
  { id: 'violet', name: 'Фиолетовый', hex: 0x8b5cf6, unlock: { seasonPass: true, label: 'Сезонный пропуск' } },
];

export function findById<T extends { id: string }>(list: readonly T[], id: unknown, fallbackId: string): T {
  return list.find((item) => item.id === id) || list.find((item) => item.id === fallbackId) || list[0];
}

export function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function headlightOption(id: unknown): HeadlightOption {
  return findById(HEADLIGHT_OPTIONS, id, 'halogen');
}

export function tireOption(id: unknown): TireOption {
  return findById(TIRE_OPTIONS, id, 'road');
}

export function exhaustOption(id: unknown): ExhaustOption {
  return findById(EXHAUST_OPTIONS, id, 'stock');
}

export function smokeColorOption(id: unknown): SmokeColorOption {
  return findById(SMOKE_COLORS, id, 'gray');
}

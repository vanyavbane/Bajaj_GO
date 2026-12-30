/* =========================================================================
 * КАСТОМИЗАЦИЯ: КАТАЛОГИ ОПЦИЙ
 * -------------------------------------------------------------------------
 * Цвета, наклейки, выхлоп, фары, шины, цвет дыма и базовые хелперы поиска.
 * ========================================================================= */
import type { AchievementId } from '../engine/progress/achievements.js';
import { type Key, t } from '../i18n/index.js';
import { SEASON_STICKERS, type SeasonSticker } from '../seasonCosmetics.js';

export const STICKER_PRICE = 100;
export const STICKER_LIMIT = 30;

/** Что открывает вариант: награда сезонного пропуска или достижение нужного уровня. */
export type UnlockRule = { reward: true } | { reward?: false; achievement: AchievementId; level: number };

export interface ColorOption {
  id: string;
  name: Key;
  hex: number | null;
  unlock: UnlockRule | null;
}

interface BasicStickerOption {
  id: string;
  name: Key;
  group: 'basic' | 'biome' | 'slogan';
  unlock: UnlockRule | null;
}

export type StickerOption = BasicStickerOption | SeasonSticker;

export interface ExhaustOption {
  id: string;
  name: Key;
  desc: Key;
  smoke: boolean;
  unlock: UnlockRule | null;
}

export interface HeadlightOption {
  id: string;
  name: Key;
  desc: Key;
  color: number;
  emissive: number;
  intensity: number;
  glow: number;
  beamPattern?: 'standard' | 'biled';
  unlock: UnlockRule | null;
}

export interface TireOption {
  id: string;
  name: Key;
  desc: Key;
  gripMult: number;
  tread: 'road' | 'sport' | 'offroad';
  unlock: UnlockRule | null;
}

export interface SmokeColorOption {
  id: string;
  name: Key;
  hex: number;
  unlock: UnlockRule | null;
}

export const CUSTOM_COLORS: readonly ColorOption[] = [
  { id: 'default', name: 'colFactory', hex: null, unlock: null },
  { id: 'white', name: 'outfitWhite', hex: 0xf2f4f7, unlock: null },
  { id: 'black', name: 'outfitBlack', hex: 0x1a1d22, unlock: null },
  { id: 'blue', name: 'outfitBlue', hex: 0x1e88e5, unlock: null },
  { id: 'orange', name: 'colOrange', hex: 0xff8f00, unlock: null },
  { id: 'lime', name: 'colLime', hex: 0xaeea00, unlock: null },
  {
    id: 'gold',
    name: 'colGold',
    hex: 0xffc107,
    unlock: { achievement: 'collector', level: 2 },
  },
  {
    id: 'neon',
    name: 'colNeon',
    hex: 0x00e5ff,
    unlock: { achievement: 'speedDemon', level: 1 },
  },
  {
    id: 'crimson',
    name: 'colCrimson',
    hex: 0xb71c1c,
    unlock: { achievement: 'closeCall', level: 1 },
  },
];

const SEASON_COLOR_DEFS: readonly [string, Key, number][] = [
  ['sp_mint', 'colMint', 0x26e0b0],
  ['sp_aqua', 'colAqua', 0x00d4ff],
  ['sp_sky', 'colSky', 0x64b5f6],
  ['sp_indigo', 'colIndigo', 0x3949ab],
  ['sp_violet', 'outfitPurple', 0x8e24aa],
  ['sp_magenta', 'colMagenta', 0xe91e8c],
  ['sp_pink', 'colPink', 0xff80ab],
  ['sp_rose', 'colRose', 0xff5252],
  ['sp_red', 'colScarlet', 0xe53935],
  ['sp_rust', 'colRust', 0xb44a2a],
  ['sp_sand', 'colSand', 0xd7b26b],
  ['sp_cream', 'colCream', 0xfff1c1],
  ['sp_olive', 'colOlive', 0x8b9a2b],
  ['sp_forest', 'colPine', 0x1b5e20],
  ['sp_teal', 'colTeal', 0x00796b],
  ['sp_steel', 'colSteel', 0x78909c],
  ['sp_graphite', 'colGraphite', 0x37474f],
  ['sp_silver', 'colSilver', 0xc9d1d9],
  ['sp_copper', 'colCopper', 0xc06a3a],
  ['sp_bronze', 'colBronze', 0x8d6e3a],
  ['sp_champagne', 'colChampagne', 0xe6d3a3],
  ['sp_acid', 'colAcid', 0xccff00],
  ['sp_cyan', 'colCyan', 0x18ffff],
  ['sp_tangerine', 'colTangerine', 0xff6d00],
];

/** Расширенная палитра. Рядом с ней пипетка: можно взять и любой свой цвет. */
export const SEASON_COLORS = SEASON_COLOR_DEFS.map(([id, name, hex]) => ({ id, name, hex }));

export const STICKERS: readonly StickerOption[] = [
  { id: 'heart', name: 'stkHeart', group: 'basic', unlock: null },
  {
    id: 'sela_dala',
    name: 'stkSelaDala',
    group: 'basic',
    unlock: { achievement: 'closeCall', level: 1 },
  },
  {
    id: 'motocentrik',
    name: 'stkMotocentric',
    group: 'basic',
    unlock: { achievement: 'collector', level: 1 },
  },
  {
    id: 'speed',
    name: 'speed',
    group: 'basic',
    unlock: { achievement: 'speedDemon', level: 2 },
  },
  {
    id: 'mountain',
    name: 'biomeMountain',
    group: 'biome',
    unlock: { achievement: 'mountaineer', level: 1 },
  },
  { id: 'desert', name: 'themeDesert', group: 'biome', unlock: null },
  { id: 'forest', name: 'biomeForest', group: 'biome', unlock: null },
  { id: 'city', name: 'biomeCity', group: 'biome', unlock: null },
  { id: 'sea', name: 'stkSea', group: 'biome', unlock: null },
  { id: 'turn_away', name: 'stkTurnAway', group: 'slogan', unlock: null },
  { id: 'smile', name: 'stkSmile', group: 'slogan', unlock: null },
  { id: 'flip', name: 'stkFlip', group: 'slogan', unlock: null },
  { id: 'not_critical', name: 'stkNotCritical', group: 'slogan', unlock: null },
  { id: '4k', name: 'stk4k', group: 'slogan', unlock: null },
  { id: 'dolbit_normalno', name: 'stkDolbit', group: 'slogan', unlock: null },
  ...SEASON_STICKERS,
];

export const EXHAUST_OPTIONS: readonly ExhaustOption[] = [
  { id: 'stock', name: 'partStock', desc: 'partStockDesc', smoke: false, unlock: null },
  { id: 'sport', name: 'partSport', desc: 'partSportSmoke', smoke: true, unlock: null },
  {
    id: 'straight',
    name: 'partStraight',
    desc: 'partStraightDesc',
    smoke: true,
    unlock: { achievement: 'speedDemon', level: 2 },
  },
];

export const HEADLIGHT_OPTIONS: readonly HeadlightOption[] = [
  {
    id: 'halogen',
    name: 'partHalogen',
    desc: 'partHalogenDesc',
    color: 0xfff0c8,
    emissive: 0xffe4a8,
    intensity: 1.0,
    glow: 1.0,
    unlock: null,
  },
  {
    id: 'diode',
    name: 'partLed',
    desc: 'partLedDesc',
    color: 0xf4fbff,
    emissive: 0xdaf3ff,
    intensity: 1.7,
    glow: 1.25,
    unlock: { achievement: 'mountaineer', level: 1 },
  },
  {
    id: 'biled',
    name: 'partBiLed',
    desc: 'partBiLedDesc',
    color: 0xf5fbff,
    emissive: 0xe4f5ff,
    intensity: 1.85,
    glow: 1.3,
    beamPattern: 'biled',
    unlock: null,
  },
];

export const TIRE_OPTIONS: readonly TireOption[] = [
  { id: 'road', name: 'partRoad', desc: 'partRoadDesc', gripMult: 1.0, tread: 'road', unlock: null },
  { id: 'sport', name: 'partSport', desc: 'partSportGrip', gripMult: 1.08, tread: 'sport', unlock: null },
  {
    id: 'offroad',
    name: 'partOffroad',
    desc: 'partOffroadDesc',
    gripMult: 1.14,
    tread: 'offroad',
    unlock: { achievement: 'mountaineer', level: 2 },
  },
];

export const SMOKE_COLORS: readonly SmokeColorOption[] = [
  { id: 'gray', name: 'colGray', hex: 0x3a3f45, unlock: null },
  { id: 'blue', name: 'outfitBlue', hex: 0x3b82d8, unlock: null },
  { id: 'red', name: 'outfitRed', hex: 0xd84a4a, unlock: null },
  { id: 'violet', name: 'outfitPurple', hex: 0x8b5cf6, unlock: null },
];

/** Вариант по id из сохранения. Неизвестный id — первый в списке, заводской. */
const optionOf =
  <T extends { id: string }>(list: readonly T[]) =>
  (id: string | undefined): T =>
    list.find((item) => item.id === id) ?? list[0];

export const headlightOption = optionOf(HEADLIGHT_OPTIONS);
export const tireOption = optionOf(TIRE_OPTIONS);
export const exhaustOption = optionOf(EXHAUST_OPTIONS);
export const smokeColorOption = optionOf(SMOKE_COLORS);

/** Название наклейки на языке игрока. Сезонная собрана из темы и формы. */
export const stickerName = (sticker: StickerOption): string =>
  sticker.group === 'season' ? `${t(sticker.theme)} · ${t(sticker.shape)}` : t(sticker.name);

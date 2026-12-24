/* =========================================================================
 * СЕЗОННАЯ КОСМЕТИКА
 * -------------------------------------------------------------------------
 * Пул процедурных наклеек для сезонного пропуска. 20 тем × 15 форм = 300
 * уникальных предметов: хватает на год (12 месяцев × 21 уровень = 252) и
 * остаётся запас. Рисунок собирается на canvas в js/customization/textures.ts.
 * ========================================================================= */

import type { Key } from './i18n/index.js';

interface SeasonTheme {
  id: string;
  name: Key;
  word: string;
  bg: string;
  colors: readonly string[];
}

interface SeasonShape {
  id: string;
  name: Key;
}

export interface SeasonSticker {
  id: string;
  theme: Key;
  shape: Key;
  group: 'season';
  season: true;
  themeId: string;
  shapeId: string;
  color: string;
  bg: string;
  word: string;
  unlock: { reward: true };
}

const SEASON_STICKER_THEMES: readonly SeasonTheme[] = [
  {
    id: 'neon',
    name: 'colNeon',
    word: 'NEON',
    bg: '#11161d',
    colors: ['#00e5ff', '#ff2fd0', '#c6ff00', '#ffd600', '#7c4dff'],
  },
  {
    id: 'chrome',
    name: 'themeChrome',
    word: 'CHROME',
    bg: '#0d1117',
    colors: ['#d7e0ea', '#9fb3c8', '#e8c46a', '#8de1ff', '#c77dff'],
  },
  {
    id: 'camo',
    name: 'themeCamo',
    word: 'CAMO',
    bg: '#2b3324',
    colors: ['#7b8f4a', '#4e5e35', '#b7a26a', '#8a6a3d', '#3f4a2c'],
  },
  {
    id: 'retro',
    name: 'themeRetro',
    word: 'RETRO',
    bg: '#1b1b1f',
    colors: ['#f2c14e', '#e05d44', '#4fb3a8', '#ef8c46', '#d8dee9'],
  },
  {
    id: 'race',
    name: 'themeRace',
    word: 'RACE',
    bg: '#10141a',
    colors: ['#ff3b30', '#ffd60a', '#f5f7fa', '#3b82f6', '#22c55e'],
  },
  {
    id: 'cosmos',
    name: 'themeCosmos',
    word: 'COSMOS',
    bg: '#0b0b2a',
    colors: ['#8b5cf6', '#38bdf8', '#f472b6', '#facc15', '#a5f3fc'],
  },
  {
    id: 'ocean',
    name: 'themeOcean',
    word: 'OCEAN',
    bg: '#06202e',
    colors: ['#00d4ff', '#22d3ee', '#0ea5e9', '#14b8a6', '#67e8f9'],
  },
  {
    id: 'jungle',
    name: 'themeJungle',
    word: 'JUNGLE',
    bg: '#10241a',
    colors: ['#4ade80', '#22c55e', '#a3e635', '#eab308', '#16a34a'],
  },
  {
    id: 'fire',
    name: 'themeFire',
    word: 'FIRE',
    bg: '#2a0c06',
    colors: ['#ff6d00', '#ff3d00', '#ffd600', '#ff9100', '#ff1744'],
  },
  {
    id: 'ice',
    name: 'themeIce',
    word: 'ICE',
    bg: '#0a2230',
    colors: ['#d9f3ff', '#7dd3fc', '#38bdf8', '#a5f3fc', '#e0f2fe'],
  },
  {
    id: 'gold',
    name: 'colGold',
    word: 'GOLD',
    bg: '#1a1403',
    colors: ['#ffd54f', '#ffc107', '#ffe082', '#c9a227', '#fff3b0'],
  },
  {
    id: 'tribe',
    name: 'themeTribe',
    word: 'TRIBE',
    bg: '#241207',
    colors: ['#f59e0b', '#ef4444', '#fde68a', '#b45309', '#e7e5e4'],
  },
  {
    id: 'pixel',
    name: 'themePixel',
    word: 'PIXEL',
    bg: '#14121f',
    colors: ['#22d3ee', '#f472b6', '#a3e635', '#facc15', '#c084fc'],
  },
  {
    id: 'graffiti',
    name: 'themeGraffiti',
    word: 'GRAFF',
    bg: '#1a1420',
    colors: ['#ff4d88', '#00e5ff', '#c6ff00', '#ffd600', '#8b5cf6'],
  },
  {
    id: 'cyber',
    name: 'themeCyber',
    word: 'CYBER',
    bg: '#0a1a1f',
    colors: ['#00ffb3', '#00e5ff', '#ff2fd0', '#c6ff00', '#7c4dff'],
  },
  {
    id: 'sakura',
    name: 'themeSakura',
    word: 'SAKURA',
    bg: '#2a1020',
    colors: ['#ffb7d5', '#ff8fb1', '#ffd6e7', '#f472b6', '#fda4af'],
  },
  {
    id: 'desert',
    name: 'themeDesert',
    word: 'DESERT',
    bg: '#2a2010',
    colors: ['#f5c06b', '#e2a14a', '#d97706', '#fde68a', '#b45309'],
  },
  {
    id: 'arctic',
    name: 'themeArctic',
    word: 'ARCTIC',
    bg: '#0c1a24',
    colors: ['#e0f2fe', '#93c5fd', '#67e8f9', '#c7d2fe', '#f8fafc'],
  },
  {
    id: 'toxic',
    name: 'themeToxic',
    word: 'TOXIC',
    bg: '#14210a',
    colors: ['#c6ff00', '#84cc16', '#a3e635', '#facc15', '#4ade80'],
  },
  {
    id: 'royal',
    name: 'themeRoyal',
    word: 'ROYAL',
    bg: '#150f2a',
    colors: ['#a78bfa', '#facc15', '#60a5fa', '#f472b6', '#e9d5ff'],
  },
];

const SEASON_STICKER_SHAPES: readonly SeasonShape[] = [
  { id: 'star', name: 'shapeStar' },
  { id: 'shield', name: 'shapeShield' },
  { id: 'bolt', name: 'shapeBolt' },
  { id: 'circle', name: 'shapeCircle' },
  { id: 'diamond', name: 'shapeDiamond' },
  { id: 'wing', name: 'shapeWing' },
  { id: 'flame', name: 'shapeFlame' },
  { id: 'wave', name: 'shapeWave' },
  { id: 'mountain', name: 'shapeMountain' },
  { id: 'arrow', name: 'shapeArrow' },
  { id: 'skull', name: 'shapeSkull' },
  { id: 'crown', name: 'shapeCrown' },
  { id: 'pixel', name: 'themePixel' },
  { id: 'gear', name: 'shapeGear' },
  { id: 'claw', name: 'shapeClaw' },
];

export const SEASON_STICKERS: SeasonSticker[] = [];

for (const theme of SEASON_STICKER_THEMES) {
  for (let i = 0; i < SEASON_STICKER_SHAPES.length; i++) {
    const shape = SEASON_STICKER_SHAPES[i];
    SEASON_STICKERS.push({
      id: `sp_${theme.id}_${shape.id}`,
      theme: theme.name,
      shape: shape.name,
      group: 'season',
      season: true,
      themeId: theme.id,
      shapeId: shape.id,
      color: theme.colors[i % theme.colors.length],
      bg: theme.bg,
      word: theme.word,
      unlock: { reward: true },
    });
  }
}

export const SEASON_STICKER_IDS: string[] = SEASON_STICKERS.map((item) => item.id);

const SEASON_STICKER_BY_ID = new Map<string, SeasonSticker>(SEASON_STICKERS.map((item) => [item.id, item]));

export function getSeasonSticker(id: string): SeasonSticker | null {
  return SEASON_STICKER_BY_ID.get(id) || null;
}

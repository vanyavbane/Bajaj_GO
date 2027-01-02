/** Экипировка гонщика: цвета, что открыто достижениями и что надето. */
import type { AchievementId } from './engine/progress/achievements.js';
import { SAVE_KEYS } from './engine/save/keys.js';
import { defaultOutfit, Outfit, type OutfitColors } from './engine/save/schemas.js';
import type { Key } from './i18n/index.js';
import { levelOf } from './playerStats.js';
import { playerRiderMaterials } from './rider/materials.js';
import { readSave, writeJsonStorage } from './storage.js';

export type OutfitPart = keyof OutfitColors;

const KEY = SAVE_KEYS.outfit;

/** Цвет с номером i открывается на уровне i достижения своей части; чёрный — всегда. */
export const OUTFIT_COLORS = [
  { name: 'outfitBlack', hex: '#111111' },
  { name: 'outfitWhite', hex: '#e8eaee' },
  { name: 'outfitRed', hex: '#c62828' },
  { name: 'outfitBlue', hex: '#1565c0' },
  { name: 'outfitPurple', hex: '#6a1b9a' },
  { name: 'outfitGreen', hex: '#2e7d32' },
] as const;

export const OUTFIT_PARTS: readonly { id: OutfitPart; label: Key; achievement: AchievementId }[] = [
  { id: 'helmet', label: 'outfitHelmet', achievement: 'mountaineer' },
  { id: 'jacket', label: 'outfitJacket', achievement: 'forester' },
  { id: 'pants', label: 'outfitPants', achievement: 'petersburger' },
  { id: 'boots', label: 'outfitBoots', achievement: 'mkadWarrior' },
];

/** Что сейчас надето на гонщике. */
export let wornOutfit: OutfitColors = defaultOutfit();

export function isColorUnlocked(part: OutfitPart, hex: string): boolean {
  const { achievement } = OUTFIT_PARTS.find(({ id }) => id === part)!;
  return levelOf(achievement) >= OUTFIT_COLORS.findIndex((c) => c.hex === hex);
}

function putOn(outfit: OutfitColors): void {
  wornOutfit = outfit;
  for (const { id } of OUTFIT_PARTS) playerRiderMaterials[id].color.set(outfit[id]);
}

export function wearOutfit(outfit: OutfitColors): void {
  putOn(outfit);
  writeJsonStorage(KEY, outfit);
}

export function resetOutfit(): void {
  wearOutfit(defaultOutfit());
}

export function initOutfit(): void {
  const saved = readSave(KEY, Outfit, defaultOutfit());
  for (const { id } of OUTFIT_PARTS) if (!isColorUnlocked(id, saved[id])) saved[id] = OUTFIT_COLORS[0].hex;
  putOn(saved);
}

import { outfitParts } from './outfitRig.js';
import { readJsonStorage, writeJsonStorage } from './storage.js';
import { getPlayerStats } from './playerStats.js';

type OutfitPart = 'helmet' | 'jacket' | 'pants' | 'boots';

export interface OutfitColor {
  id: string;
  name: string;
  hex: string;
}

export type OutfitColors = Record<OutfitPart, string>;

const KEY = 'bajajgo.outfit';

export const OUTFIT_COLORS: readonly OutfitColor[] = [
  { id: 'black', name: 'Чёрный', hex: '#111111' },
  { id: 'white', name: 'Белый', hex: '#e8eaee' },
  { id: 'red', name: 'Красный', hex: '#c62828' },
  { id: 'blue', name: 'Синий', hex: '#1565c0' },
  { id: 'purple', name: 'Фиолетовый', hex: '#6a1b9a' },
  { id: 'green', name: 'Зелёный', hex: '#2e7d32' },
];

const OUTFIT_ACH_MAP: Record<OutfitPart, string> = {
  helmet: 'mountaineer',
  jacket: 'forester',
  pants: 'petersburger',
  boots: 'mkadWarrior',
};

const OUTFIT_DEFAULT: OutfitColors = {
  helmet: '#111111',
  jacket: '#111111',
  pants: '#111111',
  boots: '#111111',
};

const OUTFIT_PART_KEYS: readonly OutfitPart[] = ['helmet', 'jacket', 'pants', 'boots'];

function getOutfitAchLevel(part: OutfitPart): number | null {
  const achId = OUTFIT_ACH_MAP[part];
  if (!achId) return null;
  const stats = getPlayerStats();
  const a = Array.isArray(stats?.achievements) ? stats.achievements.find((x: { id?: string }) => x.id === achId) : null;
  return Math.max(0, Math.min(5, Number(a?.level) || 0));
}

function sanitizeHex(v: unknown, fallback: string): string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : fallback;
}

function isOutfitColorUnlocked(part: OutfitPart, hex: string): boolean {
  const idx = OUTFIT_COLORS.findIndex((c) => c.hex === sanitizeHex(hex, ''));
  if (idx <= 0) return true;
  const lvl = getOutfitAchLevel(part);
  if (lvl == null) return true;
  return lvl >= idx;
}

function normalizeOutfit(raw: unknown): OutfitColors {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<OutfitPart, unknown>>;
  return {
    helmet: sanitizeHex(src.helmet, OUTFIT_DEFAULT.helmet),
    jacket: sanitizeHex(src.jacket, OUTFIT_DEFAULT.jacket),
    pants: sanitizeHex(src.pants, OUTFIT_DEFAULT.pants),
    boots: sanitizeHex(src.boots, OUTFIT_DEFAULT.boots),
  };
}

export function clampOutfitToAchievements(outfit: unknown): OutfitColors {
  const o = normalizeOutfit(outfit);
  for (const part of OUTFIT_PART_KEYS) {
    if (!isOutfitColorUnlocked(part, o[part])) o[part] = OUTFIT_DEFAULT[part];
  }
  return o;
}

function loadOutfit(): OutfitColors {
  const raw = readJsonStorage<unknown>(KEY, null);
  return raw ? normalizeOutfit(raw) : { ...OUTFIT_DEFAULT };
}

export function saveOutfit(outfit: unknown): void {
  writeJsonStorage(KEY, normalizeOutfit(outfit));
}

/** Что сейчас надето на гонщике. */
export let wornOutfit: OutfitColors = { ...OUTFIT_DEFAULT };

export function applyOutfit(outfit: unknown): OutfitColors {
  const o = normalizeOutfit(outfit);
  wornOutfit = o;
  const parts = outfitParts;
  if (!parts) return o;
  if (parts.helmetMat) parts.helmetMat.color.set(o.helmet);
  if (parts.jacketMat) parts.jacketMat.color.set(o.jacket);
  if (parts.pantsMat) parts.pantsMat.color.set(o.pants);
  if (parts.bootsMat) parts.bootsMat.color.set(o.boots);
  return o;
}

export function resetOutfit(): OutfitColors {
  const next: OutfitColors = { ...OUTFIT_DEFAULT };
  saveOutfit(next);
  return applyOutfit(next);
}

export function initOutfit(): void {
  applyOutfit(clampOutfitToAchievements(loadOutfit()));
}

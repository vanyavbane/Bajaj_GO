/* =========================================================================
 * КАСТОМИЗАЦИЯ: ХРАНЕНИЕ, НОРМАЛИЗАЦИЯ И РАЗБЛОКИРОВКИ
 * -------------------------------------------------------------------------
 * Сохранение в localStorage, покупка наклеек, проверка достижений/пропуска
 * и чтение параметров шин.
 * ========================================================================= */
import { isQuteBody, isYuraType } from '../engine/ride/vehicle.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { BIKE_FRAMES } from '../engine/ride/bikeFrame.js';
import { BIKE_SPECS, tankOf } from '../models/motorcycle/specs.js';
import { G } from '../state.js';
import { readJsonStorage, writeJsonStorage } from '../storage.js';
import {
  CUSTOM_COLORS,
  EXHAUST_OPTIONS,
  HEADLIGHT_OPTIONS,
  SEASON_COLORS,
  SEASON_PASS_ACTIVE,
  SMOKE_COLORS,
  STICKER_LIMIT,
  STICKER_PRICE,
  STICKERS,
  TIRE_OPTIONS,
  findById,
  numberOr,
  type BikeCustomization,
  type StickerPlacement,
  type TireOption,
  type UnlockRule,
} from './catalog.js';
import { getPlayerStats } from '../playerStats.js';
import { pay } from '../wallet.js';
import { customColors, saveGarage } from '../catalog.js';
import { seasonPassUnlockedCosmetics } from '../seasonPass.js';

const STORE_KEY = 'bajajGO_customization';

let stickerUidSeq = 0;
function nextStickerUid(): string {
  stickerUidSeq += 1;
  return `st${Date.now().toString(36)}${stickerUidSeq}`;
}

/** Точка по умолчанию на боку бака: новая наклейка сразу видна и её можно тянуть. */
export function defaultStickerPlacement(
  bikeId: string,
  index: number,
  stickerId: string,
  forcedUid?: string
): StickerPlacement {
  const { w, h, len, y, z } = tankOf(bikeId);
  const side = index % 2 === 0 ? 1 : -1;
  const spreadZ = ((index % 3) - 1) * Math.min(0.12, len * 0.18);
  const spreadY = (Math.floor(index / 6) % 2) * Math.min(0.05, h * 0.16);
  return {
    uid: forcedUid || nextStickerUid(),
    id: stickerId,
    x: side * (w / 2),
    y: y + spreadY,
    z: z + spreadZ,
    nx: side,
    ny: 0,
    nz: 0,
  };
}

/** Версия места наклеек: 2 — после исправления колёсной базы моделей (12.2026). */
const PLACE_VERSION = 2;

/**
 * Старые наклейки стояли на растянутом байке. Переносит их вдоль байка по
 * приметам: передняя ось, края бака, задняя ось. Высота и бок не изменились.
 */
function moveOldSticker(p: StickerPlacement, bikeId: string): void {
  const spec = BIKE_SPECS[bikeId];
  if (!spec) return;
  const { frontZ, rearZ } = BIKE_FRAMES[spec.family];
  const tank = tankOf(bikeId);
  const was = [spec.family === 'avenger' ? -1.78 : -1.42, -0.87, -0.17, 0.68];
  const now = [frontZ, tank.z - tank.len / 2, tank.z + tank.len / 2, rearZ];
  if (p.z <= was[0]) p.z += now[0] - was[0];
  else if (p.z >= was[3]) p.z += now[3] - was[3];
  else {
    const i = p.z < was[1] ? 0 : p.z < was[2] ? 1 : 2;
    p.z = now[i] + ((p.z - was[i]) / (was[i + 1] - was[i])) * (now[i + 1] - now[i]);
  }
}

function normalizeStickerPlacement(raw: unknown, index: number): StickerPlacement | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const option = findById(STICKERS, rec.id ?? rec.sticker, 'none');
  if (option.id === 'none') return null;
  const pos = (rec.position && typeof rec.position === 'object' ? rec.position : rec) as Record<string, unknown>;
  const uid = typeof rec.uid === 'string' && rec.uid ? rec.uid : `p${index}`;
  return {
    uid,
    id: option.id,
    x: numberOr(pos.x, 0),
    y: numberOr(pos.y, 0),
    z: numberOr(pos.z, 0),
    nx: numberOr(rec.nx, 1),
    ny: numberOr(rec.ny, 0),
    nz: numberOr(rec.nz, 0),
  };
}

function normalizeStickerList(raw: unknown, bikeId: string): StickerPlacement[] {
  if (!raw) {
    const legacy = findById(STICKERS, raw === undefined ? 'none' : raw, 'none');
    return legacy.id === 'none' ? [] : [defaultStickerPlacement(bikeId, 0, legacy.id, `legacy-${legacy.id}`)];
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, index) => normalizeStickerPlacement(item, index))
    .filter((item): item is StickerPlacement => item !== null)
    .slice(0, STICKER_LIMIT);
}

function defaultBikeCustomization(): BikeCustomization {
  return {
    color: null,
    sticker: 'none',
    stickers: [],
    exhaust: 'stock',
    headlight: 'halogen',
    tires: 'road',
    smokeColor: 'gray',
  };
}

export function normalizeBikeCustomization(raw: unknown, bikeId: string = G.selectedBikeId): BikeCustomization {
  const d = defaultBikeCustomization();
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const color = src.color;
  d.color = typeof color === 'number' && Number.isFinite(color) ? color & 0xffffff : null;
  if (d.color !== null && !G.seasonPassActive && !CUSTOM_COLORS.some((c) => c.hex === d.color)) {
    d.color = null;
  }
  d.stickers = normalizeStickerList(Array.isArray(src.stickers) ? src.stickers : undefined, bikeId);
  if (!Array.isArray(src.stickers) && src.sticker && src.sticker !== 'none') {
    const legacy = findById(STICKERS, src.sticker, 'none');
    if (legacy.id !== 'none') {
      d.stickers = [defaultStickerPlacement(bikeId, 0, legacy.id, `legacy-${legacy.id}`)];
    }
  }
  d.sticker = d.stickers.length ? d.stickers[d.stickers.length - 1].id : 'none';
  const exhaustRaw = src.exhaust as Record<string, unknown> | string | undefined;
  const exhaustId = exhaustRaw && typeof exhaustRaw === 'object' ? exhaustRaw.type : exhaustRaw;
  d.exhaust = findById(EXHAUST_OPTIONS, exhaustId, 'stock').id;
  d.headlight = findById(HEADLIGHT_OPTIONS, src.headlight, 'halogen').id;
  d.tires = findById(TIRE_OPTIONS, src.tires, 'road').id;
  const smokeRaw = src.smokeColor ?? (exhaustRaw && typeof exhaustRaw === 'object' ? exhaustRaw.smokeColor : undefined);
  d.smokeColor = findById(SMOKE_COLORS, smokeRaw, 'gray').id;
  if (!G.seasonPassActive) d.smokeColor = 'gray';
  return d;
}

function getAchievementLevel(id: string): number {
  const stats = getPlayerStats();
  const list = stats && Array.isArray(stats.achievements) ? stats.achievements : [];
  const found = list.find((a: { id?: string; level?: number } | null) => a && a.id === id);
  return found ? Math.max(0, Number(found.level) || 0) : 0;
}

/** Наклейка получена как награда сезонного пропуска и остаётся навсегда. */
function isSeasonRewardUnlocked(option: { id?: string } | string | null | undefined): boolean {
  const id = typeof option === 'string' ? option : option?.id;
  if (!id) return false;
  const unlocked = Array.isArray(seasonPassUnlockedCosmetics) ? seasonPassUnlockedCosmetics : [];
  return unlocked.includes(id);
}

export function isCustomizationUnlocked(
  option: { id?: string; unlock?: UnlockRule | null } | null | undefined
): boolean {
  const unlock = option?.unlock;
  if (!unlock) return true;
  if (unlock.reward) return isSeasonRewardUnlocked(option);
  if (unlock.seasonPass) return Boolean(G.seasonPassActive);
  if (unlock.achievement) return getAchievementLevel(unlock.achievement) >= (Number(unlock.level) || 1);
  return true;
}

export function unlockLabel(option: { unlock?: UnlockRule | null } | null | undefined): string {
  const unlock = option?.unlock;
  if (!unlock) return '';
  if (unlock.reward) return 'Награда сезонного пропуска';
  if (unlock.seasonPass) return 'Сезонный пропуск';
  if (unlock.label) return `Открывается: ${unlock.label}`;
  if (unlock.achievement) return `Открывается за достижение (${unlock.achievement})`;
  return 'Недоступно';
}

function storageObj(): Record<string, BikeCustomization> {
  return G.bikeCustomization && typeof G.bikeCustomization === 'object' ? G.bikeCustomization : {};
}

function ownedStickerList(): string[] {
  if (!Array.isArray(G.ownedStickers)) G.ownedStickers = [];
  return G.ownedStickers;
}

export function isStickerOwned(stickerId: string): boolean {
  const option = findById(STICKERS, stickerId, 'none');
  if (option.id === 'none') return true;
  if (ownedStickerList().includes(option.id)) return true;
  if (option.unlock) return isCustomizationUnlocked(option);
  return false;
}

export function purchaseSticker(stickerId: string): { ok: boolean; owned?: boolean; reason?: string } {
  const option = findById(STICKERS, stickerId, 'none');
  if (option.id === 'none') return { ok: false, reason: 'none' };
  if (isStickerOwned(option.id)) return { ok: true, owned: true };
  if (!isCustomizationUnlocked(option)) return { ok: false, reason: 'locked' };
  if (!pay(STICKER_PRICE)) return { ok: false, reason: 'money' };
  ownedStickerList().push(option.id);
  saveBikeCustomization();
  G.audio.playSfx('purchase');
  return { ok: true, owned: true };
}

export function getBikeCustomization(bikeId: string = G.selectedBikeId): BikeCustomization {
  return normalizeBikeCustomization(storageObj()[bikeId], bikeId);
}

function sanitizeColor(color: unknown): number | null {
  if (color === null) return null;
  if (typeof color !== 'number' || !Number.isFinite(color)) return null;
  const hex = color & 0xffffff;
  const option = [...CUSTOM_COLORS, ...SEASON_COLORS].find((c) => c.hex === hex);
  if (option) return isCustomizationUnlocked(option) ? hex : null;
  return G.seasonPassActive ? hex : null;
}

export function setBikeCustomization(
  bikeId: string,
  patch: Partial<BikeCustomization> | null | undefined
): BikeCustomization {
  const current = getBikeCustomization(bikeId);
  const next = normalizeBikeCustomization({ ...current, ...(patch || {}) }, bikeId);
  if (patch && Object.hasOwn(patch, 'color')) {
    next.color = sanitizeColor(patch.color);
    if (next.color === null && customColors && typeof customColors === 'object') {
      delete customColors[bikeId];
    }
  }
  if (!isCustomizationUnlocked(findById(EXHAUST_OPTIONS, next.exhaust, 'stock'))) next.exhaust = 'stock';
  if (!isCustomizationUnlocked(findById(HEADLIGHT_OPTIONS, next.headlight, 'halogen'))) next.headlight = 'halogen';
  if (!isCustomizationUnlocked(findById(TIRE_OPTIONS, next.tires, 'road'))) next.tires = 'road';
  if (!isCustomizationUnlocked(findById(SMOKE_COLORS, next.smokeColor, 'gray'))) next.smokeColor = 'gray';
  G.bikeCustomization = { ...storageObj(), [bikeId]: next };
  return next;
}

export function saveBikeCustomization(): void {
  writeJsonStorage(STORE_KEY, {
    placeVersion: PLACE_VERSION,
    bikeCustomization: storageObj(),
    ownedStickers: ownedStickerList().slice(),
  });
  saveGarage();
}

export function loadBikeCustomization(): Record<string, BikeCustomization> {
  const parsed = readJsonStorage<{
    bikeCustomization?: Record<string, unknown>;
    ownedStickers?: unknown[];
    placeVersion?: number;
  } | null>(STORE_KEY, null);
  const src =
    parsed && typeof parsed === 'object' && parsed.bikeCustomization && typeof parsed.bikeCustomization === 'object'
      ? parsed.bikeCustomization
      : {};
  G.seasonPassActive = SEASON_PASS_ACTIVE;
  const knownSticker = (id: unknown): id is string =>
    typeof id === 'string' && STICKERS.some((s) => s.id === id && s.id !== 'none');
  G.ownedStickers = parsed && Array.isArray(parsed.ownedStickers) ? parsed.ownedStickers.filter(knownSticker) : [];
  for (const raw of Object.values(src)) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as Record<string, unknown>;
    if (Array.isArray(rec.stickers)) {
      for (const item of rec.stickers) {
        const it = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
        const id = it ? it.id || it.sticker : null;
        if (knownSticker(id) && !G.ownedStickers.includes(id)) G.ownedStickers.push(id);
      }
    } else if (knownSticker(rec.sticker)) {
      if (!G.ownedStickers.includes(rec.sticker)) G.ownedStickers.push(rec.sticker);
    }
  }
  const out: Record<string, BikeCustomization> = {};
  const moved = parsed?.placeVersion === PLACE_VERSION;
  for (const [bikeId, raw] of Object.entries(src)) {
    out[bikeId] = normalizeBikeCustomization(raw, bikeId);
    if (!moved) for (const p of out[bikeId].stickers) moveOldSticker(p, bikeId);
  }
  G.bikeCustomization = out;
  return out;
}

function storedTireOption(bikeId: string): TireOption {
  const raw = storageObj()[bikeId];
  const id = raw && typeof raw === 'object' ? raw.tires : 'road';
  return findById(TIRE_OPTIONS, id, 'road');
}

export function getTireGripMult(bikeId: string = G.selectedBikeId): number {
  return storedTireOption(bikeId).gripMult || 1;
}

export function getTireType(bikeId: string = G.selectedBikeId): TireOption['id'] {
  return storedTireOption(bikeId).id;
}

export function canCustomizeBike(bike: { id?: string; vType?: string } | null | undefined): boolean {
  if (!bike) return false;
  if (isWalkerBike(bike) || isQuteBody(bike.vType) || isYuraType(bike.vType)) return false;
  return true;
}

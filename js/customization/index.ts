/* =========================================================================
 * КАСТОМИЗАЦИЯ МОТОЦИКЛА: ПРИМЕНЕНИЕ, РЕДАКТОР НАКЛЕЕК И ИНИЦИАЛИЗАЦИЯ
 * -------------------------------------------------------------------------
 * Каталоги опций — catalog.ts, хранение/разблокировки — store.ts,
 * процедурные текстуры — textures.js, 3D-наклейки — stickers3d.ts.
 * ========================================================================= */
import { G } from '../state.js';
import {
  CUSTOM_COLORS,
  CUSTOMIZATION_UNLOCKS,
  EXHAUST_OPTIONS,
  HEADLIGHT_OPTIONS,
  SEASON_COLORS,
  SEASON_PASS_ACTIVE,
  SMOKE_COLORS,
  STICKER_LIMIT,
  STICKER_PRICE,
  STICKERS,
  TIRE_OPTIONS,
  exhaustOption,
  findById,
  headlightOption,
  numberOr,
  smokeColorOption,
  tireOption,
  type BikeCustomization,
  type StickerPlacement,
} from './catalog.js';
import {
  applyStickerTransform,
  createBikeStickerGroup,
  ensurePlayerStickerGroup,
  stickerSize,
  syncStickerGroup,
  updateBikeStickerVisibility,
} from './stickers3d.js';
import {
  canCustomizeBike,
  defaultBikeCustomization,
  defaultStickerPlacement,
  getAchievementLevel,
  getBikeCustomization,
  getTireGripMult,
  getTireType,
  isCustomizationUnlocked,
  isSeasonRewardUnlocked,
  isStickerOwned,
  loadBikeCustomization,
  normalizeBikeCustomization,
  purchaseSticker,
  saveBikeCustomization,
  setBikeCustomization,
  unlockLabel,
} from './store.js';
import { createStickerDecalMaterial, getTreadTexture, stickerDataUrl } from './textures.js';

export {
  CUSTOM_COLORS,
  CUSTOMIZATION_UNLOCKS,
  EXHAUST_OPTIONS,
  HEADLIGHT_OPTIONS,
  SEASON_COLORS,
  SEASON_PASS_ACTIVE,
  SMOKE_COLORS,
  STICKER_LIMIT,
  STICKER_PRICE,
  STICKERS,
  TIRE_OPTIONS,
  applyStickerTransform,
  canCustomizeBike,
  createBikeStickerGroup,
  createStickerDecalMaterial,
  defaultBikeCustomization,
  ensurePlayerStickerGroup,
  exhaustOption,
  getAchievementLevel,
  getBikeCustomization,
  getTireGripMult,
  getTireType,
  getTreadTexture,
  headlightOption,
  isCustomizationUnlocked,
  isSeasonRewardUnlocked,
  isStickerOwned,
  loadBikeCustomization,
  normalizeBikeCustomization,
  purchaseSticker,
  saveBikeCustomization,
  setBikeCustomization,
  smokeColorOption,
  stickerDataUrl,
  stickerSize,
  syncStickerGroup,
  tireOption,
  unlockLabel,
  updateBikeStickerVisibility,
};

const HEADLIGHT_BASE = { color: 0xfff8e1, emissive: 0xfff4d6 };

function applyHeadlight(cfg: BikeCustomization): void {
  const opt = headlightOption(cfg.headlight);
  if (G.M?.headlightMat) {
    G.M.headlightMat.color.setHex(opt.color);
    G.M.headlightMat.emissive.setHex(opt.emissive);
  }
  G.headlightGlowScale = opt.glow || 1;
  G.headlightBeam = {
    intensityMult: opt.intensity || 1,
    distanceMult: 1 + Math.max(0, (opt.intensity || 1) - 1) * 0.5,
    color: opt.color,
  };
  G.headlightVersion = (G.headlightVersion || 0) + 1;
}

function applyTires(cfg: BikeCustomization): void {
  const opt = tireOption(cfg.tires);
  const map = getTreadTexture(opt.tread);
  for (const mat of [G.playerTireMat, G.playerTreadMat]) {
    if (!mat) continue;
    if (mat.map !== map) {
      mat.map = map;
      mat.needsUpdate = true;
    }
  }
}

function applyExhaust(cfg: BikeCustomization): void {
  const opt = exhaustOption(cfg.exhaust);
  const color = smokeColorOption(cfg.smokeColor);
  G.playerExhaustSmoke = {
    active: Boolean(opt.smoke),
    interval: opt.id === 'straight' ? 0.16 : 0.32,
    size: opt.id === 'straight' ? 0.34 : 0.22,
    colorHex: color.hex,
    timer: 0,
  };
}

function applyStickers(cfg: BikeCustomization, bikeId: string): void {
  const group = ensurePlayerStickerGroup();
  if (!group) return;
  syncStickerGroup(group, cfg.stickers, bikeId, null);
}

/** Сброс к заводскому виду: qute/Юра/пеший и выход в меню без кастома. */
export function resetPlayerCustomization(): void {
  if (G.M?.headlightMat) {
    G.M.headlightMat.color.setHex(HEADLIGHT_BASE.color);
    G.M.headlightMat.emissive.setHex(HEADLIGHT_BASE.emissive);
  }
  G.headlightGlowScale = 1;
  G.headlightBeam = { intensityMult: 1, distanceMult: 1, color: 0xfff6d6 };
  G.headlightVersion = (G.headlightVersion || 0) + 1;
  for (const mat of [G.playerTireMat, G.playerTreadMat]) {
    if (!mat) continue;
    if (mat.map) {
      mat.map = null;
      mat.needsUpdate = true;
    }
  }
  G.playerExhaustSmoke = { active: false, interval: 0, size: 0, colorHex: 0x3a3f45, timer: 0 };
  const group = G.bikeStickerGroup;
  if (group) {
    syncStickerGroup(group, [], G.selectedBikeId, null);
    group.visible = false;
  }
}

export function applyBikeCustomization(bikeId: string = G.selectedBikeId): BikeCustomization {
  const bike = (G.bikeCatalog || []).find((b) => b && b.id === bikeId);
  const cfg = getBikeCustomization(bikeId);
  if (!bike || !canCustomizeBike(bike)) {
    resetPlayerCustomization();
    return cfg;
  }
  applyHeadlight(cfg);
  applyTires(cfg);
  applyExhaust(cfg);
  applyStickers(cfg, bikeId);
  return cfg;
}

/* =========================================================================
 * РЕДАКТИРОВАНИЕ НАКЛЕЕК В ВИТРИНЕ
 * ========================================================================= */

let stickerEdit: { bikeId: string; placements: StickerPlacement[]; selectedUid: string | null } | null = null;

function syncEditingPreview(): void {
  if (!stickerEdit) return;
  const group = G.shopPreviewStickerGroup;
  if (!group) return;
  syncStickerGroup(group, stickerEdit.placements, stickerEdit.bikeId, stickerEdit.selectedUid);
}

export function beginStickerEdit(bikeId: string = G.selectedBikeId): StickerPlacement[] {
  if (stickerEdit && stickerEdit.bikeId === bikeId) return stickerEdit.placements;
  const cfg = getBikeCustomization(bikeId);
  stickerEdit = {
    bikeId,
    placements: cfg.stickers.map((item) => ({ ...item })),
    selectedUid: null,
  };
  return stickerEdit.placements;
}

export function isStickerEditing(bikeId?: string): boolean {
  return Boolean(stickerEdit) && (!bikeId || stickerEdit?.bikeId === bikeId);
}

export function getStickerPlacements(bikeId: string = G.selectedBikeId): StickerPlacement[] {
  if (stickerEdit && stickerEdit.bikeId === bikeId) return stickerEdit.placements;
  return getBikeCustomization(bikeId).stickers;
}

export function getSelectedStickerUid(): string | null {
  return stickerEdit ? stickerEdit.selectedUid : null;
}

export function selectBikeSticker(uid: string | null): void {
  if (!stickerEdit) return;
  stickerEdit.selectedUid = uid || null;
  syncEditingPreview();
}

export function addBikeSticker(stickerId: string): { ok: boolean; placement?: StickerPlacement; reason?: string } {
  if (!stickerEdit) return { ok: false, reason: 'not-editing' };
  if (stickerEdit.placements.length >= STICKER_LIMIT) return { ok: false, reason: 'limit' };
  const option = findById(STICKERS, stickerId, 'none');
  if (option.id === 'none') return { ok: false, reason: 'none' };
  if (!isStickerOwned(option.id)) return { ok: false, reason: 'locked' };
  const placement = defaultStickerPlacement(stickerEdit.bikeId, stickerEdit.placements.length, option.id);
  stickerEdit.placements.push(placement);
  stickerEdit.selectedUid = placement.uid;
  syncEditingPreview();
  return { ok: true, placement };
}

export function moveBikeSticker(
  uid: string,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number
): boolean {
  if (!stickerEdit) return false;
  const placement = stickerEdit.placements.find((item) => item.uid === uid);
  if (!placement) return false;
  placement.x = numberOr(x, placement.x);
  placement.y = numberOr(y, placement.y);
  placement.z = numberOr(z, placement.z);
  placement.nx = numberOr(nx, placement.nx);
  placement.ny = numberOr(ny, placement.ny);
  placement.nz = numberOr(nz, placement.nz);
  syncEditingPreview();
  return true;
}

export function removeBikeSticker(uid: string): boolean {
  if (!stickerEdit) return false;
  const before = stickerEdit.placements.length;
  stickerEdit.placements = stickerEdit.placements.filter((item) => item.uid !== uid);
  if (stickerEdit.selectedUid === uid) stickerEdit.selectedUid = null;
  if (stickerEdit.placements.length === before) return false;
  syncEditingPreview();
  return true;
}

export function saveStickerEdit(): boolean {
  if (!stickerEdit) return false;
  const bikeId = stickerEdit.bikeId;
  const stickers = stickerEdit.placements.map((item) => ({ ...item }));
  setBikeCustomization(bikeId, {
    stickers,
    sticker: stickers.length ? stickers[stickers.length - 1].id : 'none',
  });
  stickerEdit = null;
  saveBikeCustomization();
  if (bikeId === G.selectedBikeId) applyBikeCustomization(bikeId);
  return true;
}

export function cancelStickerEdit(): boolean {
  if (!stickerEdit) return false;
  const bikeId = stickerEdit.bikeId;
  stickerEdit = null;
  const group = G.shopPreviewStickerGroup;
  if (group) syncStickerGroup(group, getBikeCustomization(bikeId).stickers, bikeId, null);
  return true;
}

export function initBikeCustomization(): void {
  loadBikeCustomization();

  const seeded = { ...(G.bikeCustomization || {}) };
  const legacy = G.customColors && typeof G.customColors === 'object' ? G.customColors : {};
  for (const [bikeId, hex] of Object.entries(legacy)) {
    if (seeded[bikeId] || typeof hex !== 'number' || !Number.isFinite(hex)) continue;
    seeded[bikeId] = normalizeBikeCustomization({ color: hex });
  }
  G.bikeCustomization = seeded;

  G.seasonPassActive = SEASON_PASS_ACTIVE;
  G.getBikeCustomization = getBikeCustomization;
  G.setBikeCustomization = setBikeCustomization;
  G.saveBikeCustomization = saveBikeCustomization;
  G.getTireGripMult = getTireGripMult;
  G.getTireType = getTireType;
  G.applyBikeCustomization = applyBikeCustomization;
  G.resetPlayerCustomization = resetPlayerCustomization;
  G.updateBikeStickerVisibility = updateBikeStickerVisibility;
  G.beginStickerEdit = beginStickerEdit;
  G.isStickerEditing = isStickerEditing;
  G.getStickerPlacements = getStickerPlacements;
  G.getSelectedStickerUid = getSelectedStickerUid;
  G.selectBikeSticker = selectBikeSticker;
  G.addBikeSticker = addBikeSticker;
  G.moveBikeSticker = moveBikeSticker;
  G.removeBikeSticker = removeBikeSticker;
  G.saveStickerEdit = saveStickerEdit;
  G.cancelStickerEdit = cancelStickerEdit;
  G.purchaseSticker = purchaseSticker;
  G.isStickerOwned = isStickerOwned;

  ensurePlayerStickerGroup();
  applyBikeCustomization(G.selectedBikeId);
}

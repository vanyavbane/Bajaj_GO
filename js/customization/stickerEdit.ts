/* =========================================================================
 * КАСТОМИЗАЦИЯ: РАССТАНОВКА НАКЛЕЕК НА ВИТРИНЕ
 * -------------------------------------------------------------------------
 * Черновик: игрок добавляет, двигает и снимает наклейки, на мотоцикл они
 * попадают по «Сохранить». «Отмена» и уход с экрана возвращают как было.
 * ========================================================================= */
import type * as THREE from 'three';
import type { StickerPlacement } from '../engine/save/schemas.js';
import { G } from '../state.js';
import { applyBikeCustomization } from './apply.js';
import { STICKER_LIMIT } from './catalog.js';
import { stickerOnTank } from './placement.js';
import { syncStickerGroup } from './stickers3d.js';
import { getBikeCustomization, setBikeCustomization } from './store.js';

let draft: { bikeId: string; placements: StickerPlacement[]; selectedUid: string | null } | null = null;
/** Наклейки модели на витрине (ставит shopPreview.ts). */
let previewGroup: THREE.Group | null = null;

export function setPreviewStickerGroup(group: THREE.Group | null, bikeId: string): void {
  previewGroup = group;
  showStickers(bikeId);
}

/** Витрина показывает черновик, а без него — то, что на мотоцикле. */
export function showStickers(bikeId: string): void {
  if (previewGroup) syncStickerGroup(previewGroup, stickerPlacements(bikeId), bikeId, selectedStickerUid());
}

export function beginStickerEdit(bikeId: string): void {
  if (draft?.bikeId === bikeId) return;
  draft = { bikeId, placements: getBikeCustomization(bikeId).stickers.map((p) => ({ ...p })), selectedUid: null };
}

export const isStickerEditing = (): boolean => draft !== null;

export function stickerPlacements(bikeId: string): readonly StickerPlacement[] {
  return draft?.bikeId === bikeId ? draft.placements : getBikeCustomization(bikeId).stickers;
}

export const selectedStickerUid = (): string | null => draft?.selectedUid ?? null;

export function selectBikeSticker(uid: string | null): void {
  if (!draft) return;
  draft.selectedUid = uid;
  showStickers(draft.bikeId);
}

/** Новая наклейка — на баке и сразу выбрана. */
export function addBikeSticker(stickerId: string): void {
  if (!draft || draft.placements.length >= STICKER_LIMIT) return;
  const placement = stickerOnTank(draft.bikeId, draft.placements.length, stickerId);
  draft.placements.push(placement);
  selectBikeSticker(placement.uid);
}

/** Точка и нормаль — в координатах мотоцикла. */
export function moveBikeSticker(uid: string, at: THREE.Vector3, normal: THREE.Vector3): void {
  const placement = draft?.placements.find((p) => p.uid === uid);
  if (!draft || !placement) return;
  Object.assign(placement, { x: at.x, y: at.y, z: at.z, nx: normal.x, ny: normal.y, nz: normal.z });
  showStickers(draft.bikeId);
}

export function removeBikeSticker(uid: string): void {
  if (!draft) return;
  draft.placements = draft.placements.filter((p) => p.uid !== uid);
  selectBikeSticker(null);
}

export function saveStickerEdit(): void {
  if (!draft) return;
  const { bikeId, placements } = draft;
  draft = null;
  setBikeCustomization(bikeId, { stickers: placements });
  if (bikeId === G.selectedBikeId) applyBikeCustomization();
}

export function cancelStickerEdit(): void {
  if (!draft) return;
  const { bikeId } = draft;
  draft = null;
  showStickers(bikeId);
}

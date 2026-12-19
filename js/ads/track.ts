import type { AdManagerSlot } from '../game-state.d.ts';
import { type AdFolderKind, type VideoPlacement, materialId } from './store.js';

/** Где стоит щит на дороге. Видео и выбор баннера спрашивают это, не друг друга. */

export function placementKey(slot: AdManagerSlot | null | undefined, kind: AdFolderKind): string {
  if (slot && typeof slot.id === 'string' && slot.id) return `${kind}:${slot.id}`;
  if (slot?.slot && Number.isFinite(slot.slot.idx)) return `${kind}:${slot.slot.idx}`;
  return `${kind}:material-${materialId(slot?.material)}`;
}

export function slotWorldS(slot: AdManagerSlot | null | undefined): number | null {
  const offset = slot && Number.isFinite(slot.sOffset) ? Number(slot.sOffset) : 0;
  if (slot?.slot && typeof slot.slot.s === 'number' && Number.isFinite(slot.slot.s)) {
    return slot.slot.s + offset;
  }
  if (slot && typeof slot.s === 'number' && Number.isFinite(slot.s)) {
    return slot.s + offset;
  }
  return null;
}

export function placementWorldS(placement: VideoPlacement): number | null {
  const slot = placement.slot;
  if (slot && typeof slot.s === 'number' && Number.isFinite(slot.s)) {
    return slot.s + placement.sOffset;
  }
  return null;
}

export function placementVisible(placement: VideoPlacement): boolean {
  const roadSlot = placement.slot;
  if (roadSlot?.billboard?.group) {
    return roadSlot.billboard.group.visible !== false;
  }
  return true;
}

export function slotVisible(slot: AdManagerSlot | null | undefined): boolean {
  if (slot?.slot?.billboard?.group) {
    return slot.slot.billboard.group.visible !== false;
  }
  return true;
}

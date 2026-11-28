import { materialId } from './store.js';

/** @typedef {import('../game-state.d.ts').AdManagerSlot} AdManagerSlot */
/** @typedef {import('./store.js').VideoPlacement} VideoPlacement */

/** Где стоит щит на дороге. Видео и выбор баннера спрашивают это, не друг друга. */

/** @param {AdManagerSlot} slot @param {'billboards'|'overheads'} kind */
export function placementKey(slot, kind) {
  if (slot && typeof slot.id === 'string' && slot.id) return kind + ':' + slot.id;
  if (slot && slot.slot && Number.isFinite(slot.slot.idx)) return kind + ':' + slot.slot.idx;
  return kind + ':material-' + materialId(slot && slot.material);
}

/** @param {AdManagerSlot} slot */
export function slotWorldS(slot) {
  const offset = slot && Number.isFinite(slot.sOffset) ? Number(slot.sOffset) : 0;
  if (slot && slot.slot && Number.isFinite(slot.slot.s)) return slot.slot.s + offset;
  if (slot && Number.isFinite(slot.s)) return Number(slot.s) + offset;
  return null;
}

/** @param {VideoPlacement} placement */
export function placementWorldS(placement) {
  const slot = placement.slot;
  if (slot && Number.isFinite(slot.s)) return slot.s + placement.sOffset;
  return null;
}

/** @param {VideoPlacement} placement */
export function placementVisible(placement) {
  const roadSlot = placement.slot;
  if (roadSlot && roadSlot.billboard && roadSlot.billboard.group) {
    return roadSlot.billboard.group.visible !== false;
  }
  return true;
}

/** @param {AdManagerSlot} slot */
export function slotVisible(slot) {
  if (slot && slot.slot && slot.slot.billboard && slot.slot.billboard.group) {
    return slot.slot.billboard.group.visible !== false;
  }
  return true;
}

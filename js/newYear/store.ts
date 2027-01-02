/* =========================================================================
 * НОВЫЙ ГОД: ХРАНИЛИЩЕ МЕШКА ПОДАРКОВ И ПЕРЕКЛЮЧАТЕЛЯ ЗИМНЕГО РЕЖИМА
 * -------------------------------------------------------------------------
 * Сохраняется в localStorage через js/storage.ts (ключ bajajGO_newYear).
 * ========================================================================= */
import {
  canClaimNewYearBonus,
  emptyNewYearBag,
  NEW_YEAR_COLLECTION_BONUS,
  type NewYearBagState,
  type NewYearTreatId,
  recordNewYearPickup,
  sanitizeNewYearBag,
} from '../engine/world/newYear.js';
import { SAVE_KEYS } from '../engine/save/keys.js';
import { createStoreSignal } from '../engine/store.js';
import { readJsonStorage, writeJsonStorage } from '../storage.js';
import { earn } from '../wallet.js';

const STORAGE_KEY = SAVE_KEYS.newYear;

export const newYearSignal = createStoreSignal();

let cached: NewYearBagState | null = null;

function load(): NewYearBagState {
  if (!cached) {
    cached = sanitizeNewYearBag(readJsonStorage<unknown>(STORAGE_KEY, emptyNewYearBag()));
  }
  return cached;
}

function save(next: NewYearBagState): void {
  cached = next;
  writeJsonStorage(STORAGE_KEY, next);
  newYearSignal.notify();
}

export function getNewYearBag(): Readonly<NewYearBagState> {
  return load();
}

export function isNewYearEnabled(): boolean {
  return load().enabled;
}

export function setNewYearEnabled(enabled: boolean): void {
  const cur = load();
  if (cur.enabled === enabled) return;
  save({ ...cur, enabled });
}

export function collectNewYearTreat(id: NewYearTreatId): { isNew: boolean; completedNow: boolean } {
  const { next, isNew, completedNow } = recordNewYearPickup(load(), id);
  save(next);
  return { isNew, completedNow };
}

export function claimNewYearCollectionBonus(): boolean {
  const cur = load();
  if (!canClaimNewYearBonus(cur)) return false;
  save({ ...cur, collectionBonusClaimed: true });
  earn(NEW_YEAR_COLLECTION_BONUS);
  return true;
}

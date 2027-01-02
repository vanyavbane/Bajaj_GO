/* =========================================================================
 * ПРОБЕГ МОТОЦИКЛОВ
 * -------------------------------------------------------------------------
 * Метры по каждому мотоциклу, отдельно от гаража: { ns125: 12345, ... }.
 * Метры заезда приносит js/progress.ts.
 * ========================================================================= */
import { SAVE_KEYS } from './engine/save/keys.js';
import { Mileage } from './engine/save/schemas.js';
import { G } from './state.js';
import { readSave, writeJsonStorage } from './storage.js';

const MILEAGE_KEY = SAVE_KEYS.mileage;

let mileage: Record<string, number> = {};
let dirty = false;

export function getBikeMileage(bikeId: string): number {
  return mileage[bikeId] ?? 0;
}

export function addMileage(meters: number): void {
  if (!Number.isFinite(meters) || meters <= 0) return;
  mileage[G.selectedBikeId] = getBikeMileage(G.selectedBikeId) + meters;
  dirty = true;
}

export function saveMileage(): void {
  if (dirty && writeJsonStorage(MILEAGE_KEY, mileage)) dirty = false;
}

export function initMileage(): void {
  mileage = readSave(MILEAGE_KEY, Mileage, {});
  dirty = false;
}

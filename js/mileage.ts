/* =========================================================================
 * ПРОБЕГ МОТОЦИКЛОВ
 * -------------------------------------------------------------------------
 * Метры по каждому мотоциклу, отдельно от гаража: { ns125: 12345, ... }.
 * Метры заезда приносит js/progress.ts.
 * ========================================================================= */
import { Mileage } from './engine/save/schemas.js';
import { G } from './state.js';
import { readSave, writeJsonStorage } from './storage.js';

const MILEAGE_KEY = 'bajajGO_mileage';

let mileage: Record<string, number> = {};

export function getBikeMileage(bikeId: string): number {
  return mileage[bikeId] ?? 0;
}

export function addMileage(meters: number): void {
  mileage[G.selectedBikeId] = getBikeMileage(G.selectedBikeId) + meters;
}

export function saveMileage(): void {
  writeJsonStorage(MILEAGE_KEY, mileage);
}

export function initMileage(): void {
  mileage = readSave(MILEAGE_KEY, Mileage, {});
}

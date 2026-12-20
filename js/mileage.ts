import { G } from './state.js';
import { readJsonStorage, writeJsonStorage } from './storage.js';

/**
 * Пробег по каждому мотоциклу. Хранится отдельно от гаража в метрах:
 * { ns125: 12345, boxer100es: 670, ... }.
 * Счётчик только прибавляется: крах, выход в меню и pagehide дописывают
 * разницу между текущим G.distance и уже зачисленным куском заезда.
 */
const MILEAGE_KEY = 'bajajGO_mileage';

const mileage: Record<string, number> = {};
let creditedKm = 0;

function saveMileage(): void {
  writeJsonStorage(MILEAGE_KEY, mileage);
}

export function getBikeMileage(bikeId: string = G.selectedBikeId): number {
  const meters = Number(mileage[bikeId]);
  return Number.isFinite(meters) && meters > 0 ? meters : 0;
}

/** Дописывает в счётчик выбранного мотоцикла только новый кусок заезда. */
export function creditRunMileage(): number {
  const km = G.distance;
  if (!Number.isFinite(km) || km <= 0) {
    creditedKm = 0;
    return 0;
  }
  const deltaKm = km - creditedKm;
  if (deltaKm <= 0.0001) return 0;
  creditedKm = km;
  const id = G.selectedBikeId;
  mileage[id] = getBikeMileage(id) + deltaKm * 1000;
  saveMileage();
  return deltaKm * 1000;
}

export function resetRunMileage(): void {
  creditedKm = 0;
}

/** Загружает пробег и дописывает его при закрытии страницы. */
export function initMileage(): void {
  const saved = readJsonStorage<Record<string, unknown>>(MILEAGE_KEY, {});
  for (const [id, value] of Object.entries(saved)) {
    const meters = Number(value);
    if (Number.isFinite(meters) && meters > 0) mileage[id] = meters;
  }

  addEventListener('pagehide', creditRunMileage);
  addEventListener('beforeunload', creditRunMileage);
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') creditRunMileage();
  });
}

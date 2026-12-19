/* =========================================================================
 * ЭКОНОМИКА: СОСТОЯНИЕ И СОХРАНЕНИЕ
 * -------------------------------------------------------------------------
 * Топливо (G.fuelM), износ деталей, режим «своим ходом» (G.limpMode)
 * и активный заказ. Всё, что переживает перезагрузку, пишет saveEco().
 * Топливо и limpMode лежат на G: их читает цикл заезда.
 * ========================================================================= */
import type { EffectiveStats } from '../game-state.d.ts';
import { G } from '../state.js';
import { readJsonStorage, readStorage, removeStorage, writeJsonStorage, writeStorage } from '../storage.js';
import {
  type DeliveryOrder, FUEL_RANGE_M, ORDER_MIN_TIME, SERVICE_BASE_PRICE,
  WEAR_CAP, WEAR_LIMITS, WEAR_PARTS, type WearPart
} from './catalog.js';

const clamp = G.clamp;

function readStoredNumber(key: string, fallback: number): number {
  const raw = readStorage(key);
  if (raw === null) return fallback;
  const v = Number(raw);
  return Number.isFinite(v) ? v : fallback;
}

export interface EconomyState {
  wear: Record<WearPart, number>;
  order: DeliveryOrder | null;
}

/**
 * Состояние экономики между заездами.
 * `wear` — пройденные метры каждой детали с момента замены.
 * `order` — активный заказ на доставку или null.
 */
export const eco: EconomyState = {
  wear: { pads: 0, oil: 0, plugs: 0 },
  order: null,
};

/** Читает сохранение. Битые записи не роняют игру: детали новые, заказа нет. */
export function loadEco(): void {
  G.fuelM = clamp(readStoredNumber('bajajGO_fuel', FUEL_RANGE_M), 0, FUEL_RANGE_M);
  const w = readJsonStorage<Record<string, unknown>>('bajajGO_wear', {});
  if (w && typeof w === 'object') {
    for (const p of WEAR_PARTS) {
      const v = Number(w[p]);
      eco.wear[p] = Number.isFinite(v) ? clamp(v, 0, WEAR_LIMITS[p] * WEAR_CAP) : 0;
    }
  }

  G.limpMode = readStorage('bajajGO_limp') === '1';
  const o = readJsonStorage<Record<string, unknown> | null>('bajajGO_order', null);
  if (o && typeof o === 'object' && o.restaurant) {
    eco.order = {
      restaurant: String(o.restaurant),
      targetS: null,
      remainingM: Math.max(0, Number(o.remainingM) || 0),
      timeLimit: Math.max(1, Number(o.timeLimit) || ORDER_MIN_TIME),
      timeLeft: Number(o.timeLeft) || 0,
      baseReward: Math.max(1, Number(o.baseReward) || 100),
      penaltyApplied: !!o.penaltyApplied
    };
  } else {
    eco.order = null;
  }
}

export function saveEco(): void {
  writeStorage('bajajGO_fuel', String(Math.round(G.fuelM)));
  writeJsonStorage('bajajGO_wear', {
    pads: Math.round(eco.wear.pads),
    oil: Math.round(eco.wear.oil),
    plugs: Math.round(eco.wear.plugs)
  });
  writeStorage('bajajGO_limp', G.limpMode ? '1' : '0');
  const order = eco.order;
  if (order) {
    writeJsonStorage('bajajGO_order', {
      restaurant: order.restaurant,
      remainingM: Math.max(0, Math.round(order.remainingM)),
      timeLimit: order.timeLimit,
      timeLeft: Number(order.timeLeft.toFixed(2)),
      baseReward: order.baseReward,
      penaltyApplied: order.penaltyApplied
    });
  } else {
    removeStorage('bajajGO_order');
  }
}

export function fuelPercent(): number {
  return clamp(G.fuelM / FUEL_RANGE_M, 0, 1) * 100;
}

export function wearLeftPct(part: WearPart): number {
  return clamp(1 - eco.wear[part] / WEAR_LIMITS[part], 0, 1) * 100;
}

/** Износ ухудшает торможение, динамику и максимальную скорость. */
export function applyWearToStats(stats: EffectiveStats): EffectiveStats {
  const padsFrac = clamp(eco.wear.pads / WEAR_LIMITS.pads, 0, 1);
  const oilFrac = clamp(eco.wear.oil / WEAR_LIMITS.oil, 0, 1);
  const plugsFrac = clamp(eco.wear.plugs / WEAR_LIMITS.plugs, 0, 1);
  stats.brakeDecel *= (1 - 0.35 * padsFrac);
  stats.accel *= (1 - 0.30 * oilFrac);
  stats.maxSpeed = Math.max(45, stats.maxSpeed * (1 - 0.18 * plugsFrac));
  stats.wearBrakePct = Math.round(padsFrac * 35);
  stats.wearAccelPct = Math.round(oilFrac * 30);
  stats.wearSpeedPct = Math.round(plugsFrac * 18);
  return stats;
}

/** Цена замены детали: дороже у дорогих мотоциклов, кратно 50 ₽. */
export function servicePrice(part: WearPart): number {
  const bike = G.selectedBike();
  const factor = 1 + (bike.price > 0 ? bike.price / 24000 : 0);
  return Math.round(SERVICE_BASE_PRICE[part] * factor / 50) * 50;
}

/** Проехали `traveled` метров: тратится топливо, изнашиваются детали. */
export function spendDistance(traveled: number): void {
  if (!(traveled > 0)) return;
  if (G.fuelM > 0) G.fuelM = Math.max(0, G.fuelM - traveled);
  for (const part of WEAR_PARTS) {
    eco.wear[part] = Math.min(WEAR_LIMITS[part] * WEAR_CAP, eco.wear[part] + traveled);
  }
}

/** Полный бак и новые детали. */
export function restoreAll(): void {
  G.fuelM = FUEL_RANGE_M;
  for (const part of WEAR_PARTS) eco.wear[part] = 0;
  G.limpMode = false;
  saveEco();
}

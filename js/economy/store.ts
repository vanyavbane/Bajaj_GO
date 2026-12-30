/* =========================================================================
 * ЭКОНОМИКА: СОСТОЯНИЕ И СОХРАНЕНИЕ
 * -------------------------------------------------------------------------
 * Топливо (G.fuelM), износ деталей, режим «своим ходом» (G.limpMode)
 * и активный заказ. Всё, что переживает перезагрузку, пишет saveEco().
 * Топливо и limpMode лежат на G: их читает цикл заезда.
 * ========================================================================= */

import { addUpgradeProgress, selectedBike } from '../catalog.js';
import { reportDailyQuestAction } from '../dailyQuests.js';
import type { DeliveryOrder } from '../engine/economy/orders.js';
import { clamp } from '../engine/math.js';
import { LootStash, Order, RepairParts, Wear } from '../engine/save/schemas.js';
import {
  bestStashLootForUpgrade,
  LOOT_CATALOG,
  type LootItemDef,
  lootItemById,
  lootMatchesUpgrade,
} from '../engine/world/loot.js';
import type { BikeStats, EffectiveStats, TuningUpgrade } from '../game-state.d.ts';
import { G } from '../state.js';
import { readSave, readStorage, removeStorage, writeJsonStorage, writeStorage } from '../storage.js';
import { earn, pay } from '../wallet.js';
import {
  FUEL_RANGE_M,
  REPAIR_PART_COST,
  SELF_REPAIR_LIMIT_PCT,
  SERVICE_BASE_PRICE,
  WEAR_CAP,
  WEAR_LIMITS,
  WEAR_PARTS,
  type WearPart,
} from './catalog.js';

function readStoredNumber(key: string, fallback: number): number {
  const raw = readStorage(key);
  if (raw === null) return fallback;
  const v = Number(raw);
  return Number.isFinite(v) ? v : fallback;
}

export interface EconomyState {
  wear: Record<WearPart, number>;
  order: DeliveryOrder | null;
  /** Универсальные ремонтные запчасти, собранные на трассе или разобранные из хлама. */
  repairParts: number;
  /** Склад найденных на трассе деталей и хлама: id предмета → количество. */
  loot: Record<string, number>;
}

/**
 * Состояние экономики между заездами.
 * `wear` — пройденные метры каждой детали с момента замены.
 * `order` — активный заказ на доставку или null.
 */
export const eco: EconomyState = {
  wear: { pads: 0, oil: 0, plugs: 0, filter: 0 },
  order: null,
  repairParts: 0,
  loot: {},
};

/** Читает сохранение. Битые записи не роняют игру: детали новые, заказа нет. */
export function loadEco(): void {
  G.fuelM = clamp(readStoredNumber('bajajGO_fuel', FUEL_RANGE_M), 0, FUEL_RANGE_M);
  const w = readSave('bajajGO_wear', Wear, { pads: 0, oil: 0, plugs: 0, filter: 0 });
  for (const p of WEAR_PARTS) eco.wear[p] = clamp(w[p], 0, WEAR_LIMITS[p] * WEAR_CAP);
  eco.repairParts = readSave('bajajGO_repairParts', RepairParts, 0);
  const savedLoot = readSave('bajajGO_loot', LootStash, {});
  eco.loot = {};
  for (const [id, count] of Object.entries(savedLoot)) {
    if (count > 0 && lootItemById(id)) eco.loot[id] = Math.floor(count);
  }

  G.limpMode = readStorage('bajajGO_limp') === '1';
  const o = readSave('bajajGO_order', Order, null);
  eco.order = o ? { ...o, targetS: null } : null;
}

export function saveEco(): void {
  writeStorage('bajajGO_fuel', String(Math.round(G.fuelM)));
  writeJsonStorage('bajajGO_wear', {
    pads: Math.round(eco.wear.pads),
    oil: Math.round(eco.wear.oil),
    plugs: Math.round(eco.wear.plugs),
    filter: Math.round(eco.wear.filter),
  });
  writeStorage('bajajGO_repairParts', String(eco.repairParts));
  writeJsonStorage('bajajGO_loot', eco.loot);
  writeStorage('bajajGO_limp', G.limpMode ? '1' : '0');
  const order = eco.order;
  if (order) {
    writeJsonStorage('bajajGO_order', {
      restaurant: order.restaurant,
      remainingM: Math.max(0, Math.round(order.remainingM)),
      timeLimit: order.timeLimit,
      timeLeft: Number(order.timeLeft.toFixed(2)),
      baseReward: order.baseReward,
      penaltyApplied: order.penaltyApplied,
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
  stats.brakeDecel *= 1 - 0.35 * padsFrac;
  stats.accel *= 1 - 0.3 * oilFrac;
  stats.maxSpeed = Math.max(45, stats.maxSpeed * (1 - 0.18 * plugsFrac));
  stats.wearBrakePct = Math.round(padsFrac * 35);
  stats.wearAccelPct = Math.round(oilFrac * 30);
  stats.wearSpeedPct = Math.round(plugsFrac * 18);
  return stats;
}

/** Цена замены детали: дороже у дорогих мотоциклов, кратно 50 ₽. */
export function servicePrice(part: WearPart): number {
  const bike = selectedBike();
  const factor = 1 + (bike.price > 0 ? bike.price / 24000 : 0);
  return Math.round((SERVICE_BASE_PRICE[part] * factor) / 50) * 50;
}

export interface ResourceMultipliers {
  fuel?: number;
  pads?: number;
  oil?: number;
  plugs?: number;
  filter?: number;
}

/** Проехали `traveled` метров: тратится топливо, изнашиваются детали (с учётом перекрута). */
export function spendDistance(traveled: number, mult?: ResourceMultipliers): void {
  if (!(traveled > 0)) return;
  const fuelMul = mult?.fuel ?? 1;
  if (G.fuelM > 0) G.fuelM = Math.max(0, G.fuelM - traveled * fuelMul);
  for (const part of WEAR_PARTS) {
    const partMul = mult?.[part] ?? 1;
    eco.wear[part] = Math.min(WEAR_LIMITS[part] * WEAR_CAP, eco.wear[part] + traveled * partMul);
  }
}

/** Мгновенный удар по ресурсу двигателя (перегрев / отсечка). */
export function damageEngineParts(oilM: number, plugsM: number): void {
  if (oilM > 0) eco.wear.oil = Math.min(WEAR_LIMITS.oil * WEAR_CAP, eco.wear.oil + oilM);
  if (plugsM > 0) eco.wear.plugs = Math.min(WEAR_LIMITS.plugs * WEAR_CAP, eco.wear.plugs + plugsM);
}

/** Полный бак и новые детали. */
export function restoreAll(): void {
  G.fuelM = FUEL_RANGE_M;
  for (const part of WEAR_PARTS) eco.wear[part] = 0;
  G.limpMode = false;
  saveEco();
}

/** Общий запас универсальных ремонтных запчастей. */
export function getRepairParts(): number {
  return eco.repairParts;
}

/** Количество конкретного предмета на складе. */
export function getLootCount(itemId: string): number {
  return eco.loot[itemId] ?? 0;
}

/** Общее число предметов (хлама и деталей) на складе гаража. */
export function getLootTotal(): number {
  let total = 0;
  for (const count of Object.values(eco.loot)) total += count;
  return total;
}

/** Добавляет найденный предмет на склад гаража и сохраняет состояние. */
export function addLootItem(itemId: string, count = 1): void {
  if (!(count > 0) || !lootItemById(itemId)) return;
  eco.loot[itemId] = (eco.loot[itemId] ?? 0) + Math.floor(count);
  saveEco();
}

function consumeLootItem(itemId: string, count = 1): boolean {
  const cur = eco.loot[itemId] ?? 0;
  if (cur < count) return false;
  const next = cur - count;
  if (next > 0) eco.loot[itemId] = next;
  else delete eco.loot[itemId];
  return true;
}

/** Разбирает одну деталь/единицу хлама на универсальные ремдетали. Возвращает число полученных запчастей. */
export function dismantleLootItem(itemId: string): number {
  const item = lootItemById(itemId);
  if (!item || !consumeLootItem(itemId, 1)) return 0;
  eco.repairParts += item.repairParts;
  saveEco();
  return item.repairParts;
}

/** Продаёт одну единицу лута за рубли. Возвращает выручку в ₽. */
export function sellLootItem(itemId: string): number {
  const item = lootItemById(itemId);
  if (!item || !consumeLootItem(itemId, 1)) return 0;
  earn(item.sellPrice);
  saveEco();
  return item.sellPrice;
}

/** Списывает весь универсальный хлам (`scrap`) со склада и возвращает суммарные показатели. */
function drainScrap(): { items: number; parts: number; rubles: number } {
  let items = 0;
  let parts = 0;
  let totalRubles = 0;
  for (const def of LOOT_CATALOG) {
    if (def.tier !== 'scrap') continue;
    const count = eco.loot[def.id] ?? 0;
    if (count <= 0) continue;
    items += count;
    parts += count * def.repairParts;
    totalRubles += count * def.sellPrice;
    delete eco.loot[def.id];
  }
  return { items, parts, rubles: totalRubles };
}

/** Разбирает весь универсальный хлам (`scrap`) на ремдетали одним нажатием. */
export function dismantleAllScrap(): { items: number; parts: number } {
  const { items, parts } = drainScrap();
  if (items > 0) {
    eco.repairParts += parts;
    saveEco();
  }
  return { items, parts };
}

/** Продаёт весь универсальный хлам (`scrap`) за рубли одним нажатием. */
export function sellAllScrap(): { items: number; rubles: number } {
  const { items, rubles: totalRubles } = drainScrap();
  if (items > 0) {
    earn(totalRubles);
    saveEco();
  }
  return { items, rubles: totalRubles };
}

/** Подбирает лучшую доступную деталь со склада для указанного мотоцикла и улучшения. */
export function getBestStashLootForUpgrade(bikeId: string, upgradeId: string): LootItemDef | null {
  return bestStashLootForUpgrade(eco.loot, bikeId, upgradeId);
}

/** Вкладывает деталь со склада в прогресс улучшения мотоцикла. Возвращает прибавку шагов (0 — отказ). */
export function applyLootToUpgrade(bike: BikeStats, upg: TuningUpgrade, itemId: string): number {
  const item = lootItemById(itemId);
  if (!item || !lootMatchesUpgrade(item, bike.id, upg.id)) return 0;
  if ((eco.loot[itemId] ?? 0) <= 0) return 0;
  if (!addUpgradeProgress(bike, upg, item.tuningProgress)) return 0;
  consumeLootItem(itemId, 1);
  saveEco();
  return item.tuningProgress;
}

/** Техническое состояние мотоцикла, 0–100%: средняя «свежесть» четырёх деталей. */
export function technicalConditionPct(wear: Readonly<Record<WearPart, number>> = eco.wear): number {
  const used = WEAR_PARTS.reduce((sum, part) => sum + clamp(wear[part] / WEAR_LIMITS[part], 0, 1), 0);
  return Math.round((1 - used / WEAR_PARTS.length) * 100);
}

/** Сколько запчастей стоит операция самостоятельного ремонта. */
export function repairOperationParts(part: WearPart): number {
  return REPAIR_PART_COST[part];
}

/** Можно ли выполнить операцию: хватает запчастей, деталь изношена и общее состояние ниже 70%. */
export function canSelfRepair(part: WearPart): boolean {
  return (
    eco.repairParts >= REPAIR_PART_COST[part] && eco.wear[part] > 0 && technicalConditionPct() < SELF_REPAIR_LIMIT_PCT
  );
}

/** Самостоятельный ремонт: расходует запчасти и чинит деталь в пределах потолка 70% общего состояния. */
export function selfRepair(part: WearPart): boolean {
  if (!canSelfRepair(part)) return false;
  eco.repairParts -= REPAIR_PART_COST[part];
  const minUsedSum = WEAR_PARTS.length * (1 - SELF_REPAIR_LIMIT_PCT / 100);
  const curUsedSum = WEAR_PARTS.reduce((sum, p) => sum + clamp(eco.wear[p] / WEAR_LIMITS[p], 0, 1), 0);
  const maxReduce = Math.max(0, curUsedSum - minUsedSum);
  const curFrac = clamp(eco.wear[part] / WEAR_LIMITS[part], 0, 1);
  const nextFrac = Math.max(0, curFrac - maxReduce);
  eco.wear[part] = Math.round(nextFrac * WEAR_LIMITS[part]);
  saveEco();
  reportDailyQuestAction('selfRepair');
  return true;
}

/** Ремонт у дилера / СТО: дороже самостоятельного, без запчастей, до 100%. */
export function stoRepairPrice(): number {
  const sum = WEAR_PARTS.reduce((total, part) => total + servicePrice(part), 0);
  return Math.round((sum * 1.5) / 50) * 50;
}

export function canStoRepair(): boolean {
  return technicalConditionPct() < 100 && G.bankPoints >= stoRepairPrice();
}

export function stoRepair(): boolean {
  if (!canStoRepair()) return false;
  if (!pay(stoRepairPrice())) return false;
  for (const part of WEAR_PARTS) eco.wear[part] = 0;
  saveEco();
  reportDailyQuestAction('repair');
  // СТО обнуляет износ всех деталей: состояние ровно 100% (квест clean_bike).
  reportDailyQuestAction('cleanBike');
  return true;
}

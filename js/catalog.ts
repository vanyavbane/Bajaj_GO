import { bikeCatalog, tuningCatalog } from './catalogData.js';
import { tireOption } from './customization/catalog.js';
import { customization } from './customization/state.js';
import { shortfall } from './engine/economy/money.js';
import { resolveVehicleProfile } from './engine/ride/chassis.js';
import { isQuteBody, isYuraType } from './engine/ride/vehicle.js';
import { isWalkerBike, WALKER_MAX_SPEED_KMH } from './engine/ride/walker.js';
import { SAVE_KEYS } from './engine/save/keys.js';
import { BikeTuning, OwnedBikes } from './engine/save/schemas.js';
import type { BikeStats, EffectiveStats, TuningRecord, TuningUpgrade } from './game-state.d.ts';
import { G } from './state.js';
import { readSave, readStorage, writeJsonStorage, writeStorage } from './storage.js';
import { loadWallet, pay } from './wallet.js';

export let ownedBikes: string[];

export function initCatalog(): void {
  // Деньги, гараж и выбранный байк. Старые сохранения со списком ns125 работают как есть.
  loadWallet();
  // Чистим id, которых больше нет в каталоге, и гарантируем хотя бы один доступный байк.
  ownedBikes = readSave(SAVE_KEYS.owned, OwnedBikes, []).filter((id) => bikeCatalog.some((b) => b.id === id));
  if (!ownedBikes.length) ownedBikes = [STARTER_BIKE_ID];
  G.selectedBikeId = readStorage(SAVE_KEYS.selected) || STARTER_BIKE_ID;
  if (!ownedBikes.includes(G.selectedBikeId)) G.selectedBikeId = ownedBikes[0];

  Object.assign(bikeTuningData, readSave(SAVE_KEYS.tuning, BikeTuning, {}));
  const savedCamera = readStorage(SAVE_KEYS.camera);
  G.cameraMode = savedCamera === 'third' ? 'third' : 'cockpit';
}

// Стартовый мотоцикл для новых игроков — бесплатный Boxer 100 ES.
const STARTER_BIKE_ID = 'boxer100es';

export function getUpgradePrice(_bike: BikeStats | null | undefined, upgrade: TuningUpgrade): number {
  return upgrade.purchasePrice;
}

// Хранилище тюнинга по каждому мотоциклу отдельно:
// purchased[id] — накопленные покупки, installed[id] — число установок.
const bikeTuningData: Record<string, TuningRecord> = {};

export function getBikeTuningRecord(bikeId: string): TuningRecord {
  // Записи из сохранения уже проверены схемой BikeTuning; новой ещё нет.
  bikeTuningData[bikeId] ??= { purchased: {}, installed: {} };
  return bikeTuningData[bikeId];
}

export function getUpgradePurchased(bikeId: string, upgId: string): number {
  return getBikeTuningRecord(bikeId).purchased[upgId] ?? 0;
}

export function hasUpgradeInstalled(bikeId: string, upgId: string): boolean {
  return (getBikeTuningRecord(bikeId).installed[upgId] ?? 0) > 0;
}

export function canInstallUpgrade(bikeId: string, upg: TuningUpgrade): boolean {
  return !hasUpgradeInstalled(bikeId, upg.id) && getUpgradePurchased(bikeId, upg.id) >= upg.neededCount;
}

/** Покупка одной единицы улучшения в магазине: списывает цену за 1 покупку и двигает счётчик. */
export function purchaseUpgrade(
  bike: BikeStats,
  upg: TuningUpgrade,
  consumeFreeToken?: () => boolean
): { ok: true; free?: boolean } | { ok: false; missing: number } {
  if (hasUpgradeInstalled(bike.id, upg.id)) return { ok: false, missing: 0 };
  const rec = getBikeTuningRecord(bike.id);
  if ((rec.purchased[upg.id] ?? 0) >= upg.neededCount) return { ok: false, missing: 0 };
  const free = consumeFreeToken?.() ?? false;
  if (!free && !pay(getUpgradePrice(bike, upg))) {
    const price = getUpgradePrice(bike, upg);
    return { ok: false, missing: shortfall(price, G.bankPoints) };
  }
  const step = free ? upg.neededCount : 1;
  rec.purchased[upg.id] = Math.min(upg.neededCount, (rec.purchased[upg.id] ?? 0) + step);
  saveGarage();
  return { ok: true, free };
}

/** Добавляет прогресс к счётчику покупок улучшения (например, из найденных на трассе запчастей). */
export function addUpgradeProgress(bike: BikeStats, upg: TuningUpgrade, amount: number): boolean {
  if (!(amount > 0) || hasUpgradeInstalled(bike.id, upg.id)) return false;
  const rec = getBikeTuningRecord(bike.id);
  const cur = rec.purchased[upg.id] ?? 0;
  if (cur >= upg.neededCount) return false;
  rec.purchased[upg.id] = Math.min(upg.neededCount, cur + amount);
  saveGarage();
  return true;
}

/** Установка улучшения в гараже: расходует накопленные покупки и ставит деталь один раз на мотоцикл. */
export function installUpgrade(bike: BikeStats, upg: TuningUpgrade): { ok: boolean } {
  if (hasUpgradeInstalled(bike.id, upg.id)) return { ok: false };
  const rec = getBikeTuningRecord(bike.id);
  if ((rec.purchased[upg.id] ?? 0) < upg.neededCount) return { ok: false };
  delete rec.purchased[upg.id];
  rec.installed[upg.id] = 1;
  saveGarage();
  return { ok: true };
}

// Итоговые характеристики мотоцикла с учётом установленного тюнинга
export function getBikeEffectiveStats(bikeId: string = G.selectedBikeId): EffectiveStats {
  const base = bikeCatalog.find((x) => x.id === bikeId) || bikeCatalog[0];
  const profile = resolveVehicleProfile(base);
  // Шины кастомизации влияют только множителем сцепления/отклика.
  const tire = tireOption(customization.bikes[base.id]?.tires);
  const tireGripMult = tire.gripMult || 1;
  const tireType = tire.id;

  // Пеший вариант не тюнингуют: ни двигателя, ни коробки, ни колёс.
  // Обычный потолок 60 км/ч и износ тоже к нему не применяются.
  if (isWalkerBike(base)) {
    return {
      baseMaxSpeed: base.maxSpeed,
      speedDelta: 0,
      maxSpeed: WALKER_MAX_SPEED_KMH,
      baseAccel: base.accel,
      accelBonusPct: 0,
      accel: base.accel,
      baseBrake: profile.baseBrakeDecel,
      brakeBonusPct: 0,
      brakeDecel: profile.baseBrakeDecel,
      vType: base.vType,
      isQute: false,
      isYura: false,
      isWalker: true,
      noGearbox: true,
      wideTires: false,
      upgradedBrakes: false,
      tireGripMult: 1,
      tireType: 'road',
      installedCount: 0,
      ownedCount: 0,
      profile,
    };
  }

  const rec = getBikeTuningRecord(base.id);
  let speedDelta = 0;
  let accelBonusMult = 0;
  let brakeBonusMult = 0;
  let wideTires = false;
  let upgradedBrakes = false;

  for (const upg of tuningCatalog) {
    if (!hasUpgradeInstalled(base.id, upg.id)) continue;
    speedDelta += upg.speedBonus;
    accelBonusMult += upg.accelMult;
    brakeBonusMult += upg.brakeMult;
    if (upg.id === 'wide_tires') wideTires = true;
    if (upg.id === 'new_brakes') upgradedBrakes = true;
  }

  const isYura = isYuraType(base.vType);
  const isQute = isQuteBody(base.vType);
  const baseBrakeDecel = profile.baseBrakeDecel;

  return {
    baseMaxSpeed: base.maxSpeed,
    speedDelta,
    maxSpeed: Math.max(60, base.maxSpeed + speedDelta),
    baseAccel: base.accel,
    accelBonusPct: Math.round(accelBonusMult * 100),
    accel: base.accel * (1 + accelBonusMult),
    baseBrake: baseBrakeDecel,
    brakeBonusPct: Math.round(brakeBonusMult * 100),
    brakeDecel: baseBrakeDecel * (1 + brakeBonusMult),
    vType: base.vType,
    isQute,
    isYura,
    isWalker: false,
    noGearbox: false,
    wideTires,
    upgradedBrakes,
    tireGripMult,
    tireType,
    installedCount: Object.keys(rec.installed).length,
    ownedCount: Object.keys(rec.purchased).length,
    profile,
  };
}

export function selectedBike(): BikeStats {
  return bikeCatalog.find((x) => x.id === G.selectedBikeId) || bikeCatalog[0];
}

export function saveCameraMode(): void {
  writeStorage(SAVE_KEYS.camera, G.cameraMode);
}

export function saveGarage(): void {
  writeJsonStorage(SAVE_KEYS.owned, ownedBikes);
  writeStorage(SAVE_KEYS.selected, G.selectedBikeId);
  writeJsonStorage(SAVE_KEYS.tuning, bikeTuningData);
}

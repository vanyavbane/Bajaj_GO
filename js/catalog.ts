import { shortfall } from './engine/economy/money.js';
import { resolveVehicleProfile } from './engine/ride/chassis.js';
import { isQuteBody, isYuraType } from './engine/ride/vehicle.js';
import { WALKER_MAX_SPEED_KMH, isWalkerBike } from './engine/ride/walker.js';
import { BikeColors, BikeTuning, OwnedBikes } from './engine/save/schemas.js';
import type { BikeStats, EffectiveStats, TuningRecord, TuningUpgrade } from './game-state.d.ts';
import { G } from './state.js';
import { readSave, readStorage, writeJsonStorage, writeStorage } from './storage.js';
import { loadWallet, pay } from './wallet.js';
import { tireOption } from './customization/catalog.js';
import { customization } from './customization/state.js';
import { bikeCatalog, tuningCatalog } from './catalogData.js';

export let ownedBikes: string[];

export let customColors: Record<string, number>;

export function initCatalog(): void {
  // Деньги, гараж и выбранный байк. Старые сохранения со списком ns125 работают как есть.
  loadWallet();
  const rawOwned = readSave('bajajGO_owned', OwnedBikes, [STARTER_BIKE_ID]);
  ownedBikes = rawOwned.length ? rawOwned : [STARTER_BIKE_ID];
  // Чистим id, которых больше нет в каталоге, и гарантируем хотя бы один доступный байк.
  ownedBikes = ownedBikes.filter((id) => bikeCatalog.some((b) => b.id === id));
  if (!ownedBikes.length) ownedBikes = [STARTER_BIKE_ID];
  G.selectedBikeId = readStorage('bajajGO_selected') || STARTER_BIKE_ID;
  if (!bikeCatalog.some((b) => b.id === G.selectedBikeId) || !ownedBikes.includes(G.selectedBikeId)) {
    G.selectedBikeId = ownedBikes[0];
  }

  customColors = readSave('bajajGO_colors', BikeColors, {});

  Object.assign(bikeTuningData, readSave('bajajGO_tuning', BikeTuning, {}));
  const savedCamera = readStorage('bajajGO_camera');
  G.cameraMode = savedCamera === 'third' ? 'third' : 'cockpit';
}

// Стартовый мотоцикл для новых игроков — бесплатный Boxer 100 ES.
const STARTER_BIKE_ID = 'boxer100es';

// Эталон цены для пропорции тюнинга: base * (bike.price / 1500), округление как раньше.
// Для бесплатных байков действуют базовые цены.
const NS125_REF_PRICE = 1500;

export function getUpgradePrice(bike: BikeStats | null | undefined, upgrade: TuningUpgrade): number {
  if (!bike || bike.price <= 0) {
    return upgrade.basePrice;
  }
  const ratio = bike.price / NS125_REF_PRICE;
  const raw = upgrade.basePrice * ratio;
  // Округление до 50 рублей (или до 10 при малых суммах)
  return raw >= 200 ? Math.round(raw / 50) * 50 : Math.round(raw / 10) * 10;
}

// Хранилище тюнинга по каждому мотоциклу отдельно: { ns125: { owned: [...], installed: [...] }, ... }
const bikeTuningData: Record<string, TuningRecord> = {};

export function getBikeTuningRecord(bikeId: string): TuningRecord {
  // Записи из сохранения уже проверены схемой BikeTuning; новой ещё нет.
  bikeTuningData[bikeId] ??= { owned: [], installed: [] };
  return bikeTuningData[bikeId];
}

export function hasUpgradeInstalled(bikeId: string, upgId: string): boolean {
  return getBikeTuningRecord(bikeId).installed.includes(upgId);
}

export function hasUpgradeOwned(bikeId: string, upgId: string): boolean {
  return getBikeTuningRecord(bikeId).owned.includes(upgId);
}

export function purchaseUpgrade(
  bike: BikeStats,
  upg: TuningUpgrade,
  consumeFreeToken?: () => boolean
): { ok: true; owned?: boolean; free?: boolean } | { ok: false; missing: number } {
  const rec = getBikeTuningRecord(bike.id);
  // Уже куплено: не списываем ни деньги, ни токен — просто ставим деталь.
  if (rec.owned.includes(upg.id)) {
    if (!rec.installed.includes(upg.id)) rec.installed.push(upg.id);
    saveGarage();
    return { ok: true, owned: true };
  }
  // Бесплатный тюнинг из сезонного пропуска: одноразовый токен важнее денег.
  if (consumeFreeToken?.()) {
    rec.owned.push(upg.id);
    rec.installed.push(upg.id);
    saveGarage();
    return { ok: true, free: true };
  }
  const price = getUpgradePrice(bike, upg);
  if (!pay(price)) return { ok: false, missing: shortfall(price, G.bankPoints) };
  rec.owned.push(upg.id);
  rec.installed.push(upg.id);
  saveGarage();
  return { ok: true };
}

export function toggleUpgrade(bike: BikeStats, upg: TuningUpgrade): { ok: boolean; installed: boolean } {
  const rec = getBikeTuningRecord(bike.id);
  if (!rec.owned.includes(upg.id)) return { ok: false, installed: false };
  const idx = rec.installed.indexOf(upg.id);
  if (idx >= 0) rec.installed.splice(idx, 1);
  else rec.installed.push(upg.id);
  saveGarage();
  return { ok: true, installed: idx < 0 };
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
    if (!rec.installed.includes(upg.id)) continue;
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
    installedCount: rec.installed.length,
    ownedCount: rec.owned.length,
    profile,
  };
}

export function selectedBike(): BikeStats {
  return bikeCatalog.find((x) => x.id === G.selectedBikeId) || bikeCatalog[0];
}

export function saveGarage(): void {
  writeJsonStorage('bajajGO_owned', ownedBikes);
  writeStorage('bajajGO_selected', G.selectedBikeId);
  writeJsonStorage('bajajGO_lighting', G.graphics);
  writeStorage('bajajGO_camera', G.cameraMode);
  writeJsonStorage('bajajGO_colors', customColors);
  writeJsonStorage('bajajGO_tuning', bikeTuningData);
}

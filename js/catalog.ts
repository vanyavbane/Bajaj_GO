import { shortfall } from './engine/economy/money.js';
import {
  FOUR_WHEEL_PROFILE,
  FOUR_WHEEL_SPORT_PROFILE,
  TWO_WHEEL_COMMUTER_PROFILE,
  TWO_WHEEL_CRUISER_PROFILE,
  TWO_WHEEL_PROFILE,
  WALKER_PROFILE,
  resolveVehicleProfile,
} from './engine/ride/chassis.js';
import { isQuteBody, isYuraType } from './engine/ride/vehicle.js';
import { WALKER_ID, WALKER_MAX_SPEED_KMH, isWalkerBike } from './engine/ride/walker.js';
import { BikeColors, BikeTuning, OwnedBikes } from './engine/save/schemas.js';
import type { BikeStats, ColorSwatch, EffectiveStats, TuningRecord, TuningUpgrade } from './game-state.d.ts';
import { G } from './state.js';
import { readSave, readStorage, writeJsonStorage, writeStorage } from './storage.js';
import { consumeFreeTuningToken, getFreeTuningTokens } from './seasonPass.js';
import { getTireGripMult, getTireType } from './customization/store.js';

export let ownedBikes: string[];

export let customColors: Record<string, number>;

export let tuningCatalog: TuningUpgrade[];

export let bikeCatalog: BikeStats[];

export function initCatalog(): void {
  /* =========================================================================
   * 1. КАТАЛОГ ТЕХНИКИ (ФИКСИРОВАННЫЕ ЦЕНЫ) И СИСТЕМА ТЮНИНГА
   * ========================================================================= */
  const quteColorSwatches: ColorSwatch[] = [
    { name: 'Жёлтый', hex: 0xffca28 },
    { name: 'Белый', hex: 0xf5f7fa },
    { name: 'Красный', hex: 0xe53935 },
    { name: 'Синий', hex: 0x1e88e5 },
  ];

  const yuraColorSwatches: ColorSwatch[] = [
    { name: 'Фиолетовый неон', hex: 0x161224 },
    { name: 'Кибер-золото', hex: 0x1b1f14 },
    { name: 'Кровавый хром', hex: 0x260c12 },
  ];

  // Фиксированные цены и характеристики.
  // Каждая модель явно привязана к физическому профилю шасси (handlingProfile):
  //   - TWO_WHEEL_COMMUTER_PROFILE (Boxer),
  //   - TWO_WHEEL_PROFILE (Pulsar / Dominar),
  //   - TWO_WHEEL_CRUISER_PROFILE (Avenger 220),
  //   - FOUR_WHEEL_PROFILE (Qute),
  //   - FOUR_WHEEL_SPORT_PROFILE (Qute Юры Волкова),
  //   - WALKER_PROFILE (пеший режим).
  bikeCatalog = [
    {
      id: 'ns125',
      name: 'Bajaj Pulsar NS125',
      vType: 'bike',
      typeLabel: 'Мотоцикл',
      maxSpeed: 127,
      price: 4500,
      color: 0xcbd0d6,
      accent: 0xd9363e,
      accel: 26,
      massFactor: 1.0,
      variant: 'pulsar',
      hudStyle: 'digital',
      handlingProfile: TWO_WHEEL_PROFILE,
    },
    {
      id: 'ns200',
      name: 'Bajaj Pulsar NS200',
      vType: 'bike',
      typeLabel: 'Мотоцикл',
      maxSpeed: 140,
      price: 8000,
      color: 0xc62832,
      accent: 0xff5252,
      accel: 31,
      massFactor: 1.0,
      variant: 'pulsar',
      hudStyle: 'digital',
      handlingProfile: TWO_WHEEL_PROFILE,
    },
    {
      id: 'n250',
      name: 'Bajaj Pulsar N250',
      vType: 'bike',
      typeLabel: 'Мотоцикл',
      maxSpeed: 155,
      price: 11000,
      color: 0x17191d,
      accent: 0xe53935,
      accel: 36,
      massFactor: 1.0,
      variant: 'pulsar',
      hudStyle: 'digital',
      handlingProfile: TWO_WHEEL_PROFILE,
    },
    {
      id: 'dominar400',
      name: 'Bajaj Dominar 400',
      vType: 'bike',
      typeLabel: 'Мотоцикл',
      maxSpeed: 180,
      price: 25000,
      color: 0x1b5e3a,
      accent: 0x69f0ae,
      accel: 44,
      massFactor: 1.0,
      variant: 'pulsar',
      hudStyle: 'digital',
      handlingProfile: TWO_WHEEL_PROFILE,
    },
    {
      id: 'dominar1000',
      name: 'Bajaj Dominar 1000RR',
      vType: 'bike',
      typeLabel: 'Мотоцикл',
      maxSpeed: 380,
      price: 80000,
      color: 0x10141d,
      accent: 0xffab00,
      accel: 82,
      massFactor: 1.0,
      variant: 'pulsar',
      hudStyle: 'digital',
      handlingProfile: TWO_WHEEL_PROFILE,
    },
    {
      id: 'qute',
      name: 'Bajaj Qute',
      vType: 'qute',
      typeLabel: 'Квадрицикл',
      maxSpeed: 120,
      price: 15000,
      color: 0xffca28,
      accent: 0x263238,
      accel: 22,
      massFactor: 0.84,
      variant: 'pulsar',
      hudStyle: 'digital',
      swatches: quteColorSwatches,
      handlingProfile: FOUR_WHEEL_PROFILE,
    },
    {
      id: 'qute_yura',
      name: 'Bajaj Qute ЮРЫ ВОЛКОВА',
      vType: 'yura',
      typeLabel: 'Квадрицикл (заряженный)',
      maxSpeed: 350,
      price: 120000,
      color: 0x161224,
      accent: 0x00e5ff,
      accel: 78,
      massFactor: 1.08,
      variant: 'pulsar',
      hudStyle: 'digital',
      swatches: yuraColorSwatches,
      handlingProfile: FOUR_WHEEL_SPORT_PROFILE,
    },
    // Бесплатный пеший вариант: открывается после первого отказа от эвакуатора.
    // В магазине принудительно ставится сразу под Qute Юры Волкова.
    {
      id: WALKER_ID,
      name: 'Мотоциклист без мотоцикла',
      vType: 'bike',
      typeLabel: 'Бег',
      maxSpeed: WALKER_MAX_SPEED_KMH,
      price: 0,
      color: 0x263238,
      accent: 0xffca28,
      accel: 6,
      massFactor: 0.8,
      variant: 'pulsar',
      hudStyle: 'digital',
      isWalker: true,
      noGearbox: true,
      shopAfter: 'qute_yura',
      handlingProfile: WALKER_PROFILE,
    },

    // --- 7 новых мотоциклов (ТЗ v19) ---
    {
      id: 'boxer100es',
      name: 'Bajaj Boxer 100 ES',
      vType: 'bike',
      typeLabel: 'Мотоцикл',
      maxSpeed: 90,
      price: 0,
      color: 0x1a1a1a,
      accent: 0xd4a017,
      accel: 18,
      massFactor: 1.0,
      variant: 'boxer',
      hudStyle: 'round',
      handlingProfile: TWO_WHEEL_COMMUTER_PROFILE,
    },
    {
      id: 'boxer125',
      name: 'Bajaj Boxer 125',
      vType: 'bike',
      typeLabel: 'Мотоцикл',
      maxSpeed: 110,
      price: 3000,
      color: 0x1c2b3a,
      accent: 0xd4a017,
      accel: 22,
      massFactor: 1.0,
      variant: 'boxer',
      hudStyle: 'round',
      handlingProfile: TWO_WHEEL_COMMUTER_PROFILE,
    },
    {
      id: 'boxer150',
      name: 'Bajaj Boxer 150',
      vType: 'bike',
      typeLabel: 'Мотоцикл',
      maxSpeed: 127,
      price: 4000,
      color: 0x5a1b1b,
      accent: 0xc9a227,
      accel: 26,
      massFactor: 1.0,
      variant: 'boxer',
      hudStyle: 'round',
      handlingProfile: TWO_WHEEL_COMMUTER_PROFILE,
    },
    {
      id: 'pulsar150ns',
      name: 'Bajaj Pulsar 150 NS',
      vType: 'bike',
      typeLabel: 'Мотоцикл',
      maxSpeed: 130,
      price: 5000,
      color: 0x1f2f4a,
      accent: 0xff5252,
      accel: 27,
      massFactor: 1.0,
      variant: 'pulsar',
      hudStyle: 'digital',
      handlingProfile: TWO_WHEEL_PROFILE,
    },
    {
      id: 'pulsar180',
      name: 'Bajaj Pulsar 180 NS',
      vType: 'bike',
      typeLabel: 'Мотоцикл',
      maxSpeed: 132,
      price: 5500,
      color: 0x2a1a2e,
      accent: 0xffb300,
      accel: 28,
      massFactor: 1.0,
      variant: 'pulsar',
      hudStyle: 'digital',
      handlingProfile: TWO_WHEEL_PROFILE,
    },
    {
      id: 'avenger220',
      name: 'Bajaj Avenger 220',
      vType: 'bike',
      typeLabel: 'Мотоцикл',
      maxSpeed: 135,
      price: 6500,
      color: 0x0a0a0a,
      accent: 0x8b0000,
      accel: 30,
      massFactor: 1.0,
      variant: 'avenger',
      hudStyle: 'round',
      handlingProfile: TWO_WHEEL_CRUISER_PROFILE,
    },
    {
      id: 'dominar250',
      name: 'Bajaj Dominar 250',
      vType: 'bike',
      typeLabel: 'Мотоцикл',
      maxSpeed: 155,
      price: 13000,
      color: 0xa5d6a7,
      accent: 0x66bb6a,
      accel: 36,
      massFactor: 1.0,
      variant: 'pulsar',
      hudStyle: 'digital',
      handlingProfile: TWO_WHEEL_PROFILE,
    },
  ];

  // Каталог из 8 улучшений тюнинга (базовые эталонные цены указаны для Bajaj Pulsar NS125)
  tuningCatalog = [
    {
      id: 'zero_filter',
      name: 'Установить нулевик (фильтр нулевого сопротивления)',
      shortName: 'Фильтр-нулевик',
      icon: 'funnel',
      basePrice: 250,
      speedBonus: 5,
      accelMult: 0,
      brakeMult: 0,
      effectLabel: '+5 км/ч к макс. скорости',
      effectShort: '+5 км/ч',
      desc: 'Спортивный конусный фильтр снижает сопротивление на впуске и добавляет визуальный фильтр сбоку двигателя.',
    },
    {
      id: 'carb_replace',
      name: 'Заменить карбюратор',
      shortName: 'Спортивный карбюратор',
      icon: 'gear',
      basePrice: 1500,
      speedBonus: 10,
      accelMult: 0,
      brakeMult: 0,
      effectLabel: '+10 км/ч к макс. скорости',
      effectShort: '+10 км/ч',
      desc: 'Производительный плоскодроссельный карбюратор увеличенного диффузора. Отображается на блоке двигателя.',
    },
    {
      id: 'carb_tune',
      name: 'Подкрутить карбюратор',
      shortName: 'Настройка карбюратора',
      icon: 'screwdriver',
      basePrice: 150,
      speedBonus: 5,
      accelMult: 0,
      brakeMult: 0,
      effectLabel: '+5 км/ч к макс. скорости',
      effectShort: '+5 км/ч',
      desc: 'Точная настройка качества топливно-воздушной смеси и жиклёров под максимальную отдачу.',
    },
    {
      id: 'iridium_plugs',
      name: 'Поставить иридиевые свечи',
      shortName: 'Иридиевые свечи',
      icon: 'lightning-charge',
      basePrice: 400,
      speedBonus: 2,
      accelMult: 0,
      brakeMult: 0,
      effectLabel: '+2 км/ч к макс. скорости',
      effectShort: '+2 км/ч',
      desc: 'Стабильное искрообразование на высоких оборотах и высоковольтный колпачок свечи.',
    },
    {
      id: 'speed_sprocket',
      name: 'Поставить скоростную звезду',
      shortName: 'Скоростная звезда',
      icon: 'link-45deg',
      basePrice: 750,
      speedBonus: 15,
      accelMult: 0,
      brakeMult: 0,
      effectLabel: '+15 км/ч к макс. скорости',
      effectShort: '+15 км/ч',
      desc: 'Изменённое передаточное число главной передачи для максимальной скорости на прямых. Видна на заднем колесе.',
    },
    {
      id: 'wide_tires',
      name: 'Поставить более широкую резину',
      shortName: 'Широкая резина',
      icon: 'vinyl',
      basePrice: 1250,
      speedBonus: 0,
      accelMult: 0.24,
      brakeMult: 0,
      effectLabel: '+24% к динамике разгона',
      effectShort: '+24% разгон',
      desc: 'Увеличенное пятно контакта улучшает старт и динамику набора скорости. Колёса визуально становятся шире.',
    },
    {
      id: 'windshield',
      name: 'Поставить ветровое стекло',
      shortName: 'Дымчатое ветровое стекло',
      icon: 'moisture',
      basePrice: 600,
      speedBonus: -2,
      accelMult: 0,
      brakeMult: 0,
      effectLabel: '-2 км/ч · Дымчатое стекло',
      effectShort: '−2 км/ч · вид',
      isWarn: true,
      desc: 'Добавляет на выбранную модель прозрачное дымчатое ветровое стекло (видно снаружи и из кокпита), снижая максималку на 2 км/ч.',
    },
    {
      id: 'new_brakes',
      name: 'Поставить новые тормоза',
      shortName: 'Усиленные тормоза',
      icon: 'stop-circle',
      basePrice: 450,
      speedBonus: 0,
      accelMult: 0,
      brakeMult: 0.42,
      effectLabel: '+42% к мощности торможения',
      effectShort: '+42% тормоза',
      desc: 'Увеличенные перфорированные тормозные диски и усиленные суппорты: значительно короче тормозной путь и увереннее замедление.',
    },
  ];

  // Деньги, гараж и выбранный байк. Старые сохранения со списком ns125 работают как есть.
  const storedBank = Number(readStorage('bajajGO_bank'));
  G.bankPoints = Number.isFinite(storedBank) && storedBank > 0 ? Math.floor(storedBank) : 0;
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
  upg: TuningUpgrade
): { ok: true; owned?: boolean; free?: boolean } | { ok: false; missing: number } {
  const rec = getBikeTuningRecord(bike.id);
  // Уже куплено: не списываем ни деньги, ни токен — просто ставим деталь.
  if (rec.owned.includes(upg.id)) {
    if (!rec.installed.includes(upg.id)) rec.installed.push(upg.id);
    saveGarage();
    return { ok: true, owned: true };
  }
  // Бесплатный тюнинг из сезонного пропуска: одноразовый токен важнее денег.
  const freeTokens = getFreeTuningTokens();
  if (freeTokens > 0 && consumeFreeTuningToken()) {
    rec.owned.push(upg.id);
    rec.installed.push(upg.id);
    saveGarage();
    return { ok: true, free: true };
  }
  const price = getUpgradePrice(bike, upg);
  if (G.bankPoints < price) return { ok: false, missing: shortfall(price, G.bankPoints) };
  G.bankPoints -= price;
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
  const tireGripMult = getTireGripMult(base.id);
  const tireType = getTireType(base.id);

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
  if (!Number.isFinite(G.bankPoints) || G.bankPoints < 0) G.bankPoints = 0;
  writeStorage('bajajGO_bank', String(Math.floor(G.bankPoints)));
  writeJsonStorage('bajajGO_owned', ownedBikes);
  writeStorage('bajajGO_selected', G.selectedBikeId);
  writeJsonStorage('bajajGO_lighting', G.graphics);
  writeStorage('bajajGO_camera', G.cameraMode);
  writeJsonStorage('bajajGO_colors', customColors);
  writeJsonStorage('bajajGO_tuning', bikeTuningData);
}

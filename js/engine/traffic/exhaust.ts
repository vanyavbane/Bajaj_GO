/**
 * Выхлоп трафика: кто дымит и насколько лёгкий у дыма пул.
 * Чистый модуль без Three.js и DOM: правила проверяются Node,
 * а рендер и частицы живут в `js/traffic/exhaust.ts`.
 */

/** Параметры эффекта: сюда крутить частоту, жизнь и размер дыма. */
export const EXHAUST_PARAMS = {
  /** Доля дымящих грузовиков при каждом рождении из пула. */
  truckSmokeChance: 0.3,
  /** Доля дымящих легковых при каждом рождении из пула. */
  carSmokeChance: 0.1,
  /** Общий пул частиц на всю сцену. */
  maxParticles: 220,
  /** Интервал между частицами одной машины, секунды. */
  spawnMinS: 0.11,
  spawnMaxS: 0.2,
  /** Сколько живёт одна частица, секунды. */
  lifeMinS: 0.85,
  lifeMaxS: 1.55,
  /** Начальный диаметр частицы, метры. */
  startSizeMinM: 0.16,
  startSizeMaxM: 0.3,
  /** Во сколько раз частица вырастает к концу жизни. */
  growthPerLife: 1.7,
  /** Начальная непрозрачность. */
  startOpacityMin: 0.42,
  startOpacityMax: 0.68,
  /** Скорость отрыва назад и вверх, м/с. */
  backSpeedMinMps: 1.1,
  backSpeedMaxMps: 2.2,
  upSpeedMinMps: 0.45,
  upSpeedMaxMps: 1.05,
  /** Случайный разброс вбок, м/с. */
  sideSpeedMps: 0.6,
  /** Новые частицы рождаются только у машин ближе этого, метры. */
  nearPlayerM: 160,
  /** Стоящая машина не дымит, км/ч. */
  minSpeedKmh: 4,
  /** Кривая затухания: 1 — линейно, больше — дольше видно. */
  fadePower: 1.25,
} as const;

/** Тяжёлые машины: у них доля дыма 30 %, у остальных — 10 %. */
const TRUCK_TYPES = new Set(['kamaz', 'truck', 'bus', 'gazelle_flatbed', 'gazelle_van']);

export function isTruckTraffic(type: string): boolean {
  return TRUCK_TYPES.has(type);
}

/** Электросамокат не имеет выхлопа: дым не нужен. */
function isElectricTraffic(type: string): boolean {
  return type === 'scooter';
}

export function smokeChanceFor(type: string): number {
  if (isElectricTraffic(type)) return 0;
  return isTruckTraffic(type) ? EXHAUST_PARAMS.truckSmokeChance : EXHAUST_PARAMS.carSmokeChance;
}

/**
 * Бросок при рождении машины. `random` — число [0, 1): так проверка
 * подставляет детерминированную последовательность.
 */
export function rollTrafficSmoke(type: string, random: number): boolean {
  return random < smokeChanceFor(type);
}

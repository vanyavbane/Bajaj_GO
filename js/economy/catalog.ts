/* =========================================================================
 * ЭКОНОМИКА: ДАННЫЕ
 * -------------------------------------------------------------------------
 * Цены, запас топлива, ресурс деталей, рестораны и типы остановок.
 * Только данные и чистые функции: ни сцены, ни DOM, ни состояния.
 * ========================================================================= */

export type WearPart = 'pads' | 'oil' | 'plugs';
export type ServiceExitType = 'fuel' | 'sto' | 'tuning';
export type HospitalExitType = 'hospital';
export type RestaurantExitType = `rest_${number}`;
export type ExitType = ServiceExitType | HospitalExitType | RestaurantExitType;

export interface RestaurantInfo {
  name: string;
  badge: string;
  icon: string;
  color: string;
}

export interface ExitMetaInfo {
  title: string;
  sub: string;
  badge: string;
  color?: string;
}

export interface DeliveryOrder {
  restaurant: string;
  targetS: number | null;
  remainingM: number;
  timeLimit: number;
  timeLeft: number;
  baseReward: number;
  penaltyApplied: boolean;
}

/** Полного бака хватает на столько метров. */
export const FUEL_RANGE_M = 25000;
export const REFUEL_PRICE = 250;
export const TOW_PRICE = 400;
export const MEDKIT_PRICE = 120;
/** Скорость «своим ходом» с пустым баком, км/ч. */
export const LIMP_MAX_SPEED = 5;

export const ORDER_MIN_M = 150;
export const ORDER_MAX_M = 760;
export const ORDER_MIN_TIME = 30;
export const ORDER_MAX_TIME = 120;

/** Расстояние между остановками на трассе, метры. */
export const EXIT_MIN_GAP = 300;
export const EXIT_MAX_GAP = 800;
export const EXIT_COUNT = 5;

/** Ресурс деталей, метры. Износ копится до трёх ресурсов. */
export const WEAR_PARTS: readonly WearPart[] = ['pads', 'oil', 'plugs'];
export const WEAR_LIMITS: Record<WearPart, number> = { pads: 60000, oil: 40000, plugs: 100000 };
export const WEAR_CAP = 3;
export const WEAR_LABELS: Record<WearPart, string> = { pads: 'Колодки', oil: 'Масло', plugs: 'Свечи' };
export const WEAR_ICONS: Record<WearPart, string> = { pads: 'stop-circle', oil: 'droplet', plugs: 'lightning-charge' };
export const SERVICE_BASE_PRICE: Record<WearPart, number> = { pads: 200, oil: 300, plugs: 250 };

export const RESTAURANTS: RestaurantInfo[] = [
  { name: "McDonald's", badge: 'MCD', icon: 'basket', color: '#ffcc00' },
  { name: 'Вкусно — и точка', badge: 'ВК', icon: 'basket2', color: '#ffcc00' },
  { name: 'KFC', badge: 'KFC', icon: 'egg-fried', color: '#e4002b' },
  { name: 'Burger King', badge: 'BK', icon: 'basket', color: '#d62300' },
  { name: 'Суши Wok', badge: 'WOK', icon: 'cup-hot', color: '#ff6b00' },
  { name: 'Додо Пицца', badge: 'ДОДО', icon: 'cake2', color: '#ff5a00' },
  { name: 'Пицца Хат', badge: 'PH', icon: 'cake', color: '#e4002b' }
];

// Каждый ресторан — отдельная остановка со своим типом rest_0…rest_6.
export const RESTAURANT_EXIT_TYPES: RestaurantExitType[] = RESTAURANTS.map((_, i) => `rest_${i}` as RestaurantExitType);
export const SERVICE_EXIT_TYPES: ServiceExitType[] = ['fuel', 'sto', 'tuning'];
export const HOSPITAL_EXIT_TYPE: HospitalExitType = 'hospital';
export const EXIT_TYPES: ExitType[] = [...SERVICE_EXIT_TYPES, HOSPITAL_EXIT_TYPE, ...RESTAURANT_EXIT_TYPES];

/** Щит остановки: заголовок, подпись, плашка и цвет. */
export const EXIT_META: Record<string, ExitMetaInfo> = {
  fuel:     { title: 'АЗС',      sub: 'ДО 50 КМ/Ч',    badge: 'FUEL' },
  sto:      { title: 'СТО',      sub: 'ДО 50 КМ/Ч',    badge: 'STO' },
  tuning:   { title: 'ТЮНИНГ',   sub: 'ДО 50 КМ/Ч',    badge: 'TUNE' },
  hospital: { title: 'БОЛЬНИЦА', sub: 'ДО 50 КМ/Ч',    badge: 'СКОРАЯ', color: '#e53935' }
};
for (let i = 0; i < RESTAURANTS.length; i++) {
  const r = RESTAURANTS[i];
  EXIT_META[`rest_${i}`] = {
    title: r.name.toUpperCase(),
    sub: 'ДОСТАВКА ЕДЫ',
    badge: r.badge,
    color: r.color
  };
}

/** Иконка и подпись остановки в подсказке и над маркерной зоной. */
export const EXIT_HINT_ICONS: Record<string, string> = {
  fuel: 'fuel-pump',
  sto: 'wrench',
  tuning: 'tools',
  hospital: 'hospital'
};
export const EXIT_HINT_LABELS: Record<string, string> = {
  fuel: 'АЗС',
  sto: 'СТО',
  tuning: 'ТЮНИНГ',
  hospital: 'БОЛЬНИЦА'
};
for (let i = 0; i < RESTAURANTS.length; i++) {
  EXIT_HINT_ICONS[`rest_${i}`] = RESTAURANTS[i].icon;
  EXIT_HINT_LABELS[`rest_${i}`] = RESTAURANTS[i].name;
}

export function isRestaurantExit(type: unknown): type is RestaurantExitType {
  return typeof type === 'string' && type.startsWith('rest_');
}

export function isHospitalExit(type: unknown): type is HospitalExitType {
  return type === HOSPITAL_EXIT_TYPE;
}

export function restaurantIndex(type: unknown): number {
  if (!isRestaurantExit(type)) return -1;
  const i = Number(type.slice(5));
  return Number.isInteger(i) && i >= 0 && i < RESTAURANTS.length ? i : -1;
}

/** Награда за заказ: база × (0.30 + 0.45 × доля оставшегося времени). */
export function orderPayout(order: Pick<DeliveryOrder, 'timeLeft' | 'timeLimit' | 'baseReward'>): number {
  const frac = Math.max(0, Math.min(1, order.timeLeft / order.timeLimit));
  return Math.round(order.baseReward * (0.30 + 0.45 * frac));
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/* =========================================================================
 * ЭКОНОМИКА: ДАННЫЕ
 * -------------------------------------------------------------------------
 * Цены, запас топлива, ресурс деталей, рестораны и типы остановок.
 * Только данные и чистые функции: ни сцены, ни DOM, ни состояния.
 * ========================================================================= */

/** Полного бака хватает на столько метров. */
export const FUEL_RANGE_M = 25000;
export const REFUEL_PRICE = 500;
export const TOW_PRICE = 1000;
export const MEDKIT_PRICE = 250;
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
export const WEAR_LIMITS = { pads: 60000, oil: 40000, plugs: 100000 };
export const WEAR_CAP = 3;
export const WEAR_LABELS = { pads: 'Колодки', oil: 'Масло', plugs: 'Свечи' };
export const WEAR_ICONS = { pads: 'stop-circle', oil: 'droplet', plugs: 'lightning-charge' };
export const SERVICE_BASE_PRICE = { pads: 400, oil: 600, plugs: 500 };

export const RESTAURANTS = [
  { name: "McDonald's", badge: 'MCD', icon: 'basket', color: '#ffcc00' },
  { name: 'Вкусно — и точка', badge: 'ВК', icon: 'basket2', color: '#ffcc00' },
  { name: 'KFC', badge: 'KFC', icon: 'egg-fried', color: '#e4002b' },
  { name: 'Burger King', badge: 'BK', icon: 'basket', color: '#d62300' },
  { name: 'Суши Wok', badge: 'WOK', icon: 'cup-hot', color: '#ff6b00' },
  { name: 'Додо Пицца', badge: 'ДОДО', icon: 'cake2', color: '#ff5a00' },
  { name: 'Пицца Хат', badge: 'PH', icon: 'cake', color: '#e4002b' }
];

// Каждый ресторан — отдельная остановка со своим типом rest_0…rest_6.
export const RESTAURANT_EXIT_TYPES = RESTAURANTS.map((_, i) => 'rest_' + i);
export const SERVICE_EXIT_TYPES = ['fuel', 'sto', 'tuning'];
export const HOSPITAL_EXIT_TYPE = 'hospital';
export const EXIT_TYPES = [...SERVICE_EXIT_TYPES, HOSPITAL_EXIT_TYPE, ...RESTAURANT_EXIT_TYPES];

/** Щит остановки: заголовок, подпись, плашка и цвет. */
export const EXIT_META = {
  fuel:     { title: 'АЗС',      sub: 'ДО 50 КМ/Ч',    badge: 'FUEL' },
  sto:      { title: 'СТО',      sub: 'ДО 50 КМ/Ч',    badge: 'STO' },
  tuning:   { title: 'ТЮНИНГ',   sub: 'ДО 50 КМ/Ч',    badge: 'TUNE' },
  hospital: { title: 'БОЛЬНИЦА', sub: 'ДО 50 КМ/Ч',    badge: 'СКОРАЯ', color: '#e53935' }
};
for (let i = 0; i < RESTAURANTS.length; i++) {
  const r = RESTAURANTS[i];
  EXIT_META['rest_' + i] = {
    title: r.name.toUpperCase(),
    sub: 'ДОСТАВКА ЕДЫ',
    badge: r.badge,
    color: r.color
  };
}

/** Иконка и подпись остановки в подсказке и над маркерной зоной. */
export const EXIT_HINT_ICONS = { fuel: 'fuel-pump', sto: 'wrench', tuning: 'tools', hospital: 'hospital' };
export const EXIT_HINT_LABELS = { fuel: 'АЗС', sto: 'СТО', tuning: 'ТЮНИНГ', hospital: 'БОЛЬНИЦА' };
for (let i = 0; i < RESTAURANTS.length; i++) {
  EXIT_HINT_ICONS['rest_' + i] = RESTAURANTS[i].icon;
  EXIT_HINT_LABELS['rest_' + i] = RESTAURANTS[i].name;
}

export function isRestaurantExit(type) {
  return typeof type === 'string' && type.startsWith('rest_');
}

export function isHospitalExit(type) {
  return type === HOSPITAL_EXIT_TYPE;
}

export function restaurantIndex(type) {
  if (!isRestaurantExit(type)) return -1;
  const i = Number(type.slice(5));
  return Number.isInteger(i) && i >= 0 && i < RESTAURANTS.length ? i : -1;
}

/** Награда за заказ: база × (0.45 + 0.55 × доля оставшегося времени). */
export function orderPayout(order) {
  const frac = Math.max(0, Math.min(1, order.timeLeft / order.timeLimit));
  return Math.round(order.baseReward * (0.45 + 0.55 * frac));
}

export function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

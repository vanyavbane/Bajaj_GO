/**
 * Мотоциклы в потоке: конфиг скорости, доли спавна, палитры цветов,
 * правила обгона/столкновения с машиной и разделение коллизий упавшего
 * мотоцикла (авария) и упавшего райдера (чирк). Без Three.js и DOM.
 */

import { clamp } from '../math.ts';
import type { BodySpec } from '../ride/ragdoll.ts';

/** На сколько км/ч мотоциклы трафика быстрее базовой скорости полосы. */
export const TRAFFIC_MOTO_SPEED_BONUS = 15;

/** Прибавка скорости мотоцикла трафика при обгоне по встречной полосе в «Горах», км/ч. */
export const MOTO_OVERTAKE_BOOST_KMH = 12;

/** Доля мотоциклов в пуле трафика (0.20 = 20% участников). */
export const TRAFFIC_MOTO_SHARE = 0.2;

/** Дистанция до медленной машины впереди, при которой мотоцикл ищет обгон, м (больше followSpeed want ~23 м). */
export const MOTO_OVERTAKE_GAP_M = 30;

/** Минимальный свободный просвет до встречной машины для выхода на обгон по встречке в «Горах», м. */
export const MOTO_ONCOMING_OVERTAKE_CLEAR_M = 65;

/** Дистанция до встречной машины во время обгона, при которой мотоцикл срочно возвращается в свою полосу, м. */
export const MOTO_ONCOMING_ABORT_M = 55;

/** Максимальный угол наклона мотоцикла трафика в поворотах и при перестроениях, рад (~33°). */
export const MOTO_MAX_LEAN_RAD = 0.58;

/** Скорость экспоненциального сглаживания наклона мотоцикла трафика, 1/с. */
const MOTO_LEAN_RATE = 6.5;

/** Порог столкновения мотоцикла трафика с машиной впереди: зазор (м) и сближение (км/ч). */
const MOTO_CRASH_GAP_M = 0.65;
const MOTO_CRASH_REL_SPEED_KMH = 16;

/** Сколько секунд упавший мотоцикл и райдер лежат на дороге как препятствие. */
export const MOTO_FALLEN_TTL_S = 18;

/** Высота прыжка игрока, над которой он перелетает упавший байк и тело, м. */
const MOTO_FALLEN_CLEAR_H = 0.85;

/** Палитра цветов кузова мотоциклов трафика (материал кэшируется по hex). */
export const TRAFFIC_MOTO_COLORS: readonly number[] = [
  0xd32f2f, // красный
  0x1565c0, // синий
  0x2e7d32, // зелёный
  0xfbc02d, // жёлтый
  0x1c1f24, // чёрный
  0xf2f4f7, // белый
  0xf57c00, // оранжевый
  0x7b1fa2, // фиолетовый
];

export interface MotoRiderPalette {
  helmet: number;
  jacket: number;
  pants: number;
  stripe: number;
}

/** Палитра экипировки райдеров трафика (выбирается независимо от цвета байка). */
export const MOTO_RIDER_COLORS: readonly MotoRiderPalette[] = [
  { helmet: 0xf4f5f7, jacket: 0x1c2128, pants: 0x1a202c, stripe: 0xd9363e },
  { helmet: 0xd32f2f, jacket: 0x263238, pants: 0x1b2430, stripe: 0xffca28 },
  { helmet: 0x1565c0, jacket: 0x2b3a4a, pants: 0x1a1e24, stripe: 0x4fc3f7 },
  { helmet: 0xfbc02d, jacket: 0x1f2421, pants: 0x222629, stripe: 0xfbc02d },
  { helmet: 0x1b1e23, jacket: 0x8e2424, pants: 0x191d22, stripe: 0xf2f4f7 },
  { helmet: 0x2e7d32, jacket: 0x23292e, pants: 0x1c2026, stripe: 0x81c784 },
  { helmet: 0xf57c00, jacket: 0x1e2530, pants: 0x161b22, stripe: 0xffb74d },
  { helmet: 0x37474f, jacket: 0xd8dee9, pants: 0x1d242e, stripe: 0x1565c0 },
];

/** Твёрдое тело упавшего мотоцикла трафика для общего ragdoll. */
export const MOTO_BIKE_SPEC: BodySpec = {
  half: { x: 0.32, y: 0.52, z: 1.0 },
  radius: 0.58,
  restitution: 0.3,
  friction: 0.44,
  restAxis: 'x',
};

/** Твёрдое тело упавшего мотоциклиста трафика для общего ragdoll. */
export const MOTO_RIDER_SPEC: BodySpec = {
  half: { x: 0.3, y: 0.85, z: 0.2 },
  radius: 0.36,
  restitution: 0.38,
  friction: 0.62,
  restAxis: 'z',
};

export function isTrafficMoto(type: string): boolean {
  return type === 'moto';
}

export function trafficMotoSpeed(laneSpeedKmh: number): number {
  return laneSpeedKmh + TRAFFIC_MOTO_SPEED_BONUS;
}

/** Выбор цвета мотоцикла по случайному числу [0, 1). */
export function pickMotoColor(roll: number): number {
  const idx = Math.floor(Math.max(0, Math.min(0.999999, roll)) * TRAFFIC_MOTO_COLORS.length);
  return TRAFFIC_MOTO_COLORS[idx]!;
}

/** Выбор цвета экипировки райдера по [0, 1), избегая точного совпадения куртки с байком. */
export function pickRiderPalette(roll: number, bikeColor: number): MotoRiderPalette {
  let idx = Math.floor(Math.max(0, Math.min(0.999999, roll)) * MOTO_RIDER_COLORS.length);
  if (MOTO_RIDER_COLORS[idx]!.jacket === bikeColor) idx = (idx + 1) % MOTO_RIDER_COLORS.length;
  return MOTO_RIDER_COLORS[idx]!;
}

/** Мотоцикл догоняет медленную машину впереди и должен искать соседнюю полосу для обгона. */
export function shouldMotoOvertake(gapM: number, ownTargetKmh: number, leaderSpeedKmh: number): boolean {
  return gapM <= MOTO_OVERTAKE_GAP_M && leaderSpeedKmh < ownTargetKmh - 2;
}

/** Мотоцикл трафика врезался в машину впереди (не успел оттормозить или подрезали). */
export function shouldMotoCrashIntoLeader(gapM: number, ownSpeedKmh: number, leaderSpeedKmh: number): boolean {
  return gapM <= MOTO_CRASH_GAP_M && ownSpeedKmh - leaderSpeedKmh >= MOTO_CRASH_REL_SPEED_KMH;
}

export interface FallenMotoHitInput {
  airborne: boolean;
  height: number;
  speed: number;
  cooldown: number;
  riderGrazed: boolean;
  playerHalfW: number;
  /** Расстояние в плоскости XZ от центра игрока до центра упавшего мотоцикла, м. */
  bikeDistM: number;
  /** Расстояние в плоскости XZ от центра игрока до центра упавшего райдера, м. */
  riderDistM: number;
}

export type FallenMotoHitKind = 'bike_crash' | 'rider_chirk' | null;

/**
 * Разделение коллизий игрока с упавшим мотоциклом трафика:
 * - попадание в упавший мотоцикл → 'bike_crash' (авария);
 * - попадание в тело упавшего райдера → 'rider_chirk' (чирк без смерти).
 */
export function classifyFallenMotoHit(hit: FallenMotoHitInput): FallenMotoHitKind {
  if (hit.airborne && hit.height >= MOTO_FALLEN_CLEAR_H) return null;
  if (hit.speed <= 22 || hit.cooldown > 0) return null;
  // Сначала проверяем байк: он крупнее и смертельнее.
  if (hit.bikeDistM < MOTO_BIKE_SPEC.radius + hit.playerHalfW + 0.15) return 'bike_crash';
  if (!hit.riderGrazed && hit.riderDistM < MOTO_RIDER_SPEC.radius + hit.playerHalfW + 0.25) return 'rider_chirk';
  return null;
}

export interface OncomingOvertakeInput {
  biomeId: string;
  sameDirLaneCount: number;
  hasOppositeLane: boolean;
  oppositeLaneFree: boolean;
  /** Дистанция вдоль хода до ближайшей машины впереди во встречной полосе, м (null — свободно). */
  oncomingGapM: number | null;
}

/**
 * Разрешение на обгон по встречной полосе для мотоцикла трафика:
 * только в биоме «Горы» (2 полосы: 1 попутная, 1 встречная), когда соседняя
 * точка свободна и впереди достаточный просвет до встречного транспорта.
 */
export function canMotoOvertakeOncoming(input: OncomingOvertakeInput): boolean {
  if (input.biomeId !== 'mountain') return false;
  if (input.sameDirLaneCount !== 1 || !input.hasOppositeLane || !input.oppositeLaneFree) return false;
  return input.oncomingGapM == null || input.oncomingGapM >= MOTO_ONCOMING_OVERTAKE_CLEAR_M;
}

export interface OncomingReturnInput {
  homeLaneFree: boolean;
  /** Зазор вдоль хода до медленной машины впереди в родной полосе, м (null — обогнали / свободно). */
  homeSlowCarAheadM: number | null;
  /** Зазор вдоль хода до приближающейся машины в текущей встречной полосе, м (null — никого). */
  oncomingThreatM: number | null;
  inMountainBiome: boolean;
}

/** Пора ли мотоциклу трафика возвращаться в свою полосу после обгона по встречке. */
export function shouldMotoReturnToHomeLane(input: OncomingReturnInput): boolean {
  if (!input.homeLaneFree) return false;
  if (!input.inMountainBiome) return true;
  if (input.oncomingThreatM != null && input.oncomingThreatM < MOTO_ONCOMING_ABORT_M) return true;
  if (input.homeSlowCarAheadM != null && input.homeSlowCarAheadM < MOTO_OVERTAKE_GAP_M) return false;
  return true;
}

/**
 * Плавный естественный наклон мотоцикла трафика (extraRoll для placeOnNetwork):
 * объединяет центробежный заклад в дугу дороги и крен при перестроении,
 * экспоненциально сглаживается без скачка при сбросе steerAngle в ноль.
 */
export function stepMotoLean(
  currentLean: number,
  steerAngle: number,
  curvature: number,
  speedKmh: number,
  flow: 1 | -1,
  dt: number
): number {
  const safeCurrent = Number.isFinite(currentLean) ? currentLean : 0;
  const vMs = Math.max(0, speedKmh) / 3.6;
  const curveLean = Math.atan2(vMs * vMs * curvature * 0.9, 9.81);
  const steerLean = steerAngle * 0.85;
  const target = clamp(-flow * (curveLean + steerLean), -MOTO_MAX_LEAN_RAD, MOTO_MAX_LEAN_RAD);
  if (!(dt > 0)) return safeCurrent;
  const alpha = 1 - Math.exp(-dt * MOTO_LEAN_RATE);
  return safeCurrent + (target - safeCurrent) * alpha;
}

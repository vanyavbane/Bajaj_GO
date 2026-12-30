/**
 * Мотоциклы в потоке: конфиг скорости, доли спавна, палитры цветов,
 * правила обгона/столкновения с машиной и разделение коллизий упавшего
 * мотоцикла (авария) и упавшего райдера (чирк). Без Three.js и DOM.
 */

import { clamp } from '../math.ts';
import type { BodySpec } from '../ride/ragdoll.ts';

/** На сколько км/ч мотоциклы трафика быстрее базовой скорости полосы. */
export const TRAFFIC_MOTO_SPEED_BONUS = 15;

/** Доля мотоциклов в пуле трафика (0.20 = 20% участников). */
export const TRAFFIC_MOTO_SHARE = 0.2;

/** Дистанция до медленной машины впереди, при которой мотоцикл ищет обгон, м (больше followSpeed want ~23 м). */
const MOTO_OVERTAKE_GAP_M = 30;

/** На столько быстрее должно быть в соседней полосе, чтобы мотоцикл туда перестроился, км/ч. */
const MOTO_LANE_GAIN_KMH = 8;

/** После перестроения мотоцикл держит полосу не меньше этого, с. */
export const MOTO_LANE_HOLD_S = 8;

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

/**
 * Есть ли смысл перестраиваться: поедет ли мотоцикл в соседней полосе заметно быстрее,
 * чем за нынешним лидером. `altLeaderKmh` — кто едет впереди там (null — свободно).
 */
export function motoLaneIsFaster(altTargetKmh: number, altLeaderKmh: number | null, leaderKmh: number): boolean {
  return Math.min(altTargetKmh, altLeaderKmh ?? altTargetKmh) >= leaderKmh + MOTO_LANE_GAIN_KMH;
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
  /** Ближайшее за кадр расстояние от байка до упавшего мотоцикла, м (SweptGap). */
  bikeDistM: number;
  /** То же до упавшего райдера, м. */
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

/**
 * Плавный естественный наклон мотоцикла трафика (extraRoll для placeOnNetwork):
 * объединяет центробежный заклад в дугу дороги и крен при перестроении,
 * экспоненциально сглаживается без скачка при сбросе steerAngle в ноль.
 * `maxRad`/`rate` позволяют переиспользовать шаг для самоката (мягче байка).
 */
export function stepMotoLean(
  currentLean: number,
  steerAngle: number,
  curvature: number,
  speedKmh: number,
  flow: 1 | -1,
  dt: number,
  maxRad = MOTO_MAX_LEAN_RAD,
  rate = MOTO_LEAN_RATE
): number {
  const safeCurrent = Number.isFinite(currentLean) ? currentLean : 0;
  const vMs = Math.max(0, speedKmh) / 3.6;
  const curveLean = Math.atan2(vMs * vMs * curvature * 0.9, 9.81);
  const steerLean = steerAngle * 0.85;
  const target = clamp(-flow * (curveLean + steerLean), -maxRad, maxRad);
  if (!(dt > 0)) return safeCurrent;
  const alpha = 1 - Math.exp(-dt * rate);
  return safeCurrent + (target - safeCurrent) * alpha;
}

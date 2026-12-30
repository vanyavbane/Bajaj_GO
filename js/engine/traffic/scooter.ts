/**
 * Электросамокаты в потоке: доли спавна, сценарии (basic/aggressive/fast),
 * скорости и окно резкого перестроения перед игроком. Без Three.js и DOM:
 * правила проверяются Node, рендер и поведение живут в js/models/ и js/traffic/.
 */

import type { BodySpec } from '../ride/ragdoll.ts';

/** Доля самокатов в пуле трафика (0.10 = 10% участников). */
export const SCOOTER_SPAWN_SHARE = 0.1;

/** Доля «агрессивных» среди всех самокатов (0.15 = 15%). */
export const SCOOTER_AGGRESSIVE_SHARE = 0.15;

/** Доля «быстрых» среди всех самокатов (0.05 = 5%). */
export const SCOOTER_FAST_SHARE = 0.05;

/** Сценарий езда-самоката, назначается один раз при спавне. */
export type ScooterKind = 'basic' | 'aggressive' | 'fast';

/** Базовые: на столько км/ч медленнее скорости полосы (медленнее машин, быстрее пешеходов). */
export const SCOOTER_SLOW_PENALTY_KMH = 12;

/** Минимум для базового сценария, км/ч (не тормозить до пешеходного шага). */
export const SCOOTER_MIN_SPEED_KMH = 24;

/** Быстрые: целевая скорость в потоке, км/ч (~80). */
export const SCOOTER_FAST_SPEED_KMH = 80;

/** Агрессивные: на столько км/ч быстрее скорости полосы. */
export const SCOOTER_AGGRESSIVE_BONUS_KMH = 5;

/**
 * Окно резкого перестроения агрессивного самоката перед игроком, м:
 * игрок ближе SCOOTER_CUTIN_DIST — самокат в neighbouring полосе съезжает
 * перед ним и тормозит. Дальше окно закрывается, чтобы манёвр читался.
 */
export const SCOOTER_CUTIN_DIST = 60;

/** Пауза между двумя резкими перестроениями одного агрессивного самоката, с. */
export const SCOOTER_CUTIN_COOLDOWN_S = 6;

/** Сколько секунд самокат держит новую полосу после перестроения, с (мягче мотоцикла). */
export const SCOOTER_LANE_HOLD_S = 5;

/** Максимальный угол наклона самоката при перестроениях, рад (~20°, мягче мотоцикла). */
export const SCOOTER_MAX_LEAN_RAD = 0.35;

/** Скорость экспоненциального сглаживания наклона самоката, 1/с. */
export const SCOOTER_LEAN_RATE = 5.5;

/** Максимум одновременно активных регдоллов самокатов: лишние аварии не запускаются. */
export const SCOOTER_CRASH_MAX_ACTIVE = 6;

/** Время жизни регдолла самоката до деспавна, с. */
export const SCOOTER_FALLEN_TTL_S = 4;

/** Твёрдое тело упавшего самоката для общего ragdoll. */
export const SCOOTER_SCOOTER_SPEC: BodySpec = {
  half: { x: 0.3, y: 0.42, z: 0.58 },
  radius: 0.45,
  restitution: 0.28,
  friction: 0.46,
  restAxis: 'x',
};

/** Твёрдое тело упавшего райдера самоката для общего ragdoll. */
export const SCOOTER_RIDER_SPEC: BodySpec = {
  half: { x: 0.3, y: 0.85, z: 0.2 },
  radius: 0.36,
  restitution: 0.36,
  friction: 0.6,
  restAxis: 'z',
};

export function isTrafficScooter(type: string): boolean {
  return type === 'scooter';
}

/** Выбор сценария по случайному числу [0, 1): быстрые, затем агрессивные, остальные базовые. */
export function pickScooterKind(roll: number): ScooterKind {
  const r = Math.max(0, Math.min(0.999999, roll));
  if (r < SCOOTER_FAST_SHARE) return 'fast';
  if (r < SCOOTER_FAST_SHARE + SCOOTER_AGGRESSIVE_SHARE) return 'aggressive';
  return 'basic';
}

/** Целевая скорость самоката: сценарий на фоне скорости полосы. */
export function scooterSpeed(kind: ScooterKind, laneSpeedKmh: number): number {
  switch (kind) {
    case 'fast':
      return Math.max(laneSpeedKmh, SCOOTER_FAST_SPEED_KMH);
    case 'aggressive':
      return laneSpeedKmh + SCOOTER_AGGRESSIVE_BONUS_KMH;
    default:
      return Math.max(laneSpeedKmh - SCOOTER_SLOW_PENALTY_KMH, SCOOTER_MIN_SPEED_KMH);
  }
}

/**
 * Агрессивному самокату пора резать игрока: игрок в окне SCOOTER_CUTIN_DIST
 * и кулдаун прошёл. Дистанцию и кулдаун вызывающий код считает сам.
 */
export function scooterWantsCutIn(distToPlayerM: number, cooldownLeftS: number): boolean {
  return cooldownLeftS <= 0 && distToPlayerM <= SCOOTER_CUTIN_DIST && distToPlayerM > 12;
}

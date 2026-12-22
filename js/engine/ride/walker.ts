/**
 * Пеший вариант «мотоциклист без мотоцикла»: константы и фаза шага.
 * Без Three.js и DOM: кадр только читает результат и запускает звук шага.
 */

export const WALKER_ID = 'runner';
export const WALKER_MAX_SPEED_KMH = 10;
/** Полный цикл походки — два шага (левая и правая нога). */
export const WALKER_STRIDE_METERS = 2;
/** Перевод цикла в `t` анимации walkPose из outfitRig.ts. */
export const WALKER_POSE_RATE = (Math.PI * 2) / 5.2;
export const WALKER_NO_GEAR_TEXT = '—';

export interface WalkerBike {
  id?: string;
  isWalker?: boolean;
}

export interface WalkerStepState {
  /** Фаза в полных циклах походки. */
  phase: number;
  /** Сколько раз нога коснулась дороги с начала заезда. */
  footfalls: number;
}

export function isWalkerBike(bike: WalkerBike | null | undefined): boolean {
  return !!bike && (bike.isWalker === true || bike.id === WALKER_ID);
}

export function initialWalkerState(): WalkerStepState {
  return { phase: 0, footfalls: 0 };
}

/**
 * Касание дороги приходится на экстремумы синуса в walkPose: четверть и
 * три четверти цикла. Поэтому счётчик шагов — `floor(phase * 2 + 0.5)`.
 */
export function stepWalker(prev: WalkerStepState | null | undefined, meters: number): WalkerStepState {
  const phase =
    Math.max(0, prev && Number.isFinite(prev.phase) ? prev.phase : 0) +
    Math.max(0, Number.isFinite(meters) ? meters : 0) / WALKER_STRIDE_METERS;
  return { phase, footfalls: Math.floor(phase * 2 + 0.5 + 1e-9) };
}

export function walkerPoseTime(phase: number): number {
  return Math.max(0, Number.isFinite(phase) ? phase : 0) * WALKER_POSE_RATE;
}

export function footfallSide(index: number): 'L' | 'R' {
  return Math.max(0, Math.floor(index)) % 2 === 0 ? 'L' : 'R';
}

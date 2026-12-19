/**
 * Воздушный мешок (слипстрим) за попутным трафиком без Three.js и DOM.
 * Чем выше и шире машина впереди (фура, автобус, Газель), тем длиннее и
 * плотнее зона разрежения за ней.
 */

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export interface DraftCandidate {
  /** Дистанция впереди от носа байка до заднего бампера машины, м. */
  gapM: number;
  /** Боковое смещение между центрами байка и машины, м. */
  dLat: number;
  /** Половина ширины машины, м. */
  halfWidth: number;
  /** Высота крыши машины, м (фуры и автобусы дают более сильный мешок). */
  roofHeight: number;
  /** Встречная машина не даёт слипстрима. */
  oncoming: boolean;
}

/** Минимальная скорость для заметного слипстрима, км/ч. */
export const DRAFT_MIN_SPEED = 65;

/**
 * Сила слипстрима 0…1 от одной машины.
 */
export function draftFromCar(speed: number, car: DraftCandidate): number {
  if (car.oncoming || speed < DRAFT_MIN_SPEED) return 0;
  // Максимальная длина мешка зависит от высоты машины: ~16 м за седаном, ~28 м за фурой.
  const wakeLen = clamp(12 + car.roofHeight * 4.2, 14, 28);
  if (car.gapM < 1.0 || car.gapM > wakeLen) return 0;
  const wakeHalfW = car.halfWidth + 0.45;
  if (car.dLat >= wakeHalfW) return 0;

  const speedFactor = clamp((speed - DRAFT_MIN_SPEED) / 60, 0, 1);
  const longFactor = 1 - clamp((car.gapM - 2) / Math.max(1, wakeLen - 2), 0, 1);
  const latFactor = 1 - clamp(car.dLat / wakeHalfW, 0, 1);
  const sizeBoost = clamp(0.75 + car.roofHeight * 0.12, 0.85, 1.25);
  return clamp(speedFactor * longFactor * latFactor * sizeBoost, 0, 1);
}

/** Плавный вход и выход из воздушного мешка, без скачков при обгоне. */
export function stepDraft(prev: number, target: number, dt: number): number {
  const cur = clamp(Number.isFinite(prev) ? prev : 0, 0, 1);
  const want = clamp(Number.isFinite(target) ? target : 0, 0, 1);
  const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
  const rate = want > cur ? 2.4 : 3.6;
  return cur + (want - cur) * Math.min(1, step * rate);
}

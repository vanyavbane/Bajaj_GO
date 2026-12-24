/**
 * Ветер без Three.js и DOM. Дует в мире, а не относительно дороги: на извилистой
 * дороге он то в лицо, то в спину, то в бок. Боковой сносит, встречный ест скорость.
 */

export interface RoadWind {
  /** Встречный, м/с: плюс — в лицо, минус — в спину. */
  headMs: number;
  /** Боковой, м/с: плюс — толкает вправо. */
  sideMs: number;
}

/** Куда дует, рад: тот же курс, что у дороги. За заезд ветер плавно гуляет вокруг `base`. */
export function windCourse(base: number, timeS: number): number {
  return base + 0.45 * Math.sin(timeS * 0.05) + 0.2 * Math.sin(timeS * 0.13 + 1);
}

/** Порыв, доля от силы ветра биома. `gusty` 0 — ровно, 1 — между порывами штиль. Зависит от места и времени. */
export function windGust(gusty: number, s: number, timeS: number): number {
  const wave = 0.5 + 0.34 * Math.sin(s * 0.017 + timeS * 0.45) + 0.16 * Math.sin(s * 0.041 + timeS * 1.1);
  return 1 - gusty * (1 - wave);
}

/** Куда сейчас крутит ветер, −1…1. */
export function windSwirl(s: number, timeS: number): number {
  return Math.sin(s * 0.011 + timeS * 0.35);
}

/** Раскладывает ветер силой `strengthMs` по ходу дороги с курсом `heading`. */
export function windOnRoad(strengthMs: number, course: number, heading: number): RoadWind {
  const rel = course - heading;
  return { headMs: -strengthMs * Math.cos(rel), sideMs: strengthMs * Math.sin(rel) };
}

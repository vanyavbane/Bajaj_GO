/**
 * Обочина и откос: высота земли сбоку от асфальта.
 * Откос куска дороги (roadSurface/chunk.js) и декор (forest, mountain, roadside) читают
 * один профиль, поэтому объекты стоят на земле, а не висят над откосом.
 */

export interface ShoulderProfile {
  /** Номинальная кромка откоса на прямой, метры от оси. Лента считает свою кромку от асфальта. */
  lip: number;
  berm: number;
  far: number;
  lipY: number;
  bermY: number;
  farY: number;
  /** Бордюр и тротуар. На вес города отодвигает откос от асфальта. */
  cityEdge: number;
}

export interface ShoulderLats {
  lip: number;
  berm: number;
  far: number;
}

export const SHOULDER: ShoulderProfile = {
  lip: 12.7,
  berm: 22,
  far: 95,
  lipY: 0.08,
  bermY: 1.8,
  farY: -4.5,
  /** Бордюр 0.35 м + тротуар 3.2 м. Откос начинается за ними, по весу города. */
  cityEdge: 3.55,
};

/** Откос начинается снаружи кромки асфальта и не складывается внутрь неё. */
export function shoulderLats(asphaltAbs: number, cityOuter: number, shoulder: ShoulderProfile): ShoulderLats {
  const lip = Math.abs(asphaltAbs) + cityOuter;
  const berm = Math.max(shoulder.berm, lip + 1.5);
  const far = Math.max(shoulder.far, berm + (shoulder.far - shoulder.berm));
  return { lip, berm, far };
}

/**
 * Высота земли на удалении от оси. Те же три точки, что у ленты откоса:
 * между ними отрезок, за дальней точкой — её высота.
 */
export function shoulderHeight(absLat: number, lats: ShoulderLats, shoulder: ShoulderProfile): number {
  const a = Math.abs(absLat);
  if (a <= lats.lip) return shoulder.lipY;
  if (a <= lats.berm) {
    const span = lats.berm - lats.lip;
    const t = span > 0 ? (a - lats.lip) / span : 0;
    return shoulder.lipY + t * (shoulder.bermY - shoulder.lipY);
  }
  if (a <= lats.far) {
    const span = lats.far - lats.berm;
    const t = span > 0 ? (a - lats.berm) / span : 0;
    return shoulder.bermY + t * (shoulder.farY - shoulder.bermY);
  }
  return shoulder.farY;
}

/**
 * Лента обочины рвётся, если кромка перескочила: на стыке маршрута шоссе
 * с полосой торможения сменяется узким съездом. Плавный отход кромки её не рвёт.
 */
export function stripSeam(prev: number | null, edge: number | null, jump = 6): boolean {
  if (prev == null || edge == null || !Number.isFinite(prev) || !Number.isFinite(edge)) return false;
  const limit = Number.isFinite(jump) && jump > 0 ? jump : 6;
  return Math.abs(edge - prev) > limit;
}

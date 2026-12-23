/**
 * Обочина и откос: высота земли сбоку от асфальта.
 * Откос куска дороги (roadSurface/chunk.ts) и декор (decor/place.ts) читают
 * один профиль, поэтому объекты стоят на земле, а не висят над откосом.
 */
import { lerp } from '../math.ts';
import { smooth01 } from './profile.ts';

/** Перелом откоса: метры от оси дороги и высота над полотном. */
interface SlopePoint {
  lat: number;
  y: number;
}
/** Земля от кромки наружу: край обочины, вал, подножие. */
export type Slope = readonly [lip: SlopePoint, berm: SlopePoint, far: SlopePoint];

/** Бордюр 0.35 м и тротуар 3.2 м: откос начинается за ними, по весу города. */
export const CITY_EDGE_M = 3.55;
export const LIP_Y_M = 0.08;
const BERM = { lat: 22, y: 1.8 } as const;
const FAR = { lat: 95, y: -4.5 } as const;
/** Набережная: справа ровный берег от кромки и спуск к воде. */
const QUAY_BERM = { lat: 17, y: 0.08 } as const;
const QUAY_FAR = { lat: 30, y: -6 } as const;

/** Насколько справа уже набережная при доле биома `share`: берег, вода и откос меняются вместе. */
export function quayWeight(share: number): number {
  return smooth01((share - 0.02) / 0.4);
}

/** Откос со стороны кромки `half` метров от оси. `quay` — вес набережной (слева 0). Внутрь кромки не складывается. */
export function slopeOf(half: number, city: number, quay = 0): Slope {
  const lip = half + CITY_EDGE_M * city;
  const berm = Math.max(BERM.lat, lip + 1.5);
  const far = Math.max(FAR.lat, berm + (FAR.lat - BERM.lat));
  return [
    { lat: lerp(lip, half, quay), y: LIP_Y_M },
    { lat: lerp(berm, QUAY_BERM.lat, quay), y: lerp(BERM.y, QUAY_BERM.y, quay) },
    { lat: lerp(far, QUAY_FAR.lat, quay), y: lerp(FAR.y, QUAY_FAR.y, quay) },
  ];
}

/** Ближе этого к узлу земля ровная: откос спускается к нулю, а место до соседней дороги меряется. */
export const JUNCTION_FLAT_M = 200;

/** В развязке трава всегда ниже асфальта (иначе лезет поверх съезда у клина) и не заходит на чужую дорогу. */
export function levelled([lip, berm, far]: Slope, roadY: number, limit: number): Slope {
  const under = -roadY - 0.04;
  return [
    { lat: Math.min(lip.lat, limit), y: Math.min(lip.y, under) },
    { lat: Math.min(berm.lat, limit), y: Math.min(berm.y, under) },
    { lat: Math.min(far.lat, limit), y: -roadY - 0.06 },
  ];
}

/** Высота земли на удалении от оси: между точками отрезок, за крайними — их высота. */
export function slopeHeight(absLat: number, slope: Slope): number {
  let prev = slope[0];
  for (const point of slope) {
    if (absLat <= point.lat) {
      const span = point.lat - prev.lat;
      return span > 0 ? lerp(prev.y, point.y, (absLat - prev.lat) / span) : prev.y;
    }
    prev = point;
  }
  return prev.y;
}

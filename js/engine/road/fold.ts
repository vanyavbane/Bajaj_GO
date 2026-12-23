/**
 * Земля на крутом повороте. Откос шириной 95 м на серпантине радиусом 26 м лёг бы
 * сам на себя: внутри поворота к одной точке подходят сразу несколько участков дороги.
 * Поэтому участок держит землю только до середины между собой и соседним участком,
 * а высота там — средняя между ними: откосы сходятся без ступеньки.
 */
import type { Road } from './road.ts';
import { type Slope, slopeHeight } from './shoulder.ts';

/** Кривизна, при которой откос уже может достать до соседнего участка: с запасом от 1/95 м. */
const TIGHT = 0.009;
/** Где искать крутой поворот вокруг точки, метры в обе стороны, и шаг. */
const LOOK_M = 120;
const LOOK_STEP_M = 10;
/** Точнее середину не ищем, метры. */
const PRECISION_M = 0.5;
/** Соседний участок ближе на столько — точка уже его, метры. */
const SLACK_M = 0.3;

/** До скольких метров от оси земля своя и на сколько выше полотна она там. */
export interface Fold {
  reach: number;
  y: number;
}

function nearTurn(road: Road, s: number): boolean {
  for (let d = -LOOK_M; d <= LOOK_M; d += LOOK_STEP_M) {
    if (Math.abs(road.pose(s + d).curvature) > TIGHT) return true;
  }
  return false;
}

/** Где откос стороны `side` встречает землю другого участка той же дороги. null — не ближе края откоса. */
export function foldOf(road: Road, s: number, side: -1 | 1, slope: Slope): Fold | null {
  const want = slope[2].lat;
  if (!nearTurn(road, s)) return null;
  /** Участок, чья эта точка: s ближайшей точки дороги, если она ближе нашей. */
  const owner = (lat: number): number | null => {
    const p = road.embed(s, side * lat);
    const hit = road.path.nearest(p.x, p.z, lat);
    return hit && hit.dist < lat - SLACK_M ? hit.s : null;
  };
  let other = owner(want);
  if (other == null) return null;
  let lo = 0;
  let hi = want;
  while (hi - lo > PRECISION_M) {
    const mid = (lo + hi) / 2;
    const at = owner(mid);
    if (at == null) lo = mid;
    else {
      hi = mid;
      other = at;
    }
  }
  return { reach: lo, y: (road.pose(other).y - road.pose(s).y) / 2 + slopeHeight(lo, slope) };
}

/** Откос, обрезанный серединой поворота: последняя точка — на ней. */
export function foldSlope(slope: Slope, fold: Fold | null): Slope {
  if (!fold) return slope;
  const [lip, berm] = slope;
  const edge = Math.min(lip.lat, fold.reach);
  return [
    { lat: edge, y: lip.y },
    berm.lat < fold.reach ? berm : { lat: (edge + fold.reach) / 2, y: (lip.y + fold.y) / 2 },
    { lat: fold.reach, y: fold.y },
  ];
}

/* =========================================================================
 * ПОЛОТНО: БЕТОННЫЙ РАЗДЕЛИТЕЛЬ МКАД
 * -------------------------------------------------------------------------
 * Блоки стоят на оси МКАД: сплошной участок 90 м, проезд 10 м. Сетка — по s
 * самой дороги, как и всё полотно: проезд не съезжает и не зависит от маршрута.
 * Рисует кусок дороги (chunk.ts); здесь же столкновение байка с ним
 * (G.medianBlocksBike).
 * ========================================================================= */
import { mixWeight } from '../engine/road/dressing.js';
import { markingsOf } from '../engine/road/marking.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import { G } from '../state.js';

const MKAD = biomeIndexOf('mkad');
const PERIOD_M = 100;
const GAP_M = 10;
const HALF_W = 0.31;

export const BARRIER_STEP_M = 4.2;
export const BARRIER_BLOCK = { w: 0.62, h: 0.92, len: 3.6 } as const;

/** Проезд в разделителе на этом s дороги. */
export function barrierGapAt(roadS: number): boolean {
  const local = ((roadS % PERIOD_M) + PERIOD_M) % PERIOD_M;
  return local >= PERIOD_M - GAP_M;
}

/** Разделитель под байком (s — одометр, lat — в кадре дороги маршрута): куда оттолкнуть, или null. */
function medianBlocksBike(s: number, lat: number, halfPlayer: number): { lat: number; clear: number } | null {
  const at = G.roads.locate(s);
  const weight = mixWeight(at.road.biome(at.s), MKAD);
  if (weight < 0.55 || barrierGapAt(at.s)) return null;
  const axis = markingsOf(at.road.section(at.s)).axis;
  if (axis == null) return null;
  const reach = HALF_W + halfPlayer;
  if (Math.abs(lat - axis) >= reach) return null;
  return { lat: axis, clear: reach + 0.12 };
}

export function initBarrier(): void {
  G.medianBlocksBike = medianBlocksBike;
}

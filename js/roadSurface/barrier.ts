/* =========================================================================
 * ПОЛОТНО: БЕТОННЫЙ РАЗДЕЛИТЕЛЬ МКАД
 * -------------------------------------------------------------------------
 * Блоки стоят на оси МКАД: сплошной участок 90 м, проезд 10 м. Сетка — по s
 * самой дороги, как и всё полотно: проезд не съезжает и не зависит от маршрута.
 * Здесь и блоки куска дороги, и столкновение байка с ними (medianBlocksBike).
 * ========================================================================= */
import * as THREE from 'three';
import { mixWeight } from '../engine/road/dressing.js';
import { markingsOf } from '../engine/road/marking.js';
import type { Road } from '../engine/road/road.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import { placeOnNetwork } from '../road.js';
import { G } from '../state.js';

const MKAD = biomeIndexOf('mkad');
const PERIOD_M = 100;
const GAP_M = 10;
const HALF_W = 0.31;

const BARRIER_STEP_M = 4.2;
export const BARRIER_BLOCK = { w: 0.62, h: 0.92, len: 3.6 } as const;
const blockGeo = new THREE.BoxGeometry(BARRIER_BLOCK.w, BARRIER_BLOCK.h, BARRIER_BLOCK.len);

/** Проезд в разделителе на этом s дороги. */
function barrierGapAt(roadS: number): boolean {
  const local = ((roadS % PERIOD_M) + PERIOD_M) % PERIOD_M;
  return local >= PERIOD_M - GAP_M;
}

export function barrierBlocks(road: Road, from: number, to: number, group: THREE.Group): void {
  for (let s = Math.ceil(from / BARRIER_STEP_M) * BARRIER_STEP_M; s < to; s += BARRIER_STEP_M) {
    const weight = mixWeight(road.biome(s), MKAD);
    if (weight <= 0.08 || barrierGapAt(s)) continue;
    const { axis } = markingsOf(road.section(s));
    if (axis == null) continue;
    const block = new THREE.Mesh(blockGeo, G.M.concrete);
    block.castShadow = true;
    placeOnNetwork(block, road, s, axis, (BARRIER_BLOCK.h / 2) * weight);
    block.scale.set(1, weight, 1);
    group.add(block);
  }
}

/** Разделитель под байком (s — одометр, lat — в кадре дороги маршрута): куда оттолкнуть, или null. */
export function medianBlocksBike(s: number, lat: number, halfPlayer: number): { lat: number; clear: number } | null {
  const at = G.roads.locate(s);
  const weight = mixWeight(at.road.biome(at.s), MKAD);
  if (weight < 0.55 || barrierGapAt(at.s)) return null;
  const axis = markingsOf(at.road.section(at.s)).axis;
  if (axis == null) return null;
  const reach = HALF_W + halfPlayer;
  if (Math.abs(lat - axis) >= reach) return null;
  return { lat: axis, clear: reach + 0.12 };
}

/* =========================================================================
 * ПОЛОТНО: ОТБОЙНИК
 * -------------------------------------------------------------------------
 * Есть ли он в точке дороги, решает только guardAt: по ней строятся балка и
 * столбики, по ней же тело при аварии бьётся о балку (js/crash/).
 * ========================================================================= */
import * as THREE from 'three';
import {
  DRESS_MIN_WEIGHT,
  guardEnd,
  guardHeights,
  guardLat,
  metroWeightOf,
  rampGuardWeight,
} from '../engine/road/dressing.js';
import type { Road } from '../engine/road/road.js';
import { placeOnNetwork } from '../road.js';
import { clear } from '../roads/space.js';
import { G } from '../state.js';
import { chunkMats } from './materials.js';
import { pocketWidthAt } from './pockets.js';
import { above, type Strips } from './ribbon.js';

type Side = -1 | 1;

const POST_STEP_M = 8;
const POST_H = 0.62;
const postGeo = new THREE.BoxGeometry(0.22, POST_H, 0.22);

/** На съезде между балкой и чужим асфальтом должно быть место, м от кромки. */
const RAMP_ROOM_M = 1.4;

/** Шоссе — по биому, съезд — только где с него опасно слететь. К клину и к слиянию балка уходит в землю. */
function weightAt(road: Road, s: number, side: Side): number {
  if (road.kind === 'ramp') {
    const pose = road.pose(s);
    return rampGuardWeight(side, pose.curvature, pose.y - road.pose(road.drivable().from).y);
  }
  const weight = metroWeightOf(road.biome(s));
  if (side < 0 || weight <= DRESS_MIN_WEIGHT) return weight;
  const seam = road.seamAt(s);
  const room = Math.min(...road.noses().map((at) => Math.abs(s - at)), seam ? (seam.gap - RAMP_ROOM_M) * 4 : Infinity);
  return weight * guardEnd(room);
}

/** Ось балки и её вес (0…1, рост на смене биома) у кромки дороги, или null — отбойника здесь нет. */
export function guardAt(road: Road, s: number, side: Side): { lat: number; weight: number } | null {
  const ramp = road.kind === 'ramp';
  const weight = weightAt(road, s, side);
  if (weight <= DRESS_MIN_WEIGHT) return null;
  const sec = road.section(s);
  // Отбойник следует за внешней кромкой расширения, не обрываясь у кармана.
  const pocket = pocketWidthAt(road, s, side);
  const edge = (side < 0 ? sec.left : sec.right) + side * pocket;
  const lat = guardLat(edge, side);
  const free = (at: number) => {
    const p = road.embed(s, at);
    return clear(p.x, p.z, 0.2, road);
  };
  return free(lat) && (!ramp || free(edge + side * RAMP_ROOM_M)) ? { lat, weight } : null;
}

/** Балка в одном ряду: лицо и верх. */
export function guardRail(strips: Strips, road: Road, s: number, side: Side): void {
  const guard = guardAt(road, s, side);
  if (!guard) return;
  const { lat, weight } = guard;
  const { low, high, half } = guardHeights(weight);
  const mat = chunkMats.guard ?? G.M.chrome;
  strips.add(`guardFace${side}`, mat, above(road, s, lat, low), above(road, s, lat, high));
  strips.add(`guardTop${side}`, mat, above(road, s, lat - half, high), above(road, s, lat + half, high));
}

export function guardPosts(road: Road, from: number, to: number, group: THREE.Group): void {
  for (let s = Math.ceil(from / POST_STEP_M) * POST_STEP_M; s < to; s += POST_STEP_M) {
    for (const side of [-1, 1] as const) {
      const guard = guardAt(road, s, side);
      if (!guard) continue;
      const post = new THREE.Mesh(postGeo, chunkMats.guard ?? G.M.chrome);
      post.castShadow = true;
      placeOnNetwork(post, road, s, guard.lat, (POST_H / 2) * guard.weight);
      post.scale.setScalar(guard.weight);
      group.add(post);
    }
  }
}

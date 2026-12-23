/* =========================================================================
 * ПОЛОТНО: КУСОК ДОРОГИ
 * -------------------------------------------------------------------------
 * Кусок [from, to] одной дороги сети целиком. Всё считается от самой дороги
 * (сечение, биом, узлы), а не от маршрута байка: дорога выглядит одинаково,
 * едешь ли по ней, видишь ли её со съезда или с моста. Кусок строится один раз
 * и дальше не трогается; после сборки меши склеиваются по материалу.
 *
 * Здесь асфальт, бордюр с тротуаром и откос; остальное — lines.ts, guard.ts,
 * barrier.ts. На чужой асфальт ничего не ложится: у клина, у въезда и под
 * мостом всё обрывает место до соседней дороги (roads/space.ts).
 * ========================================================================= */
import * as THREE from 'three';
import {
  CURB_Y_M,
  DRESS_MIN_WEIGHT,
  type DressSpan,
  SIDEWALK_Y_M,
  cityWeightOf,
  curbSpan,
  mixWeight,
  sidewalkSpan,
  walkWeight,
} from '../engine/road/dressing.js';
import { SPAN_MARGIN_M } from '../engine/road/junction.js';
import type { BiomeMix, Road } from '../engine/road/road.js';
import { chunkSamples } from '../engine/road/samples.js';
import { quayWeight, type Slope, slopeOf } from '../engine/road/shoulder.js';
import type { Steps } from '../engine/steps.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import { mergeSteps } from '../mergeStatic.js';
import { clear, freeBeyond } from '../roads/space.js';
import { G } from '../state.js';
import { barrierBlocks } from './barrier.js';
import { guardPosts, guardRail } from './guard.js';
import { brokenLines, solidLines } from './lines.js';
import { chunkMats } from './materials.js';
import { above, Strips } from './ribbon.js';

/** Шаг рядов вдоль дороги, метры. */
const ROW_M = 2;
/** Ближе этого к узлу земля ровная: откос спускается к нулю, а место до соседней дороги меряется. */
const JUNCTION_FLAT_M = 200;

const EMBANKMENT = biomeIndexOf('embankment');

/** Одна сторона дороги в одном ряду. */
interface Verge {
  road: Road;
  s: number;
  side: -1 | 1;
  /** Кромка асфальта, метры от оси со знаком. */
  edge: number;
  mix: BiomeMix;
  /** Ряд у развязки: земля ровная. */
  flat: boolean;
  /** Метров за кромкой до чужого асфальта. */
  free: number;
}

/** Бордюр и тротуар: только в городе и только на шоссе, у съезда их не бывает. */
function sidewalk(strips: Strips, { road, s, side, edge, mix, free }: Verge): void {
  if (road.kind === 'ramp') return;
  const toNose = side > 0 ? Math.min(Infinity, ...road.noses().map((at) => Math.abs(s - at))) : Infinity;
  const weight = walkWeight(cityWeightOf(mix), toNose, free);
  if (weight <= DRESS_MIN_WEIGHT) return;
  const walk = sidewalkSpan(edge, side, weight);
  const open = [edge + side * 0.6, side < 0 ? walk.from : walk.to].every((lat) => {
    const p = road.embed(s, lat);
    return clear(p.x, p.z, 0.2, road);
  });
  if (!open) return;
  const lay = (key: string, mat: THREE.Material, { from, to }: DressSpan, up: number) =>
    strips.add(key + side, mat, above(road, s, from, up), above(road, s, to, up));
  lay('curb', G.M.curbWhite, curbSpan(edge, side, weight), CURB_Y_M);
  lay('walk', G.M.sidewalk, walk, SIDEWALK_Y_M);
}

/** В развязке трава всегда ниже асфальта (иначе лезет поверх съезда у клина) и не заходит на чужую дорогу. */
function levelled([lip, berm, far]: Slope, roadY: number, limit: number): Slope {
  const under = -roadY - 0.04;
  return [
    { lat: Math.min(lip.lat, limit), y: Math.min(lip.y, under) },
    { lat: Math.min(berm.lat, limit), y: Math.min(berm.y, under) },
    { lat: Math.min(far.lat, limit), y: -roadY - 0.06 },
  ];
}

/** Откос: тот же профиль, что читает декор. */
function verge(strips: Strips, { road, s, side, edge, mix, flat, free }: Verge): void {
  if (flat && free < 0.8) return;
  const half = Math.abs(edge);
  const quay = side > 0 ? quayWeight(mixWeight(mix, EMBANKMENT)) : 0;
  const natural = slopeOf(half, cityWeightOf(mix), quay);
  const slope = flat ? levelled(natural, road.pose(s).y, half + free) : natural;
  const [lip, berm, far] = slope.map(({ lat, y }) => above(road, s, side * lat, y));
  const lay = (key: string, inner: typeof lip, outer: typeof lip) =>
    side < 0
      ? strips.add(key + side, G.M.grass, outer, inner, true)
      : strips.add(key + side, G.M.grass, inner, outer, true);
  lay('slopeNear', lip, berm);
  lay('slopeFar', berm, far);
}

/** Строит кусок дороги по шагам. Итог — группа склеенных мешей. */
export function* buildChunk(road: Road, from: number, to: number): Steps<THREE.Group> {
  const group = new THREE.Group();
  group.name = 'roadChunk';
  group.userData = { roadId: road.id, from, to };
  const asphalt = road.kind === 'ramp' ? (chunkMats.ramp ?? G.M.road) : G.M.road;
  const strips = new Strips();

  for (const { s, breakEdge } of chunkSamples(road, from, to, ROW_M)) {
    yield;
    strips.next(s, breakEdge);
    const sec = road.section(s);
    const mix = road.biome(s);
    strips.add('asphalt', asphalt, road.embed(s, sec.left), road.embed(s, sec.right), true, 'world');
    solidLines(strips, road, s, sec);

    const flat = G.roads.net.inJunction(road, s, JUNCTION_FLAT_M);
    const onBridge = road.overpassAt(s, SPAN_MARGIN_M) != null || road.bridgeWeight(s) > 0;
    for (const side of [-1, 1] as const) {
      const edge = side < 0 ? sec.left : sec.right;
      const free = flat ? freeBeyond(road, s, side, edge) : Infinity;
      const here: Verge = { road, s, side, edge, mix, flat, free };
      sidewalk(strips, here);
      guardRail(strips, road, s, side);
      if (!onBridge) verge(strips, here);
    }
  }
  yield* strips.build(group);
  yield;
  brokenLines(road, from, to, group);
  yield;
  guardPosts(road, from, to, group);
  barrierBlocks(road, from, to, group);

  // Общие геометрии столбиков и блоков не освобождаем. shadowUnion: сплошная разметка и
  // балка отбойника (без флагов теней) — в один меш со штрихами и столбиками.
  yield* mergeSteps(group, { shadowUnion: true });
  return group;
}

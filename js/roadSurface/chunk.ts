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
  cityWeightOf,
  curbSpan,
  DRESS_MIN_WEIGHT,
  type DressSpan,
  mixWeight,
  SIDEWALK_Y_M,
  sidewalkSpan,
  walkWeight,
} from '../engine/road/dressing.js';
import { foldOf, foldSlope } from '../engine/road/fold.js';
import { SPAN_MARGIN_M } from '../engine/road/junction.js';
import type { BiomeMix, Road } from '../engine/road/road.js';
import { chunkSamples } from '../engine/road/samples.js';
import { JUNCTION_FLAT_M, levelled, quayWeight, slopeOf } from '../engine/road/shoulder.js';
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
import { terrainDisplacement, terrainMask } from './displacement.js';
import { pocketWidthAt } from './pockets.js';

/** Шаг рядов вдоль дороги, метры. */
const ROW_M = 2;

const EMBANKMENT = biomeIndexOf('embankment');
const FIELD = biomeIndexOf('field');
const FOREST = biomeIndexOf('forest');
const MOUNTAIN = biomeIndexOf('mountain');
const MKAD = biomeIndexOf('mkad');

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
  const weight = walkWeight(cityWeightOf(mix), side > 0 ? road.auxDistance(s) : Infinity, free);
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

/** Откос: тот же профиль, что читает декор. */
function verge(strips: Strips, { road, s, side, edge, mix, flat, free }: Verge): void {
  if (flat && free < 0.8) return;
  const half = Math.abs(edge);
  const quay = side > 0 ? quayWeight(mixWeight(mix, EMBANKMENT)) : 0;
  const natural = slopeOf(half, cityWeightOf(mix), quay);
  const slope = flat
    ? levelled(natural, road.pose(s).y, half + free)
    : foldSlope(natural, foldOf(road, s, side, natural));
  const field = mixWeight(mix, FIELD);
  const forest = mixWeight(mix, FOREST);
  const mountain = mixWeight(mix, MOUNTAIN);
  const city = cityWeightOf(mix);
  const amplitude = 0.025 + field * 0.055 + forest * 0.1 + mountain * 0.18 + city * 0.02 + quay * 0.025;
  const [lip, berm, far] = slope.map(({ lat, y }) => {
    const point = above(road, s, side * lat, y);
    point.y += terrainDisplacement(point.x, point.z, amplitude) * terrainMask(lat, slope);
    return point;
  });
  // На полях — открытый грунт, в лесу — лесная подстилка, в остальных биомах — трава.
  const groundMat =
    mixWeight(mix, FIELD) > 0.55 ? G.M.dirt : mixWeight(mix, FOREST) > 0.55 ? G.M.forestGround : G.M.grass;
  const lay = (key: string, inner: typeof lip, outer: typeof lip) =>
    side < 0
      ? strips.add(key + side, groundMat, outer, inner, true, 'world')
      : strips.add(key + side, groundMat, inner, outer, true, 'world');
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
    // Короткое расширение обочины: это тот же асфальт, но вне сечения полос движения.
    const pocketLeft = pocketWidthAt(road, s, -1);
    const pocketRight = pocketWidthAt(road, s, 1);
    if (pocketLeft > 0.001) {
      strips.add(
        'pocketAsphaltLeft',
        asphalt,
        road.embed(s, sec.left - pocketLeft),
        road.embed(s, sec.left),
        true,
        'world'
      );
    }
    if (pocketRight > 0.001) {
      strips.add(
        'pocketAsphaltRight',
        asphalt,
        road.embed(s, sec.right),
        road.embed(s, sec.right + pocketRight),
        true,
        'world'
      );
    }
    // Два варианта одного лёгкого roadside overlay: природная крошка или городской мусор.
    // Город, МКАД и набережная считаются урбанизированными; переход переключается
    // на доминирующий биом, как и геометрия полос движения.
    const urbanWeight = Math.max(cityWeightOf(mix), mixWeight(mix, MKAD), mixWeight(mix, EMBANKMENT));
    const isUrban = urbanWeight >= 0.5;
    const debris = isUrban ? chunkMats.litter : chunkMats.debris;
    if (debris) {
      const debrisWidth = Math.min(1.05, Math.max(0.55, (sec.right - sec.left) * 0.11));
      for (const side of [-1, 1] as const) {
        const pocket = pocketWidthAt(road, s, side);
        const edge = (side < 0 ? sec.left : sec.right) + side * pocket;
        const inner = edge - side * debrisWidth;
        const outer = edge - side * 0.025;
        strips.add(
          `${isUrban ? 'roadLitter' : 'roadDebris'}${side}`,
          debris,
          above(road, s, Math.min(inner, outer), 0.024),
          above(road, s, Math.max(inner, outer), 0.024),
          false,
          'world'
        );
      }
    }
    solidLines(strips, road, s, sec);

    const flat = G.roads.net.inJunction(road, s, JUNCTION_FLAT_M);
    const onBridge = road.overpassAt(s, SPAN_MARGIN_M) != null || road.bridgeWeight(s) > 0;
    for (const side of [-1, 1] as const) {
      const pocket = pocketWidthAt(road, s, side);
      const edge = (side < 0 ? sec.left : sec.right) + side * pocket;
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

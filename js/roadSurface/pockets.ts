/* =========================================================================
 * ПОЛОТНО: КОРОТКИЕ ДОРОЖНЫЕ КАРМАНЫ
 * -------------------------------------------------------------------------
 * Карман — локальное расширение асфальта за внешней кромкой шоссе. Он не
 * меняет Road.section(), число полос движения, маршрут или развязки.
 * Положение детерминировано по мировой координате, поэтому чанки независимо
 * строят одну и ту же геометрию даже на границе чанка.
 * ========================================================================= */
import type { Road } from '../engine/road/road.js';
import { pocketWidthAtS, type PocketProfile } from '../engine/road/pocketProfile.js';
import { freeBeyond } from '../roads/space.js';

export interface RoadPocket extends PocketProfile {
  side: -1 | 1;
}

const CELL_M = 550;
/** Независимый разброс центров ±75 м даёт интервалы 400–700 м. */
const CENTER_JITTER_M = 75;
const ENTRY_M = 5;
const EXIT_M = 6;
const JUNCTION_CLEAR_M = 100;
const CURVATURE_MAX = 1 / 160;
const EDGE_CLEARANCE_M = 1.25;

let cache = new WeakMap<Road, { from: number; to: number; links: number; pockets: RoadPocket[] }>();

/** Сеть дорог изменилась: соседняя дорога могла занять место будущего кармана. */
export function invalidatePocketCache(): void {
  cache = new WeakMap();
}

function hash01(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function eligible(road: Road, pocket: RoadPocket, side: -1 | 1): boolean {
  if (road.kind !== 'highway') return false;
  if (pocket.start < road.from + JUNCTION_CLEAR_M || pocket.end > road.to - JUNCTION_CLEAR_M) return false;

  // Все типы узлов независимы от карманов, но их защитные зоны учитываются.
  for (const junction of road.junctions) {
    const span = junction.spanOn(road);
    if (span.from < pocket.end + JUNCTION_CLEAR_M && span.to > pocket.start - JUNCTION_CLEAR_M) return false;
  }

  const required = pocket.width + EDGE_CLEARANCE_M;
  for (let s = pocket.start; s <= pocket.end + 0.01; s += 4) {
    const pose = road.pose(Math.min(s, pocket.end));
    if (Math.abs(pose.curvature) > CURVATURE_MAX) return false;
    if (road.bridgeWeight(s) > 0.001 || road.crossingAt(s, JUNCTION_CLEAR_M) != null) return false;
    const sec = road.section(s);
    const edge = side < 0 ? sec.left : sec.right;
    if (freeBeyond(road, s, side, edge, required) + 0.01 < required) return false;
  }
  return true;
}

function pocketsFor(road: Road): RoadPocket[] {
  const known = cache.get(road);
  if (known && known.from === road.from && known.to === road.to && known.links === road.junctions.length) {
    return known.pockets;
  }
  const pockets: RoadPocket[] = [];
  if (road.kind === 'highway') {
    const first = Math.floor((road.from - 350) / CELL_M);
    const last = Math.ceil((road.to + 350) / CELL_M);
    for (let cell = first; cell <= last; cell++) {
      const base = cell * CELL_M + CELL_M * 0.5;
      const pose = road.pose(base);
      const a = Math.round(pose.x * 2);
      const b = Math.round(pose.z * 2);
      const jitter = (hash01(a, b, 0x51f3) - 0.5) * CENTER_JITTER_M * 2;
      const center = base + jitter;
      const length = 22 + hash01(a, b, 0x51f4) * 8;
      const width = 3.25 + hash01(a, b, 0x51f5) * 0.25;
      const pocket: RoadPocket = {
        start: center - length * 0.5,
        end: center + length * 0.5,
        width,
        entry: ENTRY_M,
        exit: EXIT_M,
        side: hash01(a, b, 0x51f6) < 0.5 ? -1 : 1,
      };
      const primary = pocket.side;
      const alternate: -1 | 1 = primary === -1 ? 1 : -1;
      if (eligible(road, pocket, primary)) pockets.push(pocket);
      else if (eligible(road, pocket, alternate)) pockets.push({ ...pocket, side: alternate });
    }
  }
  cache.set(road, { from: road.from, to: road.to, links: road.junctions.length, pockets });
  return pockets;
}

/** Ширина дополнительной асфальтовой площадки в точке дороги. */
export function pocketWidthAt(road: Road, s: number, side: -1 | 1): number {
  for (const pocket of pocketsFor(road)) {
    if (pocket.side === side && s >= pocket.start && s <= pocket.end) return pocketWidthAtS(s, pocket);
  }
  return 0;
}

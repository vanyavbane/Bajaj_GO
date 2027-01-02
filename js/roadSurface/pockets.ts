/** Карманы — геометрия, принадлежащая конкретным POI-остановкам. */
import type { Road } from '../engine/road/road.js';
import { pocketWidthAtS, type PocketProfile } from '../engine/road/pocketProfile.js';

type Side = -1 | 1;
interface RoadPocket extends PocketProfile { side: Side; owner: object; }
const ENTRY_M = 10;
const EXIT_M = 12;
const MIN_LENGTH_M = 44;
const LENGTH_RANGE_M = 16;
const WIDTH_M = 3.5;

const byRoad = new Map<Road, Map<object, RoadPocket>>();
const ownerRoad = new WeakMap<object, Road>();
let revision = 0;

function hash01(value: number): number {
  let h = Math.imul(Math.round(value * 2) | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Привязывает профиль к одной остановке; повторный вызов переносит её карман. */
export function setRoadPocket(owner: object, road: Road, center: number, side: Side = 1): void {
  const previous = ownerRoad.get(owner);
  if (previous) {
    const old = byRoad.get(previous);
    old?.delete(owner);
    if (old?.size === 0) byRoad.delete(previous);
  }
  const length = MIN_LENGTH_M + hash01(center + (side < 0 ? 7919 : 0)) * LENGTH_RANGE_M;
  const pocket: RoadPocket = {
    owner,
    start: center - length * 0.5,
    end: center + length * 0.5,
    width: WIDTH_M,
    entry: ENTRY_M,
    exit: EXIT_M,
    side,
  };
  let list = byRoad.get(road);
  if (!list) {
    list = new Map();
    byRoad.set(road, list);
  }
  list.set(owner, pocket);
  ownerRoad.set(owner, road);
  revision++;
}

/** Удаляет привязку, если остановка больше не использует карман. */
export function clearRoadPocket(owner: object): void {
  const road = ownerRoad.get(owner);
  if (!road) return;
  const list = byRoad.get(road);
  list?.delete(owner);
  if (list?.size === 0) byRoad.delete(road);
  ownerRoad.delete(owner);
  revision++;
}

/** Изменяется при посадке/переносе POI и заставляет дорожные чанки пересобраться. */
export function roadPocketRevision(): number {
  return revision;
}

/** Ширина дополнительного асфальта в точке дороги. */
export function pocketWidthAt(road: Road, s: number, side: Side): number {
  let width = 0;
  for (const pocket of byRoad.get(road)?.values() ?? []) {
    if (pocket.side === side && s >= pocket.start && s <= pocket.end) {
      width = Math.max(width, pocketWidthAtS(s, pocket));
    }
  }
  return width;
}

/** Поперечная координата центра кармана у POI. */
export function pocketCenterLat(road: Road, s: number, side: Side): number {
  const sec = road.section(s);
  const edge = side < 0 ? sec.left : sec.right;
  return edge + side * pocketWidthAt(road, s, side) * 0.5;
}

/** Карманы — геометрия, принадлежащая конкретным POI-остановкам. */
import { type PocketProfile, pocketWidthAtS } from '../engine/road/pocketProfile.js';
import type { Road } from '../engine/road/road.js';
import { onLifecycle } from '../lifecycle.js';

type Side = -1 | 1;
interface RoadPocket extends PocketProfile {
  side: Side;
}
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

/** Полная очистка всех карманов (на старте нового заезда). */
function clearAllRoadPockets(): void {
  if (byRoad.size === 0) return;
  for (const list of byRoad.values()) {
    for (const owner of list.keys()) ownerRoad.delete(owner);
  }
  byRoad.clear();
  revision++;
}

onLifecycle('beforeRunStart', clearAllRoadPockets, 'pockets:clear');

/** Удаляет карман остановки с прежней дороги (при снятии/сбросе POI). */
export function clearRoadPocket(owner: object): void {
  const previous = ownerRoad.get(owner);
  if (!previous) return;
  const old = byRoad.get(previous);
  old?.delete(owner);
  if (old?.size === 0) byRoad.delete(previous);
  ownerRoad.delete(owner);
  revision++;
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

/** Подпись только тех карманов, которые пересекают конкретный чанк дороги. */
export function roadPocketSignature(road: Road, from: number, to: number): string {
  const list = byRoad.get(road);
  if (!list || list.size === 0) return '';
  const parts: string[] = [];
  for (const pocket of list.values()) {
    if (pocket.end >= from && pocket.start <= to) {
      parts.push(`${pocket.start.toFixed(2)}:${pocket.end.toFixed(2)}:${pocket.width}:${pocket.side}`);
    }
  }
  if (parts.length === 0) return '';
  parts.sort();
  return parts.join(';');
}

/** Изменяется при посадке/переносе POI и запускает проверку подписей чанков. */
export function roadPocketRevision(): number {
  return revision;
}

/** Быстрая проверка без аллокаций: есть ли карман на стороне `side` в пределах `±marginM` от `s`. */
export function hasPocketNear(road: Road, s: number, side: Side, marginM: number): boolean {
  const list = byRoad.get(road);
  if (!list || list.size === 0) return false;
  const minS = s - marginM;
  const maxS = s + marginM;
  for (const pocket of list.values()) {
    if (pocket.side === side && pocket.end >= minS && pocket.start <= maxS) return true;
  }
  return false;
}

/** Ширина дополнительного асфальта в точке дороги. На вантовом мосту всегда 0. */
export function pocketWidthAt(road: Road, s: number, side: Side): number {
  const list = byRoad.get(road);
  if (!list || list.size === 0) return 0;
  if (road.bridgeWeight(s) > 0) return 0;
  let width = 0;
  for (const pocket of list.values()) {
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

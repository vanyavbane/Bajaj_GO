/* =========================================================================
 * ДОРОГИ: ЯКОРЬ — ТОЧКА НА ДОРОГЕ, А НЕ НА МАРШРУТЕ
 * -------------------------------------------------------------------------
 * Трамплин, эстакада, остановка стоят на дороге: {roadId, s, lat}. Маршрут
 * байка может уйти на съезд — якорь остаётся на своей дороге, объект не
 * перескакивает. Для игры (наехал ли байк, въехал ли в остановку) нужен
 * одометр: anchorOdo даёт его, пока точка лежит на маршруте, иначе null —
 * объект виден, но для байка недосягаем.
 * ========================================================================= */
import type * as THREE from 'three';
import type { Road } from '../engine/road/road.js';
import { placeOnNetwork } from '../road.js';
import { getRenderFocus } from '../render/focus.js';
import { locate, odoOf } from './geometry.js';
import { world } from './world.js';

export interface RoadAnchor {
  roadId: string;
  s: number;
  lat: number;
}

/** Якорь в точке маршрута: одометр и lat в кадре дороги маршрута там. */
export function anchorAt(odo: number, lat = 0): RoadAnchor {
  const at = locate(odo);
  return { roadId: at.road.id, s: at.s, lat };
}

/** Дорога якоря, если её ещё не выбросили из сети. */
export function anchorRoad(a: RoadAnchor | null | undefined): Road | null {
  return a && world.net && world.net.has(a.roadId) ? world.net.get(a.roadId) : null;
}

/** Одометр якоря, если его дорога в этом месте на маршруте. Иначе null. */
export function anchorOdo(a: RoadAnchor | null | undefined): number | null {
  if (!a || !anchorRoad(a)) return null;
  return odoOf(a.roadId, a.s);
}

/** Мировая точка якоря (с lat). null — дорогу выбросили. */
export function anchorPoint(a: RoadAnchor | null | undefined) {
  const road = anchorRoad(a);
  return road && a ? road.embed(a.s, a.lat) : null;
}

/** Ставит объект на якорь: нос вдоль дороги, тангаж по уклону. */
export function placeAtAnchor(obj: THREE.Object3D, a: RoadAnchor | null | undefined, height = 0, yaw = 0): boolean {
  const road = anchorRoad(a);
  if (!road || !a) return false;
  placeOnNetwork(obj, road, a.s, a.lat, height, yaw);
  return true;
}

/** Объект на дороге вне маршрута дальше этого от байка ушёл из вида, метры. */
const STRANDED_M = 450;

/**
 * Где объект на якоре для фокуса (райдера в ДТП или байка): одометр (null — его дорога
 * вне маршрута) и пора ли его убрать — остался позади дальше `behindM` или вне видимости.
 */
export function trackAnchor(a: RoadAnchor, behindM: number): { odo: number | null; stale: boolean } {
  const focus = getRenderFocus();
  const odo = anchorOdo(a);
  if (odo != null) return { odo, stale: odo < focus.s - behindM };
  const p = anchorPoint(a);
  return { odo, stale: !p || Math.hypot(p.x - focus.x, p.z - focus.z) > STRANDED_M };
}

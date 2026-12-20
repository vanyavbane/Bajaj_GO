/* =========================================================================
 * ДОРОГИ: СВОБОДНОЕ МЕСТО И ДОРОГИ ВНЕ МАРШРУТА
 * -------------------------------------------------------------------------
 * Декор, откосы и насыпи не ложатся на чужой асфальт: у съезда рядом
 * шоссе A, у въезда — B. clear() проверяет точку мира по всем дорогам сети,
 * freeBeyond() меряет зазор за кромкой до чужого асфальта, offRoute() —
 * куски дорог, которых нет на маршруте: там рождается трафик вне маршрута.
 * Место у дороги для декора — js/decor/place.ts.
 * ========================================================================= */
import type { Road } from '../engine/road/road.js';
import { world } from './world.js';

export interface RoadBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface OffRoutePiece {
  road: Road;
  from: number;
  to: number;
}

/** Потолок поиска свободного места за кромкой: дальше чужой асфальт не проверяем. */
export const FREE_OPEN_M = 95;

/** Габарит дороги в плане, с запасом на ширину. Чтобы не проецировать точку на далёкие дороги. */
const boxes = new WeakMap<Road, RoadBounds>();

export function roadBounds(road: Road): RoadBounds {
  let box = boxes.get(road);
  if (box) return box;
  box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (let s = 0; s <= road.length; s += 10) {
    const p = road.pose(s);
    box.minX = Math.min(box.minX, p.x);
    box.maxX = Math.max(box.maxX, p.x);
    box.minZ = Math.min(box.minZ, p.z);
    box.maxZ = Math.max(box.maxZ, p.z);
  }
  boxes.set(road, box);
  return box;
}

/**
 * Точка мира не лежит на асфальте ни одной дороги сети, кроме `except`.
 * `margin` — запас от кромки, метры.
 */
export function clear(x: number, z: number, margin = 1, except: Road | null = null): boolean {
  if (!world.net) return true;
  for (const road of world.net.all()) {
    if (road === except) continue;
    const box = roadBounds(road);
    const pad = 40 + margin;
    if (x < box.minX - pad || x > box.maxX + pad || z < box.minZ - pad || z > box.maxZ + pad) continue;
    // Шире самого широкого сечения (МКАД с полосой торможения) асфальт не бывает.
    const hit = road.path.nearest(x, z, 30 + margin);
    if (!hit || hit.s <= 0 || hit.s >= road.length) continue;
    const span = road.drivable();
    if (hit.s < span.from || hit.s > span.to) continue;
    const sec = road.section(hit.s);
    if (hit.lat > sec.left - margin && hit.lat < sec.right + margin) return false;
  }
  return true;
}

/**
 * Свободное расстояние в метрах за кромкой `edge` в сторону `side` до чужого асфальта.
 * Возвращает `FREE_OPEN_M`, если до этого предела чужой дороги нет.
 */
export function freeBeyond(road: Road, s: number, side: number, edge: number, maxDist = FREE_OPEN_M): number {
  const sign = side < 0 ? -1 : 1;
  const pose = road.pose(s);
  const bx = pose.x + pose.rx * edge;
  const bz = pose.z + pose.rz * edge;
  const dx = pose.rx * sign;
  const dz = pose.rz * sign;

  let prev = 0;
  for (let d = 2; d <= maxDist; d += 2) {
    if (!clear(bx + dx * d, bz + dz * d, 0.5, road)) {
      let lo = prev;
      let hi = d;
      for (let i = 0; i < 5; i++) {
        const mid = (lo + hi) * 0.5;
        if (clear(bx + dx * mid, bz + dz * mid, 0.5, road)) lo = mid;
        else hi = mid;
      }
      return lo;
    }
    prev = d;
  }
  return maxDist;
}

/**
 * Куски дорог сети, которых нет на маршруте байка (с прогнозом впереди):
 * там трафик рождает машины, видимые со съезда или с моста.
 */
export function offRoute(): OffRoutePiece[] {
  if (!world.net) return [];
  const legs = world.route.all();
  const out: OffRoutePiece[] = [];
  for (const road of world.net.all()) {
    const span = road.drivable();
    // Вырезаем из дороги куски, по которым идёт маршрут.
    let pieces = [{ from: span.from, to: span.to }];
    for (const leg of legs) {
      if (leg.road !== road) continue;
      const a = leg.sFrom;
      const b = leg.sFrom + (leg.odoTo - leg.odoFrom);
      pieces = pieces.flatMap((p) => {
        const res: Array<{ from: number; to: number }> = [];
        if (a > p.from) res.push({ from: p.from, to: Math.min(p.to, a) });
        if (b < p.to) res.push({ from: Math.max(p.from, b), to: p.to });
        return res.filter((r) => r.to - r.from > 1);
      });
    }
    for (const piece of pieces) out.push({ road, from: piece.from, to: piece.to });
  }
  return out;
}

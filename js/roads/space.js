/* =========================================================================
 * ДОРОГИ: СВОБОДНОЕ МЕСТО И ДОРОГИ ВНЕ МАРШРУТА
 * -------------------------------------------------------------------------
 * Декор, откосы и насыпи не ложатся на чужой асфальт: у съезда рядом
 * шоссе A, у въезда — B. clear() проверяет точку мира по всем дорогам сети,
 * freeSide() и flank() — сбоку от маршрута. offRoute() — куски дорог,
 * которых нет на маршруте: их рисуют отдельно.
 * ========================================================================= */
import { edge } from './geometry.js';
import { nearJunction } from './junctions.js';
import { world } from './world.js';

/** Габарит дороги в плане, с запасом на ширину. Чтобы не проецировать точку на далёкие дороги. */
const boxes = new WeakMap();
function boxOf(road) {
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
export function clear(x, z, margin = 1, except = null) {
  for (const road of world.net.all()) {
    if (road === except) continue;
    const box = boxOf(road);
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
 * Дальше этого зазора чужой асфальт не ищется.
 * Вернувшиеся 95 м значат «препятствия нет», а не стену на 95-м метре.
 */
export const FREE_OPEN = 95;

/** Кэш свободного места сбоку: по сетке 2 м одометра, сбрасывается со сменой маршрута. */
const freeCache = new Map();
let freeVersion = -1;

/**
 * Сколько метров за кромкой дороги маршрута свободно до чужого асфальта, не больше `max`.
 * Откос и декор не ложатся на соседнюю дорогу: у съезда рядом шоссе A, у въезда — B.
 * Значение FREE_OPEN — поиск остановился, дороги в этом окне нет.
 */
export function freeSide(s, side, max = FREE_OPEN) {
  if (freeVersion !== world.version) {
    freeCache.clear();
    freeVersion = world.version;
  }
  const sign = side < 0 ? -1 : 1;
  const grid = Math.round(s / 2) * 2;
  const key = grid * 2 + (sign > 0 ? 1 : 0);
  const hit = freeCache.get(key);
  if (hit != null) return Math.min(hit, max);
  let free = FREE_OPEN;
  if (nearJunction(grid, 260)) {
    const at = world.route.at(grid);
    const e = edge(grid, sign);
    for (let d = 1; d <= FREE_OPEN; d += 3) {
      const p = at.road.embed(at.s, e + sign * d);
      if (!clear(p.x, p.z, 0.5, at.road)) {
        free = Math.max(0, d - 2);
        break;
      }
    }
  }
  if (freeCache.size > 4000) freeCache.clear();
  freeCache.set(key, free);
  return Math.min(free, max);
}

/**
 * Точка сбоку от дороги маршрута на `depth` метров за кромкой.
 * Null, если она легла на асфальт другой дороги: у съезда рядом шоссе A, у въезда — B.
 */
export function flank(s, side, depth) {
  const sign = side < 0 ? -1 : 1;
  const e = edge(s, sign);
  const lat = e + sign * Math.max(0, Number.isFinite(depth) ? depth : 0);
  const hit = world.route.at(s);
  const p = hit.road.embed(hit.s, lat);
  if (!clear(p.x, p.z, 1.5, hit.road)) return null;
  return { edge: e, lat };
}

/** Куски дорог, которых нет на маршруте: их рисуют отдельно. */
/**
 * Куски дорог, которых не рисует лента маршрута.
 * `drawn` — окно одометра, которое лента рисует на самом деле ({from, to}).
 * Без окна вырезается весь маршрут, вместе с прогнозом впереди: так спрашивает
 * трафик, которому нужны только дороги вне маршрута. Отрисовке окно обязательно:
 * последний участок маршрута тянется до Infinity, а лента — 350 м, и без окна
 * дорогу дальше ленты (шоссе B из полосы торможения) не рисовал никто.
 */
export function offRoute(drawn = null) {
  const legs = world.route.all();
  const out = [];
  for (const road of world.net.all()) {
    const span = road.drivable();
    // Вырезаем из дороги куски, которые уже рисует маршрут.
    let pieces = [{ from: span.from, to: span.to }];
    for (const leg of legs) {
      if (leg.road !== road) continue;
      const odoFrom = drawn ? Math.max(leg.odoFrom, drawn.from) : leg.odoFrom;
      const odoTo = drawn ? Math.min(leg.odoTo, drawn.to) : leg.odoTo;
      if (!(odoTo > odoFrom)) continue;
      const a = leg.sFrom + (odoFrom - leg.odoFrom);
      const b = leg.sFrom + (odoTo - leg.odoFrom);
      pieces = pieces.flatMap((p) => {
        const res = [];
        if (a > p.from) res.push({ from: p.from, to: Math.min(p.to, a) });
        if (b < p.to) res.push({ from: Math.max(p.from, b), to: p.to });
        return res.filter((r) => r.to - r.from > 1);
      });
    }
    for (const piece of pieces) out.push({ road, from: piece.from, to: piece.to });
  }
  return out;
}

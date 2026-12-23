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
import type { PathHit } from '../engine/road/path.js';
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
/** Шире самого широкого сечения (МКАД с полосой торможения) асфальт не бывает: метры от оси. */
const ASPHALT_HALF_MAX_M = 30;
/** Шаг луча freeBeyond, метры. */
const RAY_STEP_M = 2;

/** Отрезок дороги: габарит в плане по оси и сколько узлов дороги рядом с ним. */
export interface RoadSlab {
  box: RoadBounds;
  links: number;
}

/** Длина отрезка, метры. Кратна куску полотна: кусок лежит в одном отрезке. */
const SLAB_M = 200;
/** Узел ближе этого меняет вид отрезка: разметку, откос, место под дома. */
const LINK_REACH_M = 300;

interface RoadPlanView {
  /** Состояние дороги, для которого посчитано: концы и число узлов. */
  from: number;
  to: number;
  links: number;
  box: RoadBounds;
  /** По номеру отрезка: floor(s / SLAB_M). */
  slabs: Map<number, RoadSlab>;
}

const views = new WeakMap<Road, RoadPlanView>();

/** Габарит оси дороги на отрезке [from, to]. */
export function boundsOf(road: Road, from: number, to: number): RoadBounds {
  const box: RoadBounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (let s = from; ; s = Math.min(to, s + 10)) {
    const p = road.pose(s);
    box.minX = Math.min(box.minX, p.x);
    box.maxX = Math.max(box.maxX, p.x);
    box.minZ = Math.min(box.minZ, p.z);
    box.maxZ = Math.max(box.maxZ, p.z);
    if (s >= to) return box;
  }
}

/** Габариты дороги, целиком и по отрезкам. Пересчитываются, когда дорога выросла, укоротилась или сменила узлы. */
function viewOf(road: Road): RoadPlanView {
  const known = views.get(road);
  const links = road.junctions.length;
  if (known && known.from === road.from && known.to === road.to && known.links === links) return known;
  const spans = road.junctions.map((j) => j.spanOn(road));
  const slabs = new Map<number, RoadSlab>();
  for (let k = Math.floor(road.from / SLAB_M); k * SLAB_M < road.to; k++) {
    const from = Math.max(road.from, k * SLAB_M);
    const to = Math.min(road.to, (k + 1) * SLAB_M);
    const beside = spans.filter((j) => j.from < to + LINK_REACH_M && j.to > from - LINK_REACH_M).length;
    slabs.set(k, { box: boundsOf(road, from, to), links: beside });
  }
  const view = { from: road.from, to: road.to, links, box: boundsOf(road, road.from, road.to), slabs };
  views.set(road, view);
  return view;
}

/** Габариты ближе `pad` метров друг к другу. */
function near(a: RoadBounds, b: RoadBounds, pad: number): boolean {
  return !(a.maxX + pad < b.minX || b.maxX + pad < a.minX || a.maxZ + pad < b.minZ || b.maxZ + pad < a.minZ);
}

/** Отрезок дороги, в котором лежит s. */
export function slabAt(road: Road, s: number): RoadSlab | undefined {
  return viewOf(road).slabs.get(Math.floor(s / SLAB_M));
}

/** Отрезки дороги ближе `pad` метров к габариту `box`. */
export function slabsNear(road: Road, box: RoadBounds, pad: number): RoadSlab[] {
  const view = viewOf(road);
  return near(view.box, box, pad) ? [...view.slabs.values()].filter((slab) => near(slab.box, box, pad)) : [];
}

/**
 * Точка мира не лежит на асфальте ни одной дороги сети, кроме `except`.
 * `margin` — запас от кромки, метры.
 */
export function clear(x: number, z: number, margin = 1, except: Road | null = null): boolean {
  return clearance(roadsNear({ minX: x, maxX: x, minZ: z, maxZ: z }, margin, except), x, z, margin) != null;
}

/** Дороги сети, кроме `except`, чей асфальт с запасом `margin` может задеть габарит `box`. */
function roadsNear(box: RoadBounds, margin: number, except: Road | null): Road[] {
  if (!world.net) return [];
  return world.net.all().filter((road) => road !== except && slabsNear(road, box, 40 + margin).length > 0);
}

/** Точка с ответом nearest() лежит на асфальте дороги. */
function onAsphalt(road: Road, hit: PathHit, margin: number): boolean {
  if (hit.s <= road.from || hit.s >= road.to) return false;
  const span = road.drivable();
  if (hit.s < span.from || hit.s > span.to) return false;
  const sec = road.section(hit.s);
  return hit.lat > sec.left - margin && hit.lat < sec.right + margin;
}

/**
 * Сколько метров от точки до ближайшего асфальта `roads` заведомо свободно. Меньше нуля —
 * асфальт может быть рядом, null — точка уже на нём. Дальше `reach` дороги не ищутся.
 */
function clearance(roads: readonly Road[], x: number, z: number, margin: number, reach = 0): number | null {
  let room = Infinity;
  for (const road of roads) {
    const hit = road.path.nearest(x, z, ASPHALT_HALF_MAX_M + margin + reach);
    if (!hit) continue;
    if (onAsphalt(road, hit, margin)) return null;
    room = Math.min(room, hit.dist - ASPHALT_HALF_MAX_M - margin);
  }
  return room;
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

  // Чужие дороги ищем один раз на весь луч: обычно рядом их нет, и шагать незачем.
  const [ex, ez] = [bx + dx * maxDist, bz + dz * maxDist];
  const ray = { minX: Math.min(bx, ex), maxX: Math.max(bx, ex), minZ: Math.min(bz, ez), maxZ: Math.max(bz, ez) };
  const others = roadsNear(ray, 0.5, road);
  if (others.length === 0) return maxDist;
  const at = (d: number, reach = 0) => clearance(others, bx + dx * d, bz + dz * d, 0.5, reach);

  for (let d = RAY_STEP_M; d <= maxDist; ) {
    const room = at(d, maxDist - d);
    if (room == null) {
      let lo = d - RAY_STEP_M;
      let hi = d;
      for (let i = 0; i < 5; i++) {
        const mid = (lo + hi) * 0.5;
        if (at(mid) != null) lo = mid;
        else hi = mid;
      }
      return lo;
    }
    // Ближайшие `room` метров луча свободны: проверять их незачем.
    d += RAY_STEP_M * (1 + Math.floor(Math.max(0, room) / RAY_STEP_M));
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

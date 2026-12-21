/**
 * Не легла ли одна дорога поперёк другой. Две дороги могут занимать одно место
 * только в своём узле: съезд рядом с шоссе, мост. Мимо узла это перекрёсток двух
 * дорог на одной высоте, которого никто не строил.
 */

import type { Road, Span } from './road.ts';

/** Шаг проверки вдоль дороги. Уже самой узкой дороги, поэтому пересечение не проскочить. */
const STEP_M = 6;
/** Дальше оси дорог с любыми полосами не задевают друг друга. */
const REACH_M = 45;
/** Асфальт ниже моста: по высоте дороги разошлись. */
const CLEAR_Y_M = 5;

/** Кромки касаются, если зашли друг на друга не больше этого. */
const TOUCH_M = 0.5;
/** Запас вокруг узла: у носа клина съезд ещё не отошёл от шоссе. */
const JUNCTION_PAD_M = 30;

/** Асфальт `a` в точке s лежит на асфальте `b`, и это не их общий узел. */
function overlapsAt(a: Road, s: number, b: Road): boolean {
  const p = a.pose(s);
  const hit = b.path.nearest(p.x, p.z, REACH_M);
  if (!hit || Math.abs(p.y - b.path.y(hit.s)) >= CLEAR_Y_M) return false;
  const other = b.visualSpan();
  if (hit.s <= other.from || hit.s >= other.to) return false;
  const sa = a.section(s);
  const sb = b.section(hit.s);
  // Сторона `b`, с которой лежит `a`: вдоль разгонной полосы съезд касается кромки, но не заходит на неё.
  const edge = hit.lat > 0 ? sb.right : -sb.left;
  if (hit.dist >= Math.max(-sa.left, sa.right) + edge - TOUCH_M) return false;
  return !a.junctions.some((j) => {
    if (!j.roads().includes(b)) return false;
    const { from, to } = j.spanOn(a);
    return s > from - JUNCTION_PAD_M && s < to + JUNCTION_PAD_M;
  });
}

/** Первая точка `a`, где её асфальт лежит на асфальте `b` мимо их узла. null — не лежит. */
export function overlapS(a: Road, b: Road): number | null {
  if (a === b) return null;
  const { from, to } = a.visualSpan();
  for (let s = from; s <= to; s += STEP_M) if (overlapsAt(a, s, b)) return s;
  return null;
}

/** Самый длинный кусок `road` вокруг точки `near`, который не лежит ни на одной из `others`. null — сама точка занята. */
export function freeSpan(road: Road, near: number, others: readonly Road[]): Span | null {
  const taken = (s: number) => others.some((other) => overlapsAt(road, s, other));
  if (taken(near)) return null;
  let from = near;
  let to = near;
  while (from > road.from && !taken(from - STEP_M)) from -= STEP_M;
  while (to < road.to && !taken(to + STEP_M)) to += STEP_M;
  return { from: Math.max(road.from, from), to: Math.min(road.to, to) };
}

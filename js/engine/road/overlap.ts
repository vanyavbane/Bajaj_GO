/**
 * Не легла ли одна дорога поперёк другой. Две дороги могут занимать одно место
 * только через узел: съезд рядом с шоссе, продолжение встык, мост. Без узла это
 * перекрёсток двух шоссе на одной высоте, которого никто не строил.
 */

import type { Road } from './road.ts';

/** Шаг проверки вдоль дороги. Уже самой узкой дороги, поэтому пересечение не проскочить. */
const STEP_M = 6;
/** Дальше оси дорог с любыми полосами не задевают друг друга. */
const REACH_M = 45;
/** Асфальт ниже моста: по высоте дороги разошлись. */
const CLEAR_Y_M = 5;

/** Первая точка `a`, где её асфальт лежит на асфальте `b`. null — не лежит или дороги связаны узлом. */
export function overlapS(a: Road, b: Road): number | null {
  if (a === b || a.junctions.some((j) => j.roads().includes(b))) return null;
  const span = a.visualSpan();
  const other = b.visualSpan();
  for (let s = span.from; s <= span.to; s += STEP_M) {
    const p = a.pose(s);
    const hit = b.path.nearest(p.x, p.z, REACH_M);
    if (!hit || hit.s <= other.from || hit.s >= other.to) continue;
    const sa = a.section(s);
    const sb = b.section(hit.s);
    const reach = Math.max(-sa.left, sa.right) + Math.max(-sb.left, sb.right);
    if (hit.dist < reach && Math.abs(p.y - b.path.y(hit.s)) < CLEAR_Y_M) return s;
  }
  return null;
}

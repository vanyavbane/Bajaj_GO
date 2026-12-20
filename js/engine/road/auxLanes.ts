/**
 * Вспомогательные полосы: то, что узел съезда надевает на шоссе.
 * Полоса торможения перед съездом (decel) и разгонная после въезда (accel).
 *
 * Полоса лежит справа от хода на отрезке [from, to] шоссе. Её ось — проекция оси
 * съезда на шоссе (её считает узел, rampLink.ts), ширина раскрывается из нуля
 * на клине. Между ходом и уже отошедшей полосой — залитый асфальтом зазор клина.
 * Сечение шоссе (Road.section) спрашивает отсюда, где кромка и где полоса.
 */

import type { Section } from './road.ts';

export const RAMP_LANE_WIDTH = 4.75;
export const RAMP_SPEED = 60;

/**
 * Вспомогательная полоса слева или справа на отрезке [from, to] дороги-хозяина.
 * `center(s)` — смещение оси полосы, `open(s)` — доля ширины (клин растёт из нуля).
 */
export interface AuxLane {
  kind: 'decel' | 'accel';
  /** +1 — справа от основного хода, −1 — слева. */
  side: 1 | -1;
  /** Число полос вспомогательной ветки (1 — съезд, 2 — Y-развилка). */
  lanes: number;
  from: number;
  to: number;
  width: number;
  speed: number;
  center(s: number): number;
  open(s: number): number;
}

/** Раскрытая часть полосы в точке. `edge` — ближняя к ней кромка основного хода. */
export interface AuxSpan {
  edge: number;
  left: number;
  right: number;
}

/** Зазор клина между основным ходом и полосой торможения, если он уже открылся. */
export function goreOf(sec: Section): { from: number; to: number } | null {
  const decels = sec.lanes.filter((lane) => lane.aux === 'decel');
  if (decels.length === 0) return null;
  const first = decels[0]!;
  if (first.side === 'left') {
    const rightmost = Math.max(...decels.map((l) => l.offset));
    const inner = rightmost + RAMP_LANE_WIDTH * 0.5;
    return sec.coreLeft - inner > 0.25 ? { from: inner, to: sec.coreLeft } : null;
  }
  const leftmost = Math.min(...decels.map((l) => l.offset));
  const inner = leftmost - RAMP_LANE_WIDTH * 0.5;
  return inner - sec.coreRight > 0.25 ? { from: sec.coreRight, to: inner } : null;
}

/** Полосы одной дороги. */
export class AuxLanes {
  private readonly lanes: AuxLane[] = [];

  add(aux: AuxLane, roadId: string): void {
    if (!(aux.to > aux.from)) throw new Error(`Дорога ${roadId}: пустая вспомогательная полоса`);
    this.lanes.push(aux);
  }

  at(s: number): AuxLane | null {
    for (const aux of this.lanes) if (s >= aux.from && s <= aux.to) return aux;
    return null;
  }

  /** Полоса, которую отрезок (prevS, s) задевает. */
  crossing(prevS: number, s: number): AuxLane | null {
    let best: AuxLane | null = null;
    for (const aux of this.lanes) {
      if (aux.to <= prevS || aux.from >= s) continue;
      if (!best || aux.from < best.from) best = aux;
    }
    return best;
  }

  /** Раскрытая часть полосы в точке s при кромке хода `edge`. */
  static span(aux: AuxLane, edge: number, s: number): AuxSpan {
    const open = Math.min(1, Math.max(0, aux.open(s)));
    if (aux.side === -1) {
      const inner = aux.center(s) + aux.width * 0.5;
      const outer = inner - aux.width * open;
      const right = Math.min(edge, inner);
      return { edge, left: Math.min(right, outer), right };
    }
    const inner = aux.center(s) - aux.width * 0.5;
    const outer = inner + aux.width * open;
    const left = Math.max(edge, inner);
    return { edge, left, right: Math.max(left, outer) };
  }

  /**
   * Куда сдвигается lat за шаг prevS → s, пока полоса раскрывается и уходит вбок.
   * Доля внутри полосы сохраняется; внутри основного хода lat не меняется.
   * В зазоре клина ближняя сторона забирает себе. Скачка нет.
   */
  follow(prevS: number, s: number, lat: number, coreEdge: (s: number, side: 1 | -1) => number): number {
    if (!(s > prevS)) return lat;
    const aux = this.crossing(prevS, s);
    if (!aux) return lat;
    const from = Math.max(prevS, aux.from);
    const to = Math.min(s, aux.to);
    if (!(to > from)) return lat;
    const a = AuxLanes.span(aux, coreEdge(from, aux.side), from);
    const b = AuxLanes.span(aux, coreEdge(to, aux.side), to);
    const width = a.right - a.left;
    if (aux.side === -1) {
      if (width > 0.2 && lat < a.right && b.right > b.left) {
        return b.right - (a.right - lat) * ((b.right - b.left) / width);
      }
      if (aux.kind !== 'decel' || lat >= a.edge || !(a.edge - a.right > 0.2)) return lat;
      const growth = Math.max(0, (b.edge - b.right) - (a.edge - a.right));
      const mid = (a.edge + a.right) * 0.5;
      if (lat > mid) return Math.min(b.edge, lat + growth);
      const rightOfLane = Math.max(0, lat - a.right - growth);
      return b.right + rightOfLane;
    }
    if (width > 0.2 && lat > a.left && b.right > b.left) {
      return b.left + (lat - a.left) * ((b.right - b.left) / width);
    }
    if (aux.kind !== 'decel' || lat <= a.edge || !(a.left > a.edge + 0.2)) return lat;
    const growth = Math.max(0, (b.left - b.edge) - (a.left - a.edge));
    const mid = (a.edge + a.left) * 0.5;
    if (lat < mid) return Math.max(b.edge, lat - growth);
    const leftOfLane = Math.max(0, a.left - lat - growth);
    return b.left - leftOfLane;
  }
}

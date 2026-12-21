/**
 * Вспомогательные полосы: то, что узел съезда надевает на шоссе.
 * Полоса торможения перед съездом (decel) и разгонная после въезда (accel).
 *
 * Полоса всегда лежит справа от хода: слева от попутных встречка. Она занимает отрезок [from, to] шоссе. Её кромки — проекции кромок
 * съезда на шоссе (их считает узел, rampLink.ts), ширина раскрывается из нуля
 * на клине. Между ходом и уже отошедшей полосой — залитый асфальтом зазор клина.
 * Сечение шоссе (Road.section) спрашивает отсюда, где кромка и где полоса.
 */

import type { Section } from './road.ts';

export const RAMP_LANE_WIDTH = 4.75;
export const RAMP_SPEED = 60;

/**
 * Вспомогательная полоса справа на отрезке [from, to] дороги-хозяина.
 * `inner(s)` и `outer(s)` — ближняя к ходу и дальняя кромка полной полосы, `open(s)` — доля ширины (клин растёт из нуля).
 */
export interface AuxLane {
  kind: 'decel' | 'accel';
  /** Число полос вспомогательной ветки (1 — съезд, 2 — Y-развилка). */
  lanes: number;
  from: number;
  to: number;
  speed: number;
  inner(s: number): number;
  outer(s: number): number;
  open(s: number): number;
}

/** Раскрытая часть полосы в точке. `edge` — правая кромка основного хода. */
export interface AuxSpan {
  edge: number;
  left: number;
  right: number;
}

/** Зазор клина между основным ходом и полосой торможения, если он уже открылся. */
export function goreOf(sec: Section): { from: number; to: number } | null {
  // Полосы идут слева направо: первая — ближняя к ходу.
  const first = sec.lanes.find((lane) => lane.aux === 'decel');
  if (!first) return null;
  const inner = first.offset - RAMP_LANE_WIDTH * 0.5;
  return inner - sec.coreRight > 0.25 ? { from: sec.coreRight, to: inner } : null;
}

/** Полосы одной дороги. */
export class AuxLanes {
  private lanes: AuxLane[] = [];

  add(aux: AuxLane, roadId: string): void {
    if (!(aux.to > aux.from)) throw new Error(`Дорога ${roadId}: пустая вспомогательная полоса`);
    this.lanes.push(aux);
  }

  /** Забывает полосы вне отрезка [from, to]: дорогу обрезали. */
  trim(from: number, to: number): void {
    this.lanes = this.lanes.filter((aux) => aux.to >= from && aux.from <= to);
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
    const inner = aux.inner(s);
    const outer = inner + (aux.outer(s) - inner) * open;
    const left = Math.max(edge, inner);
    return { edge, left, right: Math.max(left, outer) };
  }

  /**
   * Куда сдвигается lat за шаг prevS → s, пока полоса раскрывается и уходит вбок.
   * Доля внутри полосы сохраняется; внутри основного хода lat не меняется.
   * В зазоре клина ближняя сторона забирает себе. Скачка нет.
   */
  follow(prevS: number, s: number, lat: number, coreRight: (s: number) => number): number {
    if (!(s > prevS)) return lat;
    const aux = this.crossing(prevS, s);
    if (!aux) return lat;
    const from = Math.max(prevS, aux.from);
    const to = Math.min(s, aux.to);
    if (!(to > from)) return lat;
    const a = AuxLanes.span(aux, coreRight(from), from);
    const b = AuxLanes.span(aux, coreRight(to), to);
    const width = a.right - a.left;
    if (width > 0.2 && lat > a.left && b.right > b.left) {
      return b.left + (lat - a.left) * ((b.right - b.left) / width);
    }
    if (aux.kind !== 'decel' || lat <= a.edge || !(a.left > a.edge + 0.2)) return lat;
    const growth = Math.max(0, b.left - b.edge - (a.left - a.edge));
    const mid = (a.edge + a.left) * 0.5;
    if (lat < mid) return Math.max(b.edge, lat - growth);
    const leftOfLane = Math.max(0, a.left - lat - growth);
    return b.left - leftOfLane;
  }
}

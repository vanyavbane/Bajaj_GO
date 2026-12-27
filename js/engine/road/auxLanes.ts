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
/** Безопасный отступ от кромки асфальта (чуть глубже EDGE_MARGIN_M = 0.75): байк выходит из узла без скребка. */
const SAFE_INSET_M = 0.9;
/** Ширина полосы вливания в правый ряд шоссе B при сужении разгонной полосы, м. */
const MERGE_INFLOW_BAND_M = 3.6;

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
    const left = Math.max(edge, inner);
    // Разгонная сходит к кромке хода, а не к своей ближней: та уже заехала на шоссе, и край сходился углом.
    const root = aux.kind === 'accel' ? left : inner;
    const outer = root + (aux.outer(s) - root) * open;
    return { edge, left, right: Math.max(left, outer) };
  }

  /**
   * Куда сдвигается lat за шаг prevS → s на вспомогательной полосе.
   * - На полосе торможения (decel): на раскрытии (taper) байк не утягивается вправо;
   *   когда полоса отходит вбок (peel), стоящий в ней едет параллельно ей, а оказавшийся
   *   в пограничной зоне островка плавно выводится на выбранную сторону до носа клина.
   * - На разгонной полосе (accel): на прямом участке байк свободен, а при сужении (merge)
   *   плавно вливается внутрь правой полосы B с запасом от кромки.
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

    if (aux.kind === 'decel') {
      const shift = b.left - a.left;
      // Пока полоса приклеена к основному ходу (taper / прямой участок) — не тянем байк вправо.
      if (shift <= 1e-6) return lat;
      const safeRoad = a.edge - SAFE_INSET_M;
      const safeRamp = a.left + SAFE_INSET_M;
      if (lat <= safeRoad) return lat;
      if (lat >= safeRamp) {
        const moved = lat + shift;
        return Math.min(b.right - SAFE_INSET_M, moved);
      }
      // Пограничная зона островка: плавно разводим к выбранной стороне к носу клина (aux.to).
      const mid = (a.edge + a.left) * 0.5;
      const frac = Math.min(1, (to - from) / Math.max(to - from, aux.to - from));
      const target = lat < mid ? b.edge - SAFE_INSET_M : b.left + SAFE_INSET_M;
      return lat + (target - lat) * frac;
    }

    // Разгонная полоса (accel): на сужении плавно вливаем байк внутрь правой полосы B.
    if (b.right >= a.right - 1e-6) return lat;
    const anchor = b.edge - MERGE_INFLOW_BAND_M;
    const capA = a.right - SAFE_INSET_M;
    const capB = b.right - SAFE_INSET_M;
    if (lat <= anchor || capA <= anchor + 0.1) return lat;
    return anchor + (lat - anchor) * ((capB - anchor) / (capA - anchor));
  }
}

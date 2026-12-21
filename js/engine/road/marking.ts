/**
 * Разметка дороги: что нарисовано на асфальте в точке. Один источник для всех,
 * кто рисует дорогу: кусок дороги (roadSurface/chunk.js) и разделитель МКАД.
 *
 * Всё выводится из сечения (Road.section), ничего «по биому»:
 *   - краевые линии у кромок асфальта, вместе с полосой торможения;
 *   - двойная сплошная на границе встречного и попутного хода;
 *   - штрих между полосами одного направления. На смене биома новая полоса
 *     раскрывается от кромки: штрих к ней появляется, когда она шире
 *     DIVIDER_MIN_M, и уходит так же, когда лишняя полоса сходит на нет;
 *   - штрих перед полосой торможения, пока она прилегает к ходу; когда открылся
 *     зазор клина — две сплошные по его краям (штриховку рисует полотно).
 *
 * Штрихи считаются по s самой дороги, а не по одометру: дорога выглядит
 * одинаково, едешь ли по ней или видишь её с моста, и на стыке маршрута
 * рисунок не прыгает.
 *
 * `key` у линии постоянный вдоль дороги: краевые, ось, «with1» — первый штрих
 * от оси в попутную сторону. Кто рисует линию лентой, склеивает её по ключу.
 */

import { goreOf } from './auxLanes.ts';
import type { Section } from './road.ts';

type MarkColor = 'white' | 'yellow';

interface Marking {
  key: string;
  /** Метры от оси дороги до середины линии. */
  lat: number;
  width: number;
  color: MarkColor;
  dash: boolean;
}

export interface Markings {
  lines: Marking[];
  /** Ось между направлениями (середина двойной сплошной), или null на односторонней. */
  axis: number | null;
  /** Зазор клина между ходом и полосой торможения, если он открылся. */
  gore: { from: number; to: number } | null;
}

/** Шаг рисунка штриха и длина штриха, метры вдоль дороги. */
export const DASH_PERIOD_M = 12;
export const DASH_LEN_M = 4;

const LINE_WIDTH_M = 0.15;
const AXIS_WIDTH_M = 0.13;
const GORE_WIDTH_M = 0.18;
/** Краевая линия отступает от кромки асфальта. */
const EDGE_INSET_M = 0.3;
/** Половина зазора двойной сплошной: от оси до середины каждой линии. */
const AXIS_HALF_GAP_M = 0.2;
/** Уже этого полоса только раскрывается у кромки: штриха к ней нет. */
export const DIVIDER_MIN_M = 1.2;
/** Асфальт уже этого — без краевых линий (схлопнутый конец полосы). */
const EDGE_MIN_ROAD_M = 0.7;

export function markingsOf(sec: Section): Markings {
  const lines: Marking[] = [];
  const width = sec.right - sec.left;
  if (width >= EDGE_MIN_ROAD_M) {
    const inset = Math.min(EDGE_INSET_M, width * 0.25);
    lines.push({ key: 'edgeL', lat: sec.left + inset, width: LINE_WIDTH_M, color: 'white', dash: false });
    lines.push({ key: 'edgeR', lat: sec.right - inset, width: LINE_WIDTH_M, color: 'white', dash: false });
  }
  let axis: number | null = null;
  const strips = sec.strips;
  for (let i = 1; i < strips.length; i++) {
    const a = strips[i - 1]!;
    const b = strips[i]!;
    const at = (a.right + b.left) * 0.5;
    if (a.direction !== b.direction) {
      axis = at;
      lines.push({ key: 'axisL', lat: at - AXIS_HALF_GAP_M, width: AXIS_WIDTH_M, color: 'yellow', dash: false });
      lines.push({ key: 'axisR', lat: at + AXIS_HALF_GAP_M, width: AXIS_WIDTH_M, color: 'yellow', dash: false });
      continue;
    }
    if (Math.min(a.right - a.left, b.right - b.left) < DIVIDER_MIN_M) continue;
    lines.push({
      key: `${a.direction}${Math.max(a.rank, b.rank)}`,
      lat: at,
      width: LINE_WIDTH_M,
      color: 'white',
      dash: true,
    });
  }
  const gore = goreOf(sec);
  if (gore) {
    lines.push({ key: 'goreA', lat: gore.from + 0.1, width: GORE_WIDTH_M, color: 'white', dash: false });
    lines.push({ key: 'goreB', lat: gore.to - 0.1, width: GORE_WIDTH_M, color: 'white', dash: false });
  } else {
    const auxLane = sec.lanes.find((lane) => lane.aux != null);
    if (auxLane) {
      const boundary = auxLane.side === 'left' ? sec.coreLeft : sec.coreRight;
      lines.push({ key: 'aux', lat: boundary, width: LINE_WIDTH_M, color: 'white', dash: true });
    }
  }
  // Внутренние штрихи для многополосной ветки (например, 2-полосная Y-развилка).
  const auxLanes = sec.lanes.filter((lane) => lane.aux != null);
  for (let i = 1; i < auxLanes.length; i++) {
    const a = auxLanes[i - 1]!;
    const b = auxLanes[i]!;
    if (b.offset - a.offset >= DIVIDER_MIN_M) {
      lines.push({ key: `aux${i}`, lat: (a.offset + b.offset) * 0.5, width: LINE_WIDTH_M, color: 'white', dash: true });
    }
  }
  return { lines, axis, gore };
}

/** Штрих лежит на этом s дороги. */
export function dashOn(s: number): boolean {
  const local = ((s % DASH_PERIOD_M) + DASH_PERIOD_M) % DASH_PERIOD_M;
  return local < DASH_LEN_M;
}

/** Середины штрихов, попадающие в [from, to] по s дороги. */
export function dashCenters(from: number, to: number): number[] {
  const out: number[] = [];
  const first = Math.ceil((from - DASH_LEN_M / 2) / DASH_PERIOD_M);
  for (let k = first; ; k++) {
    const c = k * DASH_PERIOD_M + DASH_LEN_M / 2;
    if (c > to) break;
    if (c >= from) out.push(c);
  }
  return out;
}

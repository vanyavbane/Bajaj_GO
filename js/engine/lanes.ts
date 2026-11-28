/**
 * Полосы одной дороги в одной точке.
 * Направление и сторона — свойства полосы, а не догадка по номеру:
 * на съезде единственная полоса едет вперёд, на шоссе левые встречные.
 * Сечение целиком (с кромками и вспомогательными полосами) собирает road.ts.
 */

/** Односторонняя — только попутные. Двусторонняя — есть встречные. */
export type RoadWay = 'one-way' | 'two-way';

/** По ходу дороги, в сторону роста s, или навстречу. */
export type LaneDirection = 'with' | 'against';

/** Сторона этой дороги. Лево — отрицательное смещение от её оси. */
export type LaneSide = 'left' | 'right';

export interface Lane {
  index: number;
  /** Метры от оси этой дороги. Лево отрицательное. */
  offset: number;
  speed: number;
  direction: LaneDirection;
  side: LaneSide;
}

/**
 * Полосы дороги слева направо.
 * Двусторонняя: левые `oncomingCount` полос едут навстречу, остальные по ходу.
 * Односторонняя: все по ходу, левая и правая стороны не пропадают.
 * Сторона — знак смещения. Ноль лежит на правой стороне.
 */
export function lanesOf(layout: {
  offsets?: readonly number[] | null;
  speeds?: readonly number[] | null;
  oncomingCount?: number;
  way?: RoadWay;
}): Lane[] {
  const offsets = layout.offsets ?? [];
  const speeds = layout.speeds ?? [];
  const way = layout.way === 'one-way' ? 'one-way' : 'two-way';
  const against = way === 'one-way' ? 0 : Math.max(0, layout.oncomingCount ?? 0);
  const lanes: Lane[] = [];
  for (let index = 0; index < offsets.length; index++) {
    const offset = offsets[index];
    const speed = speeds[index];
    if (typeof offset !== 'number' || !Number.isFinite(offset)) continue;
    lanes.push({
      index,
      offset,
      speed: typeof speed === 'number' && Number.isFinite(speed) ? speed : 0,
      direction: index < against ? 'against' : 'with',
      side: offset < 0 ? 'left' : 'right',
    });
  }
  return lanes;
}

/** Полосы одного направления, слева направо. */
export function lanesGoing(lanes: readonly Lane[], direction: LaneDirection): Lane[] {
  return lanes.filter((lane) => lane.direction === direction);
}

/**
 * Попутная полоса по умолчанию.
 * Если есть встречные, это ближайшая к оси попутная. Иначе крайняя правая.
 */
export function defaultRunOffset(lanes: readonly Lane[]): number {
  const forward = lanesGoing(lanes, 'with');
  if (forward.length === 0) return lanes[lanes.length - 1]?.offset ?? 0;
  if (directionEdge(lanes) == null) {
    return outerLane(lanes, 'right', 'with')?.offset ?? forward[forward.length - 1]?.offset ?? 0;
  }
  return forward[0]?.offset ?? 0;
}

/** Соседняя попутная полоса: с крайней правой шаг внутрь, с остальных — наружу. */
export function besideWithLane(lanes: readonly Lane[], index: number): Lane | null {
  const forward = lanesGoing(lanes, 'with');
  const pos = forward.findIndex((lane) => lane.index === index);
  if (pos < 0 || forward.length < 2) return null;
  return pos >= forward.length - 1 ? forward[pos - 1] ?? null : forward[pos + 1] ?? null;
}

/** Крайняя полоса заданной стороны и направления. */
export function outerLane(lanes: readonly Lane[], side: LaneSide, direction: LaneDirection): Lane | null {
  let found: Lane | null = null;
  for (const lane of lanes) {
    if (lane.side !== side || lane.direction !== direction) continue;
    if (!found || Math.abs(lane.offset) > Math.abs(found.offset)) found = lane;
  }
  return found;
}

/**
 * Направление в точке смещения.
 * Левее границы хода — навстречу. На дороге без встречных всё едет вперёд.
 */
export function offsetDirection(lanes: readonly Lane[], offset: number): LaneDirection {
  const edge = directionEdge(lanes);
  if (edge == null) return 'with';
  const at = Number.isFinite(offset) ? offset : 0;
  return at < edge ? 'against' : 'with';
}

/** Граница встречного и попутного хода. null, если вся дорога едет в одну сторону. */
export function directionEdge(lanes: readonly Lane[]): number | null {
  for (let i = 0; i < lanes.length - 1; i++) {
    const left = lanes[i];
    const right = lanes[i + 1];
    if (!left || !right || left.direction === right.direction) continue;
    return (left.offset + right.offset) * 0.5;
  }
  return null;
}

/** Одна и та же полоса, даже если у соседних биомов разная ширина. Шаг полос от 4.3 м. */
export function sameLaneOffset(a: number, b: number): boolean {
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1.6;
}

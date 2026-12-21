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
 * Полоса для сборки дороги биома: смещение, скорость, направление.
 * `home` — направление в сборке, если оно отличается от текущего хода.
 */
export interface LanePiece {
  /** Метры от оси. Лево отрицательное. */
  offset: number;
  speed: number;
  direction: LaneDirection;
  home?: LaneDirection;
}

/** Полосы дороги биома целиком: из них же считаются ширина, встречные и старт байка. */
export interface LaneSet {
  lanes: Lane[];
  way: RoadWay;
  laneWidth: number;
  /** Число полос × ширина полосы. */
  width: number;
  count: number;
  /** Сколько полос слева подряд едут навстречу. Направление каждой полосы лежит на ней. */
  oncomingCount: number;
  offsets: number[];
  speeds: number[];
  startLane: number;
}

/** Собирает полосы биома из кусков: сортирует слева направо и считает остальное из них. */
export function roadFrom(pieces: readonly LanePiece[], laneWidth: number): LaneSet {
  if (!(laneWidth > 0) || !Number.isFinite(laneWidth)) {
    throw new Error('Ширина полосы должна быть больше нуля');
  }
  if (pieces.length < 1) throw new Error('Дорогу собирают из полос');
  const sorted = pieces.slice().sort((a, b) => a.offset - b.offset);
  const lanes: Lane[] = [];
  let oncomingCount = 0;
  let counting = true;
  let anyAgainst = false;
  for (let index = 0; index < sorted.length; index++) {
    const piece = sorted[index];
    if (!piece || typeof piece.offset !== 'number' || !Number.isFinite(piece.offset)) {
      throw new Error('У полосы нет смещения');
    }
    const direction: LaneDirection = piece.direction === 'against' ? 'against' : 'with';
    const home = piece.home ?? direction;
    if (home === 'against') anyAgainst = true;
    if (counting && home === 'against') oncomingCount += 1;
    else counting = false;
    lanes.push({
      index,
      offset: piece.offset,
      speed: Number.isFinite(piece.speed) ? piece.speed : 0,
      direction,
      side: piece.offset < 0 ? 'left' : 'right',
    });
  }
  const offsets = lanes.map((lane) => lane.offset);
  const speeds = lanes.map((lane) => lane.speed);
  return {
    lanes,
    // Двусторонняя, если хоть одна полоса собрана навстречу — даже не слева подряд.
    way: anyAgainst ? 'two-way' : 'one-way',
    laneWidth,
    width: lanes.length * laneWidth,
    count: lanes.length,
    oncomingCount,
    offsets,
    speeds,
    startLane: offsets[offsets.length - 1] ?? 0,
  };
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
function lanesGoing<L extends Lane>(lanes: readonly L[], direction: LaneDirection): L[] {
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
export function besideWithLane<L extends Lane>(lanes: readonly L[], index: number): L | null {
  const forward = lanesGoing(lanes, 'with');
  const pos = forward.findIndex((lane) => lane.index === index);
  if (pos < 0 || forward.length < 2) return null;
  return pos >= forward.length - 1 ? (forward[pos - 1] ?? null) : (forward[pos + 1] ?? null);
}

/** Крайняя полоса заданной стороны и направления. */
export function outerLane<L extends Lane>(lanes: readonly L[], side: LaneSide, direction: LaneDirection): L | null {
  let found: L | null = null;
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

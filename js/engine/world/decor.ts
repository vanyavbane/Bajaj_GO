/**
 * Где сбоку от дороги можно ставить декор.
 * Полоса считается от кромки асфальта: не на тротуаре, не в воде набережной,
 * не на мосту и не дальше свободного места до чужого асфальта.
 * Слоты поля и МКАД дополнительно садятся на бровку и за ряд домов.
 */
import { CITY_EDGE_M, slopeOf } from '../road/shoulder.ts';

/** Ближняя грань не ближе к асфальту, чем этот зазор, метры. */
const MIN_GAP = 1.4;
/** Дома города и МКАД стоят в 12 м от кромки и уходят вглубь ещё примерно на 8 м. */
const HOUSES_BEHIND = 20;
/** С этого веса ряд домов есть: дома встают, остальное уходит за них. */
export const HOUSES_PRESENT = 0.2;
/** Правый берег набережной: выше этого веса сторона занята водой. */
const BANK = 0.35;

/**
 * Зазор от поиска чужого асфальта.
 * Потолок поиска — «дальше не смотрели», не стена: лес за ним остаётся,
 * а точка всё равно проверяется отдельно.
 */
export function decorFree(free: number, openAt = 95): number {
  if (!(free >= 0)) return 0;
  return free >= openAt ? Infinity : free;
}

export interface DecorSide {
  /** Кромка асфальта со знаком стороны, метры от оси. */
  edge: number;
  side: number;
  city: number;
  /** Вес ряда домов: город или МКАД. Тротуар бывает только в городе, а дома — у обоих. */
  houses: number;
  embankment: number;
  /** Свободно за кромкой до чужого асфальта, метры. */
  free: number;
  /** Мост или развязка: декор закрыл бы чужую дорогу. */
  blocked: boolean;
}

/** Вода справа или мост: на этой стороне декор не ставится. */
export function decorClosed(side: Pick<DecorSide, 'side' | 'embankment' | 'blocked'>): boolean {
  const sign = side.side < 0 ? -1 : 1;
  return !!side.blocked || (sign > 0 && side.embankment > BANK);
}

/**
 * Метры за кромкой, где точка ещё на своей обочине.
 * min — за асфальтом и тротуаром, max — до чужой дороги.
 */
export function decorBand(side: DecorSide): { min: number; max: number } | null {
  if (decorClosed(side)) return null;
  const city = Math.min(1, Math.max(0, side.city || 0));
  const min = Math.max(MIN_GAP, CITY_EDGE_M * city);
  if (!(side.free >= min)) return null;
  return { min, max: side.free };
}

/** Лес, горы и слоты поля и МКАД не занимают ряд домов там, где он уже есть. */
export function decorBehindHouses(houses: number, bandMin: number): number {
  return houses > HOUSES_PRESENT ? Math.max(bandMin, HOUSES_BEHIND) : bandMin;
}

/** Занятое место у дороги: центр (s вдоль, lat поперёк) и полуразмеры. */
export interface DecorSpot {
  s: number;
  lat: number;
  along: number;
  across: number;
}

/** Два места пересекаются глубже `slack` метров: касание плит и крон — не ошибка. */
export function spotsOverlap(a: DecorSpot, b: DecorSpot, slack = 0.5): boolean {
  return Math.abs(a.s - b.s) < a.along + b.along - slack && Math.abs(a.lat - b.lat) < a.across + b.across - slack;
}

/** Сдвиг вдоль дороги, при котором объект не выходит из своей ячейки сетки. */
export function cellShift(want: number, cell: number, along: number): number {
  const room = Math.max(0, cell / 2 - along);
  return Math.min(room, Math.max(-room, want));
}

export interface DecorBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface DecorRoom extends DecorSide {
  box: DecorBox;
  yaw: number;
  scale: number;
  /** Дополнительный отступ вглубь, если для него хватает места. */
  extra: number;
}

/** Насколько объект торчит к дороге и от неё после поворота вокруг вертикали. */
function decorReach(box: DecorBox, yaw: number, side: number): { near: number; far: number } {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const sign = side < 0 ? -1 : 1;
  let near = 0;
  let far = 0;
  for (const x of [box.minX, box.maxX]) {
    for (const z of [box.minZ, box.maxZ]) {
      const toward = -sign * (x * c + z * s);
      if (toward > near) near = toward;
      if (-toward > far) far = -toward;
    }
  }
  return { near, far };
}

/**
 * lat от оси дороги. null — с этой стороны объект не помещается:
 * чужой асфальт, вода набережной или ряд городских домов.
 */
export function fitDecor(room: DecorRoom): number | null {
  const sign = room.side < 0 ? -1 : 1;
  const band = decorBand(room);
  if (!band) return null;
  const absEdge = Math.abs(room.edge);
  const city = Math.min(1, Math.max(0, room.city || 0));
  const [, berm] = slopeOf(absEdge, city);
  const scale = room.scale > 0 ? room.scale : 1;
  const reach = decorReach(room.box, room.yaw || 0, sign);
  const span = (reach.near + reach.far) * scale;
  const near = reach.near * scale;
  const preferred = Math.max(decorBehindHouses(room.houses, band.min), berm.lat - absEdge);
  const extra = Math.max(room.extra, 0);
  let depth = preferred + extra;
  if (depth + span > band.max) depth = band.max - span;
  if (!(depth >= preferred)) return null;
  return room.edge + sign * (depth + near);
}

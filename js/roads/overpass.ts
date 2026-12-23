/* =========================================================================
 * ДОРОГИ: ГДЕ НАД ДОРОГОЙ СТОЯТ МОСТЫ И КОРОТКИЕ ТОННЕЛИ
 * -------------------------------------------------------------------------
 * Место решает сама дорога, а не маршрут байка: по нему кусок декора
 * оставляет просвет в домах (decor/builders.ts), а пул конструкций
 * (structures.ts) встаёт ровно в этот просвет.
 * ========================================================================= */
import { metroWeightOf } from '../engine/road/dressing.js';
import type { Road } from '../engine/road/road.js';
import { type OverpassKind, overpassKind, overpassS } from '../engine/world/overpass.js';
import { G } from '../state.js';
import { freeBeyond } from './space.js';

/** Полуразмеры модели при обычной ширине дороги: вдоль и поперёк, метры. */
const SIZE: Record<OverpassKind, { along: number; across: number }> = {
  bridge: { along: 22, across: 22 },
  tunnel: { along: 18, across: 14.2 },
};
/** Дальше этого до развязки чужого асфальта рядом нет. */
const JUNCTION_LOOK_M = 260;

export interface Overpass {
  kind: OverpassKind;
  s: number;
  /** Середина асфальта, метры от оси. */
  lat: number;
  /** Во сколько раз модель шире обычной: опоры не встают на асфальт. */
  widen: number;
  along: number;
  across: number;
}

/** Конструкция номер `m` на дороге. null — не город и не МКАД, развязка, мост или чужая дорога рядом. */
export function overpassAt(road: Road, m: number): Overpass | null {
  const s = overpassS(m);
  const net = G.roads.net;
  // На стыке биомов конструкций нет: сплющенный мост посреди поля хуже, чем никакого.
  if (metroWeightOf(road.biome(s)) < 0.98) return null;
  if (net.inJunction(road, s, 60) || road.bridgeWeight(s) > 0 || road.crossingAt(s, 40) != null) return null;
  const kind = overpassKind(m);
  const sec = road.section(s);
  const widen = Math.max(1, (sec.right - sec.left) / G.roads.nominalWidth);
  const lat = (sec.left + sec.right) / 2;
  const { along } = SIZE[kind];
  const across = SIZE[kind].across * widen;
  if (net.inJunction(road, s, JUNCTION_LOOK_M)) {
    const need = across + 4;
    if (freeBeyond(road, s, -1, sec.left, need) < lat + across - sec.right) return null;
    if (freeBeyond(road, s, 1, sec.right, need) < lat + across - sec.right) return null;
  }
  return { kind, s, lat, widen, along, across };
}

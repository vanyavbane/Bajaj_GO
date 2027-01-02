/* =========================================================================
 * ДЕКОР: МЕСТО У ДОРОГИ
 * -------------------------------------------------------------------------
 * Декор принадлежит дороге, а не маршруту байка: всё здесь — от дороги сети
 * и s на ней. Поэтому дом стоит на том же месте, куда бы байк ни поехал, и у
 * продолжения прямо, видного со съезда, тот же город, что был бы под колёсами.
 *
 * roadPlace(road) — помощник на одну сборку куска (кэш живёт, пока строится
 * кусок: соседние дороги могли измениться к следующей сборке). Правила полосы
 * под декор — js/engine/world/decor.ts, профиль земли — js/engine/road/shoulder.ts.
 * ========================================================================= */
import type * as THREE from 'three';
import { cityWeightOf, metroWeightOf, mixWeight } from '../engine/road/dressing.js';
import { foldOf, foldSlope } from '../engine/road/fold.js';
import type { Road } from '../engine/road/road.js';
import { JUNCTION_FLAT_M, levelled, quayWeight, type Slope, slopeHeight, slopeOf } from '../engine/road/shoulder.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import type { DecorBox, DecorSide, DecorSpot } from '../engine/world/decor.js';
import { decorBand, decorBehindHouses, decorClosed, decorFree, fitDecor, spotsOverlap } from '../engine/world/decor.js';
import { placeOnNetwork } from '../road.js';
import { FREE_OPEN_M, freeBeyond } from '../roads/space.js';
import { G } from '../state.js';
import { terrainDisplacement, terrainMask } from '../roadSurface/displacement.js';
import { pocketWidthAt } from '../roadSurface/pockets.js';

const MKAD = biomeIndexOf('mkad');
const EMBANKMENT = biomeIndexOf('embankment');
const FIELD = biomeIndexOf('field');
const FOREST = biomeIndexOf('forest');
const MOUNTAIN = biomeIndexOf('mountain');

/** Между кромками шоссе и съезда уже этого — островок: фонари шоссе туда не ставятся, м. */
const LAMP_ISLAND_M = 14;
/** Фонари съезда не подходят к клину и к слиянию ближе этого: там светят фонари шоссе, м. */
const LAMP_ENDS_M = 12;
/** Шаг проверки габарита вдоль дороги, метры. */
const FOOTPRINT_STEP_M = 8;

/** Детерминированное число 0..1 из целых: одна и та же точка — одно и то же число. */
export function hash01(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Помощник места для одной дороги. */
export function roadPlace(road: Road) {
  const net = G.roads.net;
  const rooms = new Map<number, DecorSide>();
  /** Что крупное уже стоит в этом куске: следующие строители обходят. */
  const spots: DecorSpot[] = [];

  const mix = (s: number) => road.biome(s);
  const city = (s: number) => cityWeightOf(mix(s));
  const mkad = (s: number) => mixWeight(mix(s), MKAD);
  const metro = (s: number) => metroWeightOf(mix(s));
  const embankment = (s: number) => mixWeight(mix(s), EMBANKMENT);
  const dominant = (s: number) => {
    const m = mix(s);
    return m.t < 0.5 ? m.from : m.to;
  };
  const baseEdge = (s: number, side: number) => {
    const sec = road.section(s);
    return side < 0 ? sec.left : sec.right;
  };
  const edge = (s: number, side: number) => {
    const sign = side < 0 ? -1 : 1;
    // Декор, фонари и профиль грунта считаются от внешней кромки кармана.
    return baseEdge(s, sign) + sign * pocketWidthAt(road, s, sign);
  };
  const clearAt = (s: number, lat: number, margin: number): boolean => {
    const p = road.embed(s, lat);
    return G.roads.clear(p.x, p.z, margin, road);
  };

  /**
   * Габарит объекта (полуразмеры поперёк и вдоль дороги) не задевает чужой асфальт.
   * Длинное — забор, экран, дом — проверяется по всей длине: рядом с развязкой чужая дорога
   * подходит под углом, и середина свободна, а конец лежит на полосе.
   */
  const footprintClear = (s: number, lat: number, across: number, along: number): boolean => {
    if (!clearAt(s, lat, across)) return false;
    for (let d = along; d > 1; d -= FOOTPRINT_STEP_M) {
      if (!clearAt(s - d, lat, across) || !clearAt(s + d, lat, across)) return false;
    }
    return true;
  };

  /**
   * Объект целиком ближе к своей дороге, чем к любой чужой. Между съездом и шоссе
   * место есть у обеих: ставит та, что ближе, иначе дома встают друг в друга.
   */
  const ours = (s: number, lat: number, depth: number, reach: number): boolean => clearAt(s, lat, depth + reach);

  /** Откос стороны — тот же, что рисует кусок дороги (roadSurface/chunk.ts). */
  const slopes = new Map<number, Slope>();
  function slopeAt(s: number, sign: -1 | 1): Slope {
    const grid = Math.round(s / 2) * 2;
    const key = grid * 2 + (sign > 0 ? 1 : 0);
    let slope = slopes.get(key);
    if (!slope) {
      const quay = sign > 0 ? quayWeight(embankment(grid)) : 0;
      const natural = slopeOf(Math.abs(edge(grid, sign)), city(grid), quay);
      slope = net.inJunction(road, grid, JUNCTION_FLAT_M)
        ? levelled(natural, road.pose(grid).y, Math.abs(edge(grid, sign)) + room(grid, sign).free)
        : foldSlope(natural, foldOf(road, grid, sign, natural));
      slopes.set(key, slope);
    }
    return slope;
  }

  /** Ровная земля развязок рядом (crossings.ts): квадраты поверх откосов. */
  let squares: ReturnType<typeof net.groundAround>[] | null = null;
  function onSquare(x: number, z: number): number | null {
    squares ??= net.crossings().map((c) => net.groundAround(c));
    for (const g of squares) {
      const dx = x - g.x;
      const dz = z - g.z;
      const [fx, fz] = [Math.sin(g.heading), -Math.cos(g.heading)];
      if (Math.max(Math.abs(dx * fx + dz * fz), Math.abs(dz * fx - dx * fz)) < g.half) return g.y;
    }
    return null;
  }

  /** Сторона дороги в точке: город, вода, свободно до чужого асфальта, мост. */
  function room(s: number, side: number): DecorSide {
    const sign: -1 | 1 = side < 0 ? -1 : 1;
    const grid = Math.round(s / 2) * 2;
    const key = grid * 2 + (sign > 0 ? 1 : 0);
    let here = rooms.get(key);
    if (here) return here;
    const gridEdge = edge(grid, sign);
    let free = FREE_OPEN_M;
    if (net.inJunction(road, grid, 260)) {
      free = freeBeyond(road, grid, sign, gridEdge);
    }
    here = {
      side: sign,
      edge: gridEdge,
      city: city(grid),
      houses: metro(grid),
      embankment: embankment(grid),
      free: decorFree(free, FREE_OPEN_M),
      blocked: road.crossingAt(grid, 40) != null || road.bridgeWeight(grid) > 0,
    };
    rooms.set(key, here);
    return here;
  }

  return {
    road,
    mix,
    city,
    mkad,
    metro,
    embankment,
    dominant,
    edge,
    room,

    /** Место свободно от крупного в этом куске. */
    vacant: (spot: DecorSpot): boolean => !spots.some((other) => spotsOverlap(spot, other)),
    /** Крупный объект занял место. */
    occupy: (spot: DecorSpot): void => {
      spots.push(spot);
    },

    /** lat центра объекта: желаемые метры за кромкой и вынос габарита. null — не влезает. */
    decorLat(s: number, side: number, want: number, reach: number): number | null {
      const here = room(s, side);
      const band = decorBand(here);
      if (!band) return null;
      const inset = Math.max(0, Number(reach) || 0);
      const depth = Math.max(want, band.min + inset);
      if (depth + inset > band.max) return null;
      const sign = side < 0 ? -1 : 1;
      const lat = edge(s, sign) + sign * depth;
      // В зоне развязки проверяем реальный габарит дома (центр + перед/зад), чтобы углы не вылезали на чужое шоссе.
      if (!net.inJunction(road, s, 260)) return lat;
      return footprintClear(s, lat, inset + 1.2, inset) && ours(s, lat, depth, inset) ? lat : null;
    },

    /** Лес и горы: глубина за кромкой не в ряду домов, не в амбаре, не в воде, не на чужой дороге. */
    decorWild(s: number, side: number, depth: number): boolean {
      const here = room(s, side);
      const band = decorBand(here);
      if (!band) return false;
      if (depth < decorBehindHouses(here.houses, band.min) || depth > band.max) return false;
      const sign = side < 0 ? -1 : 1;
      const lat = edge(s, sign) + sign * depth;
      // Дальше края откоса земли нет: дерево висело бы в пустоте.
      if (Math.abs(lat) > slopeAt(s, sign)[2].lat - 1) return false;
      const spot = { s, lat, along: 0.8, across: 0.8 };
      return !spots.some((other) => spotsOverlap(spot, other));
    },

    /**
     * Фонарь у самой кромки, но не над водой и не на мосту. Съезду хватает одного ряда, а на
     * островок между ним и шоссе светят уже его фонари и фонари шоссе с другой стороны.
     */
    decorLamp(s: number, side: number): boolean {
      const here = room(s, side);
      if (decorClosed(here)) return false;
      if (road.kind !== 'ramp') return here.free > LAMP_ISLAND_M;
      const { from, to } = road.drivable();
      return side > 0 && here.free > 2 && Math.min(s - from, to - s) > LAMP_ENDS_M;
    },

    /** lat объекта с габаритом box (поворот yaw, масштаб scale) по правилам fitDecor. */
    fit(s: number, side: number, box: DecorBox, yaw = 0, scale = 1, extra = 0): number | null {
      const here = room(s, side);
      const lat = fitDecor({ ...here, edge: edge(s, side < 0 ? -1 : 1), box, yaw, scale, extra });
      if (lat == null || !net.inJunction(road, s, 260)) return lat;
      const x = Math.max(-box.minX, box.maxX) * scale;
      const z = Math.max(-box.minZ, box.maxZ) * scale;
      const [c, n] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))];
      const across = x * c + z * n;
      const depth = Math.abs(lat - edge(s, side < 0 ? -1 : 1));
      return footprintClear(s, lat, across + 1.2, x * n + z * c) && ours(s, lat, depth, across) ? lat : null;
    },

    /** Точка на depth метров за кромкой, если весь габарит (margin, halfAlong) не залезает на чужой асфальт. */
    flank(
      s: number,
      side: number,
      depth: number,
      margin = 1.5,
      halfAlong = 0,
      ignorePocket = false
    ): { edge: number; lat: number } | null {
      if (road.crossingAt(s, Math.max(12, halfAlong + 4)) != null) return null;
      // За чужим асфальтом обочина уже не наша: вдоль съезда декор ставит съезд.
      if (room(s, side).free < depth + margin) return null;
      const sign = side < 0 ? -1 : 1;
      const e = ignorePocket ? baseEdge(s, sign) : edge(s, sign);
      const lat = e + sign * Math.max(0, Number.isFinite(depth) ? depth : 0);
      return footprintClear(s, lat, margin, halfAlong) ? { edge: e, lat } : null;
    },

    /**
     * Высота земли над полотном в точке lat: профиль откоса, у набережной справа —
     * пологая зона и спуск к воде, у развязки — ровная земля, на вантовом мосту — полотно.
     */
    ground(s: number, lat: number): number {
      if (road.bridgeWeight(s) > 0) return 0;
      const side = lat >= 0 ? 1 : -1;
      const slope = slopeAt(s, side);
      const height = slopeHeight(Math.abs(lat), slope);
      const p = road.embed(s, lat);
      const here = mix(s);
      const field = mixWeight(here, FIELD);
      const forest = mixWeight(here, FOREST);
      const mountain = mixWeight(here, MOUNTAIN);
      const cityWeight = cityWeightOf(here);
      const quay = side > 0 ? quayWeight(embankment(s)) : 0;
      const amplitude = 0.025 + field * 0.055 + forest * 0.1 + mountain * 0.18 + cityWeight * 0.02 + quay * 0.025;
      const displaced = height + terrainDisplacement(p.x, p.z, amplitude) * terrainMask(Math.abs(lat), slope);
      if (displaced >= 0 && !net.inJunction(road, s, JUNCTION_FLAT_M)) return displaced;
      const flat = onSquare(p.x, p.z);
      return flat == null ? displaced : Math.max(displaced, flat - road.pose(s).y);
    },

    /** Объект сбоку от дороги: нос вдоль курса, тангаж по уклону. */
    place(obj: THREE.Object3D, s: number, lat: number, height = 0, yaw = 0): void {
      placeOnNetwork(obj, road, s, lat, height, yaw);
    },

    /** Детерминированное 0..1 для точки s этой дороги: по месту в мире, а не по id дороги. */
    rand(s: number, salt = 0): number {
      const p = road.pose(s);
      return hash01(Math.round(p.x * 2), Math.round(p.z * 2), salt);
    },
  };
}

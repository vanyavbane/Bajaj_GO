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
import type { Road } from '../engine/road/road.js';
import { SHOULDER, shoulderHeight, shoulderLats } from '../engine/road/shoulder.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import { decorBand, decorClearOfCity, decorClosed, decorFree, fitDecor } from '../engine/world/decor.js';
import type { DecorBox, DecorSide } from '../engine/world/decor.js';
import { FREE_OPEN_M, freeBeyond } from '../roads/space.js';
import { G } from '../state.js';
import { placeOnNetwork } from '../road.js';

const MKAD = biomeIndexOf('mkad');
const EMBANKMENT = biomeIndexOf('embankment');

/** Шаг проверки габарита вдоль дороги, метры. */
const FOOTPRINT_STEP_M = 8;

function smooth01(v: number): number {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
}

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

  const mix = (s: number) => road.biome(s);
  const city = (s: number) => cityWeightOf(mix(s));
  const mkad = (s: number) => mixWeight(mix(s), MKAD);
  const metro = (s: number) => metroWeightOf(mix(s));
  const embankment = (s: number) => mixWeight(mix(s), EMBANKMENT);
  const dominant = (s: number) => {
    const m = mix(s);
    return m.t < 0.5 ? m.from : m.to;
  };
  const edge = (s: number, side: number) => {
    const sec = road.section(s);
    return side < 0 ? sec.left : sec.right;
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
      return net.inJunction(road, s, 260) && !footprintClear(s, lat, inset + 1.2, inset) ? null : lat;
    },

    /** Лес и горы: глубина за кромкой не в ряду домов, не в воде, не на чужой дороге. */
    decorWild(s: number, side: number, depth: number): boolean {
      const here = room(s, side);
      const band = decorBand(here);
      if (!band) return false;
      return depth >= decorClearOfCity(here.city, band.min) && depth <= band.max;
    },

    /** Фонарь у самой кромки, но не над водой и не на мосту. */
    decorLamp(s: number, side: number): boolean {
      const here = room(s, side);
      return !decorClosed(here) && here.free > 2;
    },

    /** lat объекта с габаритом box (поворот yaw, масштаб scale) по правилам fitDecor. */
    fit(s: number, side: number, box: DecorBox, yaw = 0, scale = 1, extra = 0): number | null {
      const here = room(s, side);
      const lat = fitDecor({ ...here, edge: edge(s, side < 0 ? -1 : 1), box, yaw, scale, extra });
      if (lat == null || !net.inJunction(road, s, 260)) return lat;
      const x = Math.max(-box.minX, box.maxX) * scale;
      const z = Math.max(-box.minZ, box.maxZ) * scale;
      const [c, n] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))];
      return footprintClear(s, lat, x * c + z * n + 1.2, x * n + z * c) ? lat : null;
    },

    /** Точка на depth метров за кромкой, если весь габарит (margin, halfAlong) не залезает на чужой асфальт. */
    flank(s: number, side: number, depth: number, margin = 1.5, halfAlong = 0): { edge: number; lat: number } | null {
      if (road.crossingAt(s, Math.max(12, halfAlong + 4)) != null) return null;
      // За чужим асфальтом обочина уже не наша: вдоль съезда декор ставит съезд.
      if (room(s, side).free < depth + margin) return null;
      const sign = side < 0 ? -1 : 1;
      const e = edge(s, sign);
      const lat = e + sign * Math.max(0, Number.isFinite(depth) ? depth : 0);
      return footprintClear(s, lat, margin, halfAlong) ? { edge: e, lat } : null;
    },

    /**
     * Высота земли над полотном в точке lat: профиль откоса, у набережной справа —
     * пологая зона и спуск к воде, в развязке — ровный ноль, на вантовом мосту — полотно.
     */
    ground(s: number, lat: number): number {
      if (road.bridgeWeight(s) > 0) return 0;
      if (net.inJunction(road, s, 200)) return -road.pose(s).y + SHOULDER.lipY;
      const side = lat >= 0 ? 1 : -1;
      const half = Math.abs(edge(s, side));
      const lats = shoulderLats(half, SHOULDER.cityEdge * city(s), SHOULDER);
      const embW = side > 0 ? smooth01((embankment(s) - 0.02) / 0.4) : 0;
      if (embW > 0.01) {
        const k = (a: number, b: number) => a + (b - a) * embW;
        return shoulderHeight(
          lat,
          { lip: k(lats.lip, half), berm: k(lats.berm, 17), far: k(lats.far, 30) },
          { ...SHOULDER, lipY: k(SHOULDER.lipY, 0.08), bermY: k(SHOULDER.bermY, 0.08), farY: k(SHOULDER.farY, -6) }
        );
      }
      return shoulderHeight(lat, lats, SHOULDER);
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

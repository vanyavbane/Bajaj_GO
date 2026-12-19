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
import { cityWeightOf, metroWeightOf, mixWeight } from '../engine/road/dressing.js';
import { SHOULDER, shoulderHeight, shoulderLats } from '../engine/road/shoulder.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import { decorBand, decorClearOfCity, decorClosed, decorFree, fitDecor } from '../engine/world/decor.js';
import { FREE_OPEN_M, freeBeyond } from '../roads/space.js';
import { G } from '../state.js';

const MKAD = biomeIndexOf('mkad');
const EMBANKMENT = biomeIndexOf('embankment');

function smooth01(v) {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
}

/** Детерминированное число 0..1 из целых: одна и та же точка — одно и то же число. */
export function hash01(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Помощник места для одной дороги.
 * @param {import('../engine/road/road.ts').Road} road
 */
export function roadPlace(road) {
  const net = G.roads.net;
  const rooms = new Map();

  const mix = (s) => road.biome(s);
  const city = (s) => cityWeightOf(mix(s));
  const mkad = (s) => mixWeight(mix(s), MKAD);
  const metro = (s) => metroWeightOf(mix(s));
  const embankment = (s) => mixWeight(mix(s), EMBANKMENT);
  const dominant = (s) => {
    const m = mix(s);
    return m.t < 0.5 ? m.from : m.to;
  };
  const edge = (s, side) => {
    const sec = road.section(s);
    return side < 0 ? sec.left : sec.right;
  };
  const clearAt = (s, lat, margin) => {
    const p = road.embed(s, lat);
    return G.roads.clear(p.x, p.z, margin, road);
  };

  /** Сторона дороги в точке: город, вода, свободно до чужого асфальта, мост. */
  function room(s, side) {
    const sign = side < 0 ? -1 : 1;
    const grid = Math.round(s / 2) * 2;
    const key = grid * 2 + (sign > 0 ? 1 : 0);
    let here = rooms.get(key);
    if (here) return here;
    let free = FREE_OPEN_M;
    if (net.inJunction(road, grid, 260)) {
      free = freeBeyond(road, grid, sign, edge(grid, sign));
    }
    here = {
      side: sign,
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
    decorLat(s, side, want, reach) {
      const here = room(s, side);
      const band = decorBand(here);
      if (!band) return null;
      const inset = Math.max(0, Number(reach) || 0);
      const depth = Math.max(want, band.min + inset);
      if (depth + inset > band.max) return null;
      const sign = side < 0 ? -1 : 1;
      const lat = edge(s, sign) + sign * depth;
      // В зоне развязки проверяем реальный габарит дома (центр + перед/зад), чтобы углы не вылезали на чужое шоссе.
      if (net.inJunction(road, s, 260)) {
        const margin = inset + 1.2;
        if (!clearAt(s, lat, margin)) return null;
        if (inset > 2 && (!clearAt(s - inset, lat, margin) || !clearAt(s + inset, lat, margin))) return null;
      }
      return lat;
    },

    /** Лес и горы: глубина за кромкой не в ряду домов, не в воде, не на чужой дороге. */
    decorWild(s, side, depth) {
      const here = room(s, side);
      const band = decorBand(here);
      if (!band) return false;
      return depth >= decorClearOfCity(here.city, band.min) && depth <= band.max;
    },

    /** Фонарь у самой кромки, но не над водой и не на мосту. */
    decorLamp(s, side) {
      const here = room(s, side);
      return !decorClosed(here) && here.free > 2;
    },

    /** lat объекта с габаритом box (поворот yaw, масштаб scale) по правилам fitDecor. */
    fit(s, side, box, yaw = 0, scale = 1, extra = 0) {
      const here = room(s, side);
      return fitDecor({ ...here, edge: edge(s, side < 0 ? -1 : 1), box, yaw, scale, extra });
    },

    /** Точка на depth метров за кромкой, если весь габарит (margin, halfAlong) не залезает на чужой асфальт. */
    flank(s, side, depth, margin = 1.5, halfAlong = 0) {
      if (road.crossingAt(s, Math.max(12, halfAlong + 4)) != null) return null;
      const sign = side < 0 ? -1 : 1;
      const e = edge(s, sign);
      const lat = e + sign * Math.max(0, Number.isFinite(depth) ? depth : 0);
      if (!clearAt(s, lat, margin)) return null;
      if (halfAlong > 1 && (!clearAt(s - halfAlong, lat, margin) || !clearAt(s + halfAlong, lat, margin))) return null;
      return { edge: e, lat };
    },

    /**
     * Высота земли над полотном в точке lat: профиль откоса, у набережной справа —
     * пологая зона и спуск к воде, в развязке — ровный ноль, на вантовом мосту — полотно.
     */
    ground(s, lat) {
      if (road.bridgeWeight(s) > 0) return 0;
      if (net.inJunction(road, s, 200)) return -road.pose(s).y + SHOULDER.lipY;
      const side = lat >= 0 ? 1 : -1;
      const half = Math.abs(edge(s, side));
      const lats = shoulderLats(half, SHOULDER.cityEdge * city(s), SHOULDER);
      const embW = side > 0 ? smooth01((embankment(s) - 0.02) / 0.4) : 0;
      if (embW > 0.01) {
        const k = (a, b) => a + (b - a) * embW;
        return shoulderHeight(lat, { lip: k(lats.lip, half), berm: k(lats.berm, 17), far: k(lats.far, 30) },
          { ...SHOULDER, lipY: k(SHOULDER.lipY, 0.08), bermY: k(SHOULDER.bermY, 0.08), farY: k(SHOULDER.farY, -6) });
      }
      return shoulderHeight(lat, lats, SHOULDER);
    },

    /** Объект сбоку от дороги: нос вдоль курса, тангаж по уклону. */
    place(obj, s, lat, height = 0, yaw = 0) {
      G.placeOnNetwork(obj, road, s, lat, height, yaw);
    },

    /** Детерминированное 0..1 для точки s этой дороги: по месту в мире, а не по id дороги. */
    rand(s, salt = 0) {
      const p = road.pose(s);
      return hash01(Math.round(p.x * 2), Math.round(p.z * 2), salt);
    },
  };
}

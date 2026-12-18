/* =========================================================================
 * 3. ДОРОГИ В ИГРЕ: СЕТЬ, МАРШРУТ ИГРОКА И ВСЁ, ЧТО МОДУЛИ О ДОРОГЕ СПРАШИВАЮТ
 * -------------------------------------------------------------------------
 * Сеть (js/engine/network.ts) строит шоссе, съезды и развязки. Маршрут
 * (js/engine/route.ts) склеивает их в одну линию по одометру G.playerS:
 * позади — пройденные дороги, впереди — куда приведёт сеть при текущем lat байка.
 * Поэтому `s` во всей игре — это одометр, а `lat` — смещение от оси той дороги,
 * которая лежит на маршруте в этой точке. G.laneOffset — lat байка.
 *
 *   config.js    — настройки дорог игры и ссылки на настройки движка
 *   world.js     — общее состояние: сеть, маршрут, поездка, план
 *   drive.js     — сборка сети, шаг байка по ней, пределы руля, чистка
 *   save.js      — план между заездами: биом, визиты, пробег
 *   geometry.js  — точка, высота, уклон, сечение, перенос lat
 *   lanes.js     — полосы и разметка
 *   biomes.js    — веса биомов вдоль маршрута
 *   junctions.js — ближайшая развязка, зоны развязок, вантовый мост
 *   space.js     — свободное место у чужого асфальта, дороги вне маршрута
 *   anchor.js    — якорь: объект на дороге (трамплин, эстакада, остановка)
 *   debug.js     — снимок для отладки (__bajaj.roads())
 * ========================================================================= */
import { G } from '../state.js';
import { anchorAt, anchorOdo, anchorPoint, anchorRoad, placeAtAnchor } from './anchor.js';
import { NOMINAL_WIDTH, cityWeight, dominant, embankmentWeight, hospitalAllowed, mkadWeight, poiAllowed, weight, weights } from './biomes.js';
import { pruneLog, snapshot } from './debug.js';
import { reset, step } from './drive.js';
import { carry, edge, embed, locate, odoOf, section, slope, y } from './geometry.js';
import { bridgeWeight, interchange, nearCrossing, nearJunction } from './junctions.js';
import { directionAt, marks, nearestLane, randomWithLane, withLanes } from './lanes.js';
import { bindPersistence, creditRun, loadPlan, persist } from './save.js';
import { clear, offRoute } from './space.js';
import { world } from './world.js';

export function initRoads() {
  loadPlan();
  G.roads = {
    /* Жизнь сети и плана (drive.js, save.js). */
    reset,
    step,
    creditRun,
    persist,

    /* Точка маршрута: s — одометр, lat — от оси дороги маршрута в этой точке (geometry.js). */
    embed,
    y,
    slope,
    section,
    edge,
    locate,
    odoOf,
    carry,

    /* Полосы и разметка (lanes.js). */
    directionAt,
    marks,
    withLanes,
    randomWithLane,
    nearestLane,

    /* Биомы вдоль маршрута (biomes.js). */
    weights,
    weight,
    dominant,
    hospitalAllowed,
    poiAllowed,
    cityWeight,
    mkadWeight,
    embankmentWeight,
    nominalWidth: NOMINAL_WIDTH,

    /* Развязки и мосты (junctions.js): куда что не ставить. */
    interchange,
    nearJunction,
    nearCrossing,
    bridgeWeight,
    onBridge: (s) => bridgeWeight(s) > 0,

    /* Якоря: объект на дороге, а не на маршруте (anchor.js). */
    anchorAt,
    anchorOdo,
    anchorRoad,
    anchorPoint,
    placeAtAnchor,

    /* Место сбоку и чужой асфальт (space.js). */
    clear,
    offRoute,

    /* Состояние (только чтение). */
    /** Номер версии маршрута впереди. Меняется, когда байк ушёл на съезд или вернулся. */
    get version() {
      return world.version;
    },
    /** Метры всех прошлых заездов: смена щитов и табличек считается от общего пробега. */
    get odometer() {
      return world.plan.odometer;
    },
    get net() {
      return world.net;
    },
    get route() {
      return world.route;
    },
    get ride() {
      return world.ride;
    },
    get trip() {
      return world.trip;
    },

    /* Отладка (debug.js): снимок для __bajaj.roads() и журнал чисток. */
    snapshot,
    pruneLog,
  };

  reset();
  bindPersistence();
}

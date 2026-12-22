/* =========================================================================
 * 3. ДОРОГИ В ИГРЕ: СЕТЬ, МАРШРУТ ИГРОКА И ВСЁ, ЧТО МОДУЛИ О ДОРОГЕ СПРАШИВАТ
 * -------------------------------------------------------------------------
 * Сеть (js/engine/road/network.ts) строит шоссе, съезды и развязки. Маршрут
 * (js/engine/road/route.ts) склеивает их в одну линию по одометру G.playerS:
 * позади — пройденные дороги, впереди — куда приведёт сеть при текущем lat байка.
 * Поэтому `s` во всей игре — это одометр, а `lat` — смещение от оси той дороги,
 * которая лежит на маршруте в этой точке. G.laneOffset — lat байка.
 *
 *   config.ts    — настройки дорог игры и ссылки на настройки движка
 *   world.ts     — общее состояние: сеть, маршрут, поездка, план
 *   drive.ts     — сборка сети, шаг байка по ней, пределы руля, чистка
 *   save.ts      — план между заездами: биом, визиты, пробег
 *   geometry.ts  — точка, высота, уклон, сечение, перенос lat
 *   lanes.ts     — полосы и разметка
 *   biomes.ts    — веса биомов вдоль маршрута
 *   roof.ts      — свод тоннеля над дорогой
 *   junctions.ts — ближайшая развязка, зоны развязок, вантовый мост
 *   space.ts     — свободное место у чужого асфальта, дороги вне маршрута
 *   anchor.ts    — якорь: объект на дороге (трамплин, эстакада, остановка)
 *   debug.ts     — снимок для отладки (__bajaj.roads())
 * ========================================================================= */
import { G } from '../state.js';
import { anchorAt, anchorOdo, anchorPoint, anchorRoad, placeAtAnchor } from './anchor.js';
import {
  NOMINAL_WIDTH,
  cityWeight,
  dominant,
  embankmentWeight,
  hospitalAllowed,
  mkadWeight,
  poiAllowed,
  weight,
  weights,
} from './biomes.js';
import { snapshot } from './debug.js';
import { reset, step } from './drive.js';
import { carry, edge, embed, locate, odoOf, section, slope, y } from './geometry.js';
import { bridgeWeight, interchange, nearCrossing, nearJunction } from './junctions.js';
import { directionAt, marks, nearestLane, randomWithLane, withLanes } from './lanes.js';
import { roof, shellAt } from './roof.js';
import { bindPersistence, creditRun, loadPlan, persist } from './save.js';
import { clear, offRoute } from './space.js';
import { pruneLog, world } from './world.js';

/** Сеть, поездка и маршрут байка. До первого reset их нет — сажаем байк на сеть. */
function seated(): {
  net: NonNullable<typeof world.net>;
  ride: NonNullable<typeof world.ride>;
  trip: NonNullable<typeof world.trip>;
} {
  if (!world.net || !world.ride || !world.trip) reset();
  const { net, ride, trip } = world;
  if (!net || !ride || !trip) throw new Error('дороги: reset не посадил байк на сеть');
  return { net, ride, trip };
}

export function initRoads(): void {
  loadPlan();
  G.roads = {
    /* Жизнь сети и плана (drive.ts, save.ts). */
    reset,
    step,
    creditRun,
    persist,

    /* Точка маршрута: s — одометр, lat — от оси дороги маршрута в этой точке (geometry.ts). */
    embed,
    y,
    slope,
    section,
    edge,
    locate,
    odoOf,
    carry,

    /* Полосы и разметка (lanes.ts). */
    directionAt,
    marks,
    withLanes,
    randomWithLane,
    nearestLane,

    /* Биомы вдоль маршрута (biomes.ts). */
    weights,
    weight,
    dominant,
    hospitalAllowed,
    poiAllowed,
    cityWeight,
    mkadWeight,
    embankmentWeight,
    nominalWidth: NOMINAL_WIDTH,

    /* Свод тоннеля (roof.ts): на развязке его нет. */
    roof,
    shellAt,

    /* Развязки и мосты (junctions.ts): куда что не ставить. */
    interchange,
    nearJunction,
    nearCrossing,
    bridgeWeight,
    onBridge: (s: number) => bridgeWeight(s) > 0,

    /* Якоря: объект на дороге, а не на маршруте (anchor.ts). */
    anchorAt,
    anchorOdo,
    anchorRoad,
    anchorPoint,
    placeAtAnchor,

    /* Место сбоку и чужой асфальт (space.ts). */
    clear,
    offRoute,

    /* Состояние (только чтение). */
    /** Номер версии маршрута впереди. Меняется, когда байк ушёл на съезд или вернулся. */
    get version() {
      return world.version;
    },
    /** Сумма сдвигов отсчёта lat на переходах: прирост за кадр прибавляют к lat, который хранят сами. */
    get latShift() {
      return world.latShift;
    },
    /** Метры всех прошлых заездов: смена щитов и табличек считается от общего пробега. */
    get odometer() {
      return world.plan.odometer;
    },
    get net() {
      return seated().net;
    },
    get route() {
      return world.route;
    },
    get ride() {
      return seated().ride;
    },
    get trip() {
      return seated().trip;
    },

    /* Отладка (debug.ts): снимок для __bajaj.roads() и журнал чисток. */
    snapshot,
    pruneLog,
  };

  reset();
  bindPersistence();
}

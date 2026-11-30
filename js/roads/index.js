/* =========================================================================
 * 3. ДОРОГИ В ИГРЕ: СЕТЬ, МАРШРУТ ИГРОКА И ВСЁ, ЧТО МОДУЛИ О ДОРОГЕ СПРАШИВАЮТ
 * -------------------------------------------------------------------------
 * Сеть (js/engine/network.ts) строит шоссе, съезды и развязки. Маршрут
 * (js/engine/route.ts) склеивает их в одну линию по одометру G.playerS:
 * позади — пройденные дороги, впереди — куда приведёт сеть при текущем lat байка.
 * Поэтому `s` во всей игре — это одометр, а `lat` — смещение от оси той дороги,
 * которая лежит на маршруте в этой точке. G.laneOffset — lat байка.
 *
 *   world.js     — общее состояние: сеть, маршрут, поездка, план
 *   geometry.js  — точка, высота, уклон, сечение, перенос lat
 *   lanes.js     — полосы и разметка
 *   biomes.js    — веса биомов вдоль маршрута
 *   junctions.js — ближайшая развязка, зоны развязок, вантовый мост
 *   space.js     — свободное место у чужого асфальта, дороги вне маршрута
 *   debug.js     — снимок для отладки (__bajaj.roads())
 * ========================================================================= */
import { RoadNetwork, ZONE_M } from '../engine/road/network.js';
import { readPlan, ROAD_PLAN_KEY, storePlan, visitAfter } from '../engine/road/plan.js';
import { Trip } from '../engine/road/trip.js';
import { G } from '../state.js';
import { NOMINAL_WIDTH, cityWeight, dominant, embankmentWeight, mkadWeight, weight, weights } from './biomes.js';
import { logPrune, pruneLog, snapshot } from './debug.js';
import { carry, edge, embed, locate, odoOf, section, slope, y } from './geometry.js';
import { bridgeWeight, interchange, nearCrossing, nearJunction } from './junctions.js';
import { directionAt, marks, nearestLane, randomWithLane, rightmostWith, routeDashes, withLanes } from './lanes.js';
import { clear, flank, freeSide, offRoute } from './space.js';
import { odo, world } from './world.js';

/** Сколько маршрута впереди собирать. Полотно рисуется на 322 м, трафик живёт до 360 м. */
const AHEAD_M = 480;
/** Дороги дальше этого от байка выбрасываются. */
const KEEP_RADIUS_M = 1400;
/** Отступ руля от кромки асфальта. */
const EDGE_MARGIN = 0.9;
/** Отход первой развязки заезда от старта. */
const FIRST_DIVERGE_M = 900;
const SAVE_EVERY_S = 2.5;

const LEGACY_KEYS = {
  currentBiome: 'bajajGO_currentBiome',
  visitCounts: 'bajajGO_visitCounts',
  biomeKm: 'bajajGO_biomeKm',
};

function safeParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function readStorage(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? null : safeParse(raw);
  } catch {
    return null;
  }
}

export function initRoads() {
  const saved = readPlan({
    roadPlan: readStorage(ROAD_PLAN_KEY),
    currentBiome: readStorage(LEGACY_KEYS.currentBiome),
    visitCounts: readStorage(LEGACY_KEYS.visitCounts),
    biomeKm: readStorage(LEGACY_KEYS.biomeKm),
  });
  const plan = world.plan;
  plan.biome = saved.biome;
  plan.visits = saved.visits.some((n) => n > 0) ? saved.visits : visitAfter(saved.visits, saved.biome);
  plan.odometer = saved.odometer;

  let lastOdo = 0;
  let saveTimer = 0;
  let pruneTimer = 0;
  let routeKey = '';
  let originId = '';
  let builtKey = '';

  function persist() {
    try {
      localStorage.setItem(ROAD_PLAN_KEY, JSON.stringify(storePlan(plan)));
    } catch {
      /* сохранение недоступно — план соберётся заново */
    }
  }

  function rebuildRoute() {
    const { route } = world;
    route.build(world.net, world.trip, world.ride, odo(), AHEAD_M);
    const key = route.all().map((leg) => `${leg.road.id}@${Math.round(leg.odoFrom)}`).join('|');
    if (key !== routeKey) {
      routeKey = key;
      world.version += 1;
    }
  }

  /** Пределы руля — кромки асфальта под байком, со вспомогательной полосой, если она есть. */
  function applyLimits() {
    const sec = world.route.section(odo());
    G.roadEdgeMin = sec.left + EDGE_MARGIN;
    G.roadEdgeMax = sec.right - EDGE_MARGIN;
    G.ROAD_EDGE = Math.max(Math.abs(G.roadEdgeMin), G.roadEdgeMax);
  }

  function planKey() {
    return `${plan.biome}|${plan.visits.join(',')}|${Math.floor(plan.odometer / ZONE_M)}`;
  }

  /** Байк снова на нуле той же сети. Развязку заново не кладём. */
  function seatAtOrigin() {
    const first = world.net.get(originId);
    world.ride = { roadId: first.id, s: 0, lat: 0 };
    world.trip = new Trip(world.net, world.ride);
    lastOdo = 0;
    saveTimer = 0;
    pruneTimer = 0;
    G.START_LANE = rightmostWith(first.section(0)).offset;
    rebuildRoute();
    applyLimits();
  }

  /**
   * Новая сеть от начала координат: заезд начинается на шоссе текущего биома.
   * Пока биом, визиты и зона те же и старт не выброшен, сеть меню остаётся:
   * клик «Старт» не строит развязку второй раз.
   */
  function reset() {
    const key = planKey();
    if (world.net && originId && key === builtKey && world.net.has(originId)) {
      world.net.unpinAll();
      seatAtOrigin();
      return;
    }
    world.net = new RoadNetwork({
      start: { x: 0, z: 0, heading: 0 },
      biome: plan.biome,
      visits: plan.visits,
      zone: Math.floor(plan.odometer / ZONE_M),
      firstDiverge: FIRST_DIVERGE_M,
    });
    const first = world.net.firstRoad();
    originId = first.id;
    builtKey = key;
    // Развязка кладётся на загрузке и при смене плана, не в первом кадре заезда.
    world.net.layInterchange(originId);
    world.net.pinStart(originId);
    seatAtOrigin();
  }

  /** Байк въехал в другой биом: план запоминает визит, остальные модули узнают через хук. */
  function noteBiome() {
    const here = dominant(G.playerS);
    if (here === plan.biome) return;
    plan.biome = here;
    plan.visits = visitAfter(plan.visits, here);
    G.currentBiome = here;
    G.visitCounts = plan.visits;
    if (G.onBiomeEntered) G.onBiomeEntered(here);
    persist();
  }

  /** Раз в секунду выбрасывает дороги, которых не видно и куда байк уже не поедет. */
  function pruneNetwork() {
    const keep = world.trip.roadIds();
    for (const leg of world.route.all()) keep.add(leg.road.id);
    const p = world.route.embed(G.playerS, G.laneOffset);
    const dropped = world.net.prune(keep, world.ride.roadId, p.x, p.z, KEEP_RADIUS_M);
    if (dropped.length) logPrune({ odo: Math.round(odo()), current: world.ride.roadId, kept: [...keep], dropped });
  }

  /**
   * Сдвигает байка по сети на столько, на сколько вырос одометр.
   * На переходе на другую дорогу lat байка пересчитывается в её кадр: мировая точка не прыгает.
   */
  function step(dt = 0) {
    if (!world.net) reset();
    const ds = odo() - lastOdo;
    lastOdo = odo();
    const moved = world.net.advance({ ...world.ride, lat: G.laneOffset }, ds);
    for (const event of moved.events) {
      world.trip.record(event);
      // Сдвиг кадра — для чужой цели. Смещение байка уже в ride: полоса ушла вбок или сменилась дорога.
      if (G.laneAssistTarget != null) G.laneAssistTarget += event.shift;
      if (G.onRoadHandoff) G.onRoadHandoff(event);
    }
    G.laneOffset = moved.ride.lat;
    world.ride = moved.ride;
    rebuildRoute();
    applyLimits();
    noteBiome();

    pruneTimer += dt;
    if (pruneTimer > 1) {
      pruneTimer = 0;
      pruneNetwork();
    }
    if (G.started && !G.ended) {
      saveTimer += dt;
      if (saveTimer >= SAVE_EVERY_S) {
        saveTimer = 0;
        persist();
      }
    }
  }

  /** Метры этого заезда зачисляются в план, когда заезд кончился. */
  function creditRun() {
    plan.odometer += Math.max(0, G.playerS);
    persist();
  }

  G.roads = {
    reset,
    step,
    creditRun,
    persist,
    embed,
    carry,
    locate,
    odoOf,
    directionAt,
    y,
    slope,
    section,
    edge,
    marks,
    routeDashes,
    withLanes,
    randomWithLane,
    nearestLane,
    weights,
    weight,
    dominant,
    cityWeight,
    mkadWeight,
    embankmentWeight,
    interchange,
    nearJunction,
    nearCrossing,
    bridgeWeight,
    onBridge: (s) => bridgeWeight(s) > 0,
    clear,
    flank,
    freeSide,
    offRoute,
    nominalWidth: NOMINAL_WIDTH,
    /** Снимок для отладки: поездка, маршрут, сечение, развязка, сеть. */
    snapshot,
    /** Номер версии маршрута впереди. Меняется, когда байк ушёл на съезд или вернулся. */
    get version() {
      return world.version;
    },
    /** Метры всех прошлых заездов: смена щитов и табличек считается от общего пробега. */
    get odometer() {
      return plan.odometer;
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
    pruneLog,
  };

  G.currentBiome = plan.biome;
  G.visitCounts = plan.visits;
  reset();

  addEventListener('pagehide', persist);
  addEventListener('beforeunload', persist);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') persist();
  });
}

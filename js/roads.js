/**
 * Дороги в игре: сеть, маршрут игрока и всё, что остальные модули о дороге спрашивают.
 *
 * Сеть (js/engine/network.ts) строит шоссе, съезды и развязки. Маршрут
 * (js/engine/route.ts) склеивает их в одну линию по одометру G.playerS:
 * позади — пройденные дороги, впереди — куда приведёт сеть при текущем lat байка.
 * Поэтому `s` во всей игре — это одометр, а `lat` — смещение от оси той дороги,
 * которая лежит на маршруте в этой точке. G.laneOffset — lat байка.
 *
 * Дороги вне маршрута (шоссе B, если поехали прямо; продолжение A, если съехали)
 * отдаёт offRoute(): их рисуют отдельно.
 */

import { BIOMES, biomeIndexOf } from './engine/biomes.js';
import { RoadNetwork } from './engine/network.js';
import { readPlan, ROAD_PLAN_KEY, storePlan, visitAfter } from './engine/plan.js';
import { RAMP_LANE_WIDTH } from './engine/road.js';
import { RouteView } from './engine/route.js';
import { Trip } from './engine/trip.js';
import { G } from './state.js';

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

/** Половина полосы съезда: внутренняя кромка полосы торможения — её ось минус это. */
const RAMP_HALF = RAMP_LANE_WIDTH / 2;

const CITY = biomeIndexOf('city');
const MKAD = biomeIndexOf('mkad');
const EMBANKMENT = biomeIndexOf('embankment');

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

  /** Состояние маршрута между заездами: биом, визиты и пройденные метры всех заездов. */
  const plan = {
    biome: saved.biome,
    visits: saved.visits.some((n) => n > 0) ? saved.visits : visitAfter(saved.visits, saved.biome),
    odometer: saved.odometer,
  };

  let net = null;
  let trip = null;
  let ride = null;
  const route = new RouteView();
  let lastOdo = 0;
  let saveTimer = 0;
  let pruneTimer = 0;
  /** Растёт, когда маршрут впереди изменился: модули, державшие объекты впереди, перекладывают их. */
  let routeVersion = 0;
  /** Последние чистки сети: что выброшено и откуда. Для отладки. */
  const pruneLog = [];
  let routeKey = '';

  function persist() {
    try {
      localStorage.setItem(ROAD_PLAN_KEY, JSON.stringify(storePlan(plan)));
    } catch {
      /* сохранение недоступно — план соберётся заново */
    }
  }

  function legsKey() {
    return route.all().map((leg) => `${leg.road.id}@${Math.round(leg.odoFrom)}`).join('|');
  }

  /** Одометр байка. До первого заезда G.playerS ещё не задан — это ноль. */
  function odo() {
    return Number.isFinite(G.playerS) ? G.playerS : 0;
  }

  function rebuildRoute() {
    route.build(net, trip, ride, odo(), AHEAD_M);
    const key = legsKey();
    if (key !== routeKey) {
      routeKey = key;
      routeVersion += 1;
    }
  }

  /** Новая сеть от начала координат: заезд начинается на шоссе текущего биома. */
  function reset() {
    net = new RoadNetwork({
      start: { x: 0, z: 0, heading: 0 },
      biome: plan.biome,
      visits: plan.visits,
      zone: Math.floor(plan.odometer / 1500),
      firstDiverge: FIRST_DIVERGE_M,
    });
    const first = net.firstRoad();
    ride = { roadId: first.id, s: 0, lat: 0 };
    trip = new Trip(net, ride);
    lastOdo = 0;
    saveTimer = 0;
    pruneTimer = 0;
    G.START_LANE = rightmostWith(first.section(0)).offset;
    rebuildRoute();
    applyLimits();
  }

  function rightmostWith(sec) {
    const lanes = sec.lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
    return lanes[lanes.length - 1];
  }

  /** Пределы руля — кромки асфальта под байком, со вспомогательной полосой, если она есть. */
  function applyLimits() {
    const sec = route.section(odo());
    G.roadEdgeMin = sec.left + EDGE_MARGIN;
    G.roadEdgeMax = sec.right - EDGE_MARGIN;
    G.ROAD_EDGE = Math.max(Math.abs(G.roadEdgeMin), G.roadEdgeMax);
  }

  /**
   * Сдвигает байка по сети на столько, на сколько вырос одометр.
   * На переходе на другую дорогу lat байка пересчитывается в её кадр: мировая точка не прыгает.
   */
  function step(dt = 0) {
    if (!net) reset();
    const ds = odo() - lastOdo;
    lastOdo = odo();
    ride = { ...ride, lat: G.laneOffset };
    const moved = net.advance(ride, ds);
    for (const event of moved.events) {
      trip.record(event);
      G.laneOffset += event.shift;
      if (G.laneAssistTarget != null) G.laneAssistTarget += event.shift;
      if (G.onRoadHandoff) G.onRoadHandoff(event);
    }
    ride = { ...moved.ride, lat: G.laneOffset };
    rebuildRoute();
    applyLimits();

    const here = dominant(G.playerS);
    if (here !== plan.biome) {
      plan.biome = here;
      plan.visits = visitAfter(plan.visits, here);
      G.currentBiome = here;
      G.visitCounts = plan.visits;
      if (G.onBiomeEntered) G.onBiomeEntered(here);
      persist();
    }

    pruneTimer += dt;
    if (pruneTimer > 1) {
      pruneTimer = 0;
      const keep = trip.roadIds();
      for (const leg of route.all()) keep.add(leg.road.id);
      const p = route.embed(G.playerS, G.laneOffset);
      const dropped = net.prune(keep, ride.roadId, p.x, p.z, KEEP_RADIUS_M);
      if (dropped.length) {
        pruneLog.push({ odo: Math.round(odo()), current: ride.roadId, kept: [...keep], dropped });
        if (pruneLog.length > 10) pruneLog.shift();
      }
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

  /* ---------- Геометрия маршрута ---------- */

  function embed(s, lat) {
    const hit = route.at(s);
    const p = hit.road.pose(hit.s);
    return {
      x: p.x + p.rx * lat,
      y: p.y,
      z: p.z + p.rz * lat,
      fx: p.fx,
      fz: p.fz,
      rx: p.rx,
      rz: p.rz,
      heading: p.heading,
      curvature: p.curvature,
    };
  }

  /** Где на сети точка маршрута: дорога и s на ней. */
  function locate(odo) {
    const hit = route.at(odo);
    return { road: hit.road, s: hit.s };
  }

  /** Одометр точки дороги, если эта дорога лежит на маршруте в этом месте. Иначе null. */
  function odoOf(roadId, roadS) {
    for (const leg of route.all()) {
      if (leg.road.id !== roadId) continue;
      const odo = leg.odoFrom + (roadS - leg.sFrom);
      if (odo >= leg.odoFrom - 1e-6 && odo <= leg.odoTo + 1e-6) return odo;
    }
    return null;
  }

  /** Направление полосы под lat: 'with' или 'against'. Вне полос — по стороне от двойной сплошной. */
  function directionAt(s, lat) {
    let best = null;
    for (const lane of section(s).lanes) {
      if (!best || Math.abs(lane.offset - lat) < Math.abs(best.offset - lat)) best = lane;
    }
    return best ? best.direction : 'with';
  }

  /** lat из кадра дороги в точке `from` (по умолчанию под байком) в кадр дороги в точке `s`. */
  function carry(lat, s, from = G.playerS) {
    return route.carry(lat, from, s);
  }

  function y(s) {
    return route.pose(s).y;
  }

  /** Уклон вдоль дороги, dy/ds. */
  function slope(s) {
    return (route.pose(s + 0.5).y - route.pose(s - 0.5).y);
  }

  function section(s) {
    return route.section(s);
  }

  /** Кромка асфальта с этой стороны: −1 левая, +1 правая. */
  function edge(s, side) {
    const sec = route.section(s);
    return side < 0 ? sec.left : sec.right;
  }

  /** Зазор клина между основным ходом и полосой торможения, если он уже открылся. */
  function goreOf(sec) {
    const aux = sec.lanes.find((lane) => lane.aux === 'decel');
    if (!aux) return null;
    const inner = aux.offset - RAMP_HALF;
    return inner - sec.coreRight > 0.25 ? { from: sec.coreRight, to: inner } : null;
  }

  /**
   * Разметка в точке: штрихи между попутными полосами, двойная сплошная между
   * направлениями, штрих перед вспомогательной полосой. Всё — lat от оси.
   */
  function marks(s) {
    const sec = route.section(s);
    const core = sec.lanes.filter((lane) => lane.aux == null);
    const dashes = [];
    const solids = [];
    for (let i = 1; i < core.length; i++) {
      const a = core[i - 1];
      const b = core[i];
      const mid = (a.offset + b.offset) * 0.5;
      if (a.direction !== b.direction) solids.push(mid);
      else dashes.push(mid);
    }
    // Пока полоса торможения прилегает к ходу — штрих; когда открылся зазор клина — штриховка.
    const gore = goreOf(sec);
    if (sec.lanes.some((lane) => lane.aux != null) && !gore) dashes.push(sec.coreRight);
    return { dashes, solids, left: sec.left, right: sec.right, gore };
  }

  /** Попутные полосы в точке маршрута, слева направо. Вспомогательная полоса не в счёт. */
  function withLanes(s) {
    return section(s).lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
  }

  /** Случайная попутная полоса: смещение её оси. */
  function randomWithLane(s, roll = Math.random()) {
    const lanes = withLanes(s);
    const lane = lanes[Math.min(lanes.length - 1, Math.floor(roll * lanes.length))];
    return lane ? lane.offset : 0;
  }

  /** Ближайшая к lat полоса этого направления. */
  function nearestLane(s, lat, direction = 'with') {
    let best = null;
    for (const lane of section(s).lanes) {
      if (lane.direction !== direction || lane.aux != null) continue;
      if (!best || Math.abs(lane.offset - lat) < Math.abs(best.offset - lat)) best = lane;
    }
    return best ? best.offset : lat;
  }

  /* ---------- Биомы ---------- */

  function weights(s) {
    const mix = route.biome(s);
    const w = new Array(BIOMES.length).fill(0);
    w[mix.from] += 1 - mix.t;
    w[mix.to] += mix.t;
    return w;
  }

  function weight(s, biome) {
    const mix = route.biome(s);
    let w = 0;
    if (mix.from === biome) w += 1 - mix.t;
    if (mix.to === biome) w += mix.t;
    return w;
  }

  function dominant(s) {
    const mix = route.biome(s);
    return mix.t < 0.5 ? mix.from : mix.to;
  }

  /** Ближайшая развязка впереди на маршруте: пара биомов и сколько до отхода. */
  function interchange() {
    for (const leg of route.all()) {
      const p = net.planOf(leg.road.id);
      if (!p) continue;
      const odoDiverge = leg.odoFrom + (p.divergeS - leg.sFrom);
      if (odoDiverge + p.ix.rampGoreS < G.playerS) continue;
      const gore = odoDiverge + p.ix.rampGoreS;
      const onRamp = route.all().some((l) => l.road.kind === 'ramp' && l.odoFrom <= gore + 1 && l.odoTo > gore);
      return {
        straight: p.choice.straight,
        exit: p.choice.exit,
        divergeIn: odoDiverge - G.playerS,
        goreIn: gore - G.playerS,
        /** Байк сейчас идёт на съезд: впереди на маршруте лежит съезд этой развязки. */
        exiting: onRamp,
        /** Шоссе развязки и s клина на нём: указатель на носу клина ставится по ним. */
        host: leg.road,
        goreS: p.divergeS + p.ix.rampGoreS,
        /** Съезд и s клина на нём, если развязка уже положена. */
        ramp: net.junctions.find((j) => j.kind === 'diverge' && j.host === leg.road)?.ramp ?? null,
        rampGoreS: p.ix.rampGoreS,
      };
    }
    return null;
  }

  /** Габарит дороги в плане, с запасом на ширину. Чтобы не проецировать точку на далёкие дороги. */
  const boxes = new WeakMap();
  function boxOf(road) {
    let box = boxes.get(road);
    if (box) return box;
    box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (let s = 0; s <= road.length; s += 10) {
      const p = road.pose(s);
      box.minX = Math.min(box.minX, p.x);
      box.maxX = Math.max(box.maxX, p.x);
      box.minZ = Math.min(box.minZ, p.z);
      box.maxZ = Math.max(box.maxZ, p.z);
    }
    boxes.set(road, box);
    return box;
  }

  /**
   * Точка мира не лежит на асфальте ни одной дороги сети, кроме `except`.
   * `margin` — запас от кромки, метры.
   */
  function clear(x, z, margin = 1, except = null) {
    for (const road of net.all()) {
      if (road === except) continue;
      const box = boxOf(road);
      const pad = 40 + margin;
      if (x < box.minX - pad || x > box.maxX + pad || z < box.minZ - pad || z > box.maxZ + pad) continue;
      // Шире самого широкого сечения (МКАД с полосой торможения) асфальт не бывает.
      const hit = road.path.nearest(x, z, 30 + margin);
      if (!hit || hit.s <= 0 || hit.s >= road.length) continue;
      const span = net.spanOf(road.id);
      if (hit.s < span.from || hit.s > span.to) continue;
      const sec = road.section(hit.s);
      if (hit.lat > sec.left - margin && hit.lat < sec.right + margin) return false;
    }
    return true;
  }

  /** Кэш свободного места сбоку: по сетке 2 м одометра, сбрасывается со сменой маршрута. */
  const freeCache = new Map();
  let freeVersion = -1;

  /**
   * Сколько метров за кромкой дороги маршрута свободно до чужого асфальта, не больше `max`.
   * Откос и декор не ложатся на соседнюю дорогу: у съезда рядом шоссе A, у въезда — B.
   */
  function freeSide(s, side, max = 95) {
    if (freeVersion !== routeVersion) {
      freeCache.clear();
      freeVersion = routeVersion;
    }
    const sign = side < 0 ? -1 : 1;
    const grid = Math.round(s / 2) * 2;
    const key = grid * 2 + (sign > 0 ? 1 : 0);
    const hit = freeCache.get(key);
    if (hit != null) return Math.min(hit, max);
    let free = 95;
    if (nearJunction(grid, 260)) {
      const at = route.at(grid);
      const e = edge(grid, sign);
      for (let d = 1; d <= 95; d += 3) {
        const p = at.road.embed(at.s, e + sign * d);
        if (!clear(p.x, p.z, 0.5, at.road)) {
          free = Math.max(0, d - 2);
          break;
        }
      }
    }
    if (freeCache.size > 4000) freeCache.clear();
    freeCache.set(key, free);
    return Math.min(free, max);
  }

  /**
   * Точка сбоку от дороги маршрута на `depth` метров за кромкой.
   * Null, если она легла на асфальт другой дороги: у съезда рядом шоссе A, у въезда — B.
   */
  function flank(s, side, depth) {
    const sign = side < 0 ? -1 : 1;
    const e = edge(s, sign);
    const lat = e + sign * Math.max(0, Number.isFinite(depth) ? depth : 0);
    const hit = route.at(s);
    const p = hit.road.embed(hit.s, lat);
    if (!clear(p.x, p.z, 1.5, hit.road)) return null;
    return { edge: e, lat };
  }

  /**
   * Точка маршрута внутри развязки: полоса торможения, съезд, разгонная полоса,
   * мост и его горб. Трамплины, эстакады, ремонт и остановки сюда не ставятся.
   */
  function nearJunction(s, margin = 0) {
    const hit = route.at(s);
    if (hit.road.kind === 'ramp') return true;
    const p = net.planOf(hit.road.id);
    if (p) {
      const from = p.divergeS - margin;
      const to = p.divergeS + p.ix.aCrossS + p.ix.humpHalf + margin;
      if (hit.s >= from && hit.s <= to) return true;
    }
    for (const j of net.junctions) {
      if (j.kind === 'merge' && j.host === hit.road) {
        // На B развязка — от моста до конца разгонной полосы.
        if (hit.s <= j.hostTo + margin) return true;
      }
      if (j.kind === 'crossing') {
        if (j.under === hit.road && Math.abs(hit.s - j.underS) < 60 + margin) return true;
        if (j.over === hit.road && Math.abs(hit.s - j.overS) < 60 + margin) return true;
      }
    }
    return false;
  }

  /**
   * Точка маршрута у моста над другой дорогой: в пределах её ширины плюс margin.
   * Здесь не ставят дома и щиты, чтобы с моста было видно нижнее шоссе.
   */
  function nearCrossing(s, margin = 0) {
    const hit = route.at(s);
    for (const j of net.junctions) {
      if (j.kind !== 'crossing') continue;
      if (j.over === hit.road && Math.abs(hit.s - j.overS) < j.under.section(j.underS).right + margin) return true;
      if (j.under === hit.road && Math.abs(hit.s - j.underS) < j.over.section(j.overS).right + margin) return true;
    }
    return false;
  }

  /** Вес вантового моста под маршрутом в точке s: 0 на берегу, 1 на пролёте. */
  function bridgeWeight(s) {
    const hit = route.at(s);
    return hit.road.bridgeWeight(hit.s);
  }

  /** Куски дорог, которых нет на маршруте: их рисуют отдельно. */
  function offRoute() {
    const legs = route.all();
    const out = [];
    for (const road of net.all()) {
      const span = net.spanOf(road.id);
      // Вырезаем из дороги куски, которые уже рисует маршрут.
      let pieces = [{ from: span.from, to: span.to }];
      for (const leg of legs) {
        if (leg.road !== road) continue;
        const a = leg.sFrom;
        const b = leg.sFrom + (leg.odoTo - leg.odoFrom);
        pieces = pieces.flatMap((p) => {
          const res = [];
          if (a > p.from) res.push({ from: p.from, to: Math.min(p.to, a) });
          if (b < p.to) res.push({ from: Math.max(p.from, b), to: p.to });
          return res.filter((r) => r.to - r.from > 1);
        });
      }
      for (const piece of pieces) out.push({ road, from: piece.from, to: piece.to });
    }
    return out;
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
    withLanes,
    randomWithLane,
    nearestLane,
    weights,
    weight,
    dominant,
    cityWeight: (s) => weight(s, CITY),
    mkadWeight: (s) => weight(s, MKAD),
    embankmentWeight: (s) => weight(s, EMBANKMENT),
    interchange,
    nearJunction,
    nearCrossing,
    bridgeWeight,
    onBridge: (s) => bridgeWeight(s) > 0,
    clear,
    flank,
    freeSide,
    offRoute,
    /** Ширина городского шоссе: от неё масштабируются портал и эстакада. */
    nominalWidth: BIOMES[CITY].lanes * BIOMES[CITY].laneWidth,
    /** Номер версии маршрута впереди. Меняется, когда байк ушёл на съезд или вернулся. */
    get version() {
      return routeVersion;
    },
    /** Метры всех прошлых заездов: смена щитов и табличек считается от общего пробега. */
    get odometer() {
      return plan.odometer;
    },
    get net() {
      return net;
    },
    get route() {
      return route;
    },
    get ride() {
      return ride;
    },
    get trip() {
      return trip;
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

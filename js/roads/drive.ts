/* =========================================================================
 * ДОРОГИ: СЕТЬ И БАЙК НА НЕЙ
 * -------------------------------------------------------------------------
 * reset() — сеть от начала координат (или та же, если план не изменился),
 * байк на нуле первого шоссе. step() — каждый кадр: байк сдвигается по сети
 * на прирост одометра, маршрут пересобирается, пределы руля — кромки асфальта
 * под байком, визит биома, чистка сети, сохранение плана.
 * ========================================================================= */
import { RoadNetwork, ZONE_M } from '../engine/road/network.js';
import { Trip } from '../engine/road/trip.js';
import { G } from '../state.js';
import { trackRampChoice } from '../playerStats.js';
import { dominant } from './biomes.js';
import { AHEAD_M, EDGE_MARGIN_M, FIRST_DIVERGE_M, KEEP_RADIUS_M, PRUNE_EVERY_S, SAVE_EVERY_S } from './config.js';
import { logPrune } from './debug.js';
import { rightmostWith } from './lanes.js';
import { noteBiome, persist } from './save.js';
import { odo, world } from './world.js';

export let roadEdgeMax: number;

export let roadEdgeMin: number;

export let START_LANE: number;

export let ROAD_EDGE: number;

let lastOdo = 0;
let saveTimer = 0;
let pruneTimer = 0;
let routeKey = '';
let originId = '';
let builtKey = '';

function rebuildRoute(): void {
  const { net, trip, ride, route } = world;
  if (!net || !trip || !ride) return;
  route.build(net, trip, ride, odo(), AHEAD_M);
  const key = route
    .all()
    .map((leg) => `${leg.road.id}@${Math.round(leg.odoFrom)}`)
    .join('|');
  if (key !== routeKey) {
    routeKey = key;
    world.version += 1;
  }
}

/** Пределы руля — кромки асфальта под байком, со вспомогательной полосой, если она есть. */
function applyLimits(): void {
  const sec = world.route.section(odo());
  roadEdgeMin = sec.left + EDGE_MARGIN_M;
  roadEdgeMax = sec.right - EDGE_MARGIN_M;
  ROAD_EDGE = Math.max(Math.abs(roadEdgeMin), roadEdgeMax);
}

function planKey(): string {
  const plan = world.plan;
  return `${plan.biome}|${plan.visits.join(',')}|${Math.floor(plan.odometer / ZONE_M)}`;
}

/** Байк снова на нуле той же сети. Развязку заново не кладём. */
function seatAtOrigin(): void {
  if (!world.net) return;
  const first = world.net.get(originId);
  world.ride = { roadId: first.id, s: 0, lat: 0 };
  world.trip = new Trip(world.net, world.ride);
  lastOdo = 0;
  saveTimer = 0;
  pruneTimer = 0;
  START_LANE = rightmostWith(first.section(0)).offset;
  rebuildRoute();
  applyLimits();
}

/**
 * Новая сеть от начала координат: заезд начинается на шоссе текущего биома.
 * Пока биом, визиты и зона те же и старт не выброшен, сеть меню остаётся:
 * клик «Старт» не строит развязку второй раз.
 */
export function reset(): void {
  const key = planKey();
  if (world.net && originId && key === builtKey && world.net.has(originId)) {
    world.net.unpinAll();
    seatAtOrigin();
    return;
  }
  const plan = world.plan;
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

/** Выбрасывает дороги, которых не видно и куда байк уже не поедет. */
function pruneNetwork(): void {
  const { net, trip, ride } = world;
  if (!net || !trip || !ride) return;
  const keep = trip.roadIds();
  for (const leg of world.route.all()) keep.add(leg.road.id);
  const p = world.route.embed(G.playerS, G.laneOffset);
  const dropped = net.prune(keep, ride.roadId, p.x, p.z, KEEP_RADIUS_M);
  if (dropped.length) logPrune({ odo: Math.round(odo()), current: ride.roadId, kept: [...keep], dropped });
}

/**
 * Сдвигает байка по сети на столько, на сколько вырос одометр.
 * На переходе на другую дорогу lat байка пересчитывается в её кадр: мировая точка не прыгает.
 */
export function step(dt = 0): void {
  if (!world.net || !world.ride || !world.trip) reset();
  const { net, ride, trip } = world;
  if (!net || !ride || !trip) return;

  const ds = odo() - lastOdo;
  lastOdo = odo();
  const moved = net.advance({ ...ride, lat: G.laneOffset }, ds);
  for (const event of moved.events) {
    trip.record(event);
    // Сдвиг кадра — для чужой цели. Смещение байка уже в ride: полоса ушла вбок или сменилась дорога.
    if (G.laneAssistTarget != null) G.laneAssistTarget += event.shift;
    // Байк ушёл с шоссе на съезд развязки.
    if (event.kind === 'diverge') trackRampChoice();
  }
  G.laneOffset = moved.ride.lat;
  world.ride = moved.ride;
  rebuildRoute();
  applyLimits();
  noteBiome(dominant(G.playerS));

  pruneTimer += dt;
  if (pruneTimer > PRUNE_EVERY_S) {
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

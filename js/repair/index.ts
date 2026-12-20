import { worldMeters } from '../engine/ride/bike.js';
import { resolveVehicleProfile } from '../engine/ride/chassis.js';
import {
  repairAllowed,
  repairCollision,
  repairMark,
  repairQueueCount,
  repairQueueTargets,
  repairSiteClear,
} from '../engine/world/repair.js';
import type { RepairEvent, RepairSpawnOptions, TrafficCar } from '../game-state.js';
import { exitPool } from '../economy/stops/models.js';
import { G } from '../state.js';
import { buildRepairSlots } from './site.js';
import { runStream } from '../engine/random.js';
import { pushEvent } from '../effects.js';
import { selectedBike } from '../catalog.js';
import { handleAccident } from '../economy/accident.js';
import { resetTrafficVehicle } from '../traffic/spawn.js';
import { placeOnRoad } from '../road.js';
import { biomeDominant } from '../biome.js';
import { BIOMES } from '../engine/world/biomes.js';

export let repairNextS: number;

export let repairProgress: number;

/** Случайность подсистемы «repair»: свой поток от зерна заезда. */
const repairRandom = runStream('repair');

/**
 * Ремонт дороги: один активный участок на попутной полосе города или МКАД.
 * Площадку (щиты, конусы, рабочие, экскаватор) строит site.js.
 * Счётчик копится только там. Провал лежит на полотне: лента дороги сплошная,
 * поэтому яма читается тёмным пятном и обломками, а не дыркой в меше.
 */
function emptyEvent(): RepairEvent {
  return { active: false, s: 0, laneIdx: 0, length: 0, laneOffset: 0, biome: '' };
}

function nextMark(): number {
  return repairMark();
}

function biomeId(): string {
  const index = Number.isInteger(biomeDominant) ? biomeDominant : G.currentBiome;
  const biome = BIOMES[index];
  return biome ? biome.id : '';
}

function biomeIdAt(s: number): string {
  const biome = BIOMES[G.roads.dominant(s)];
  return biome ? biome.id : '';
}

function allowedHere(): boolean {
  return repairAllowed(biomeId());
}

function allowedAt(s: number): boolean {
  return repairAllowed(biomeIdAt(s));
}

function siteBlocked(s: number): boolean {
  return !repairSiteClear(s, {
    junctionAt: (at: number) => G.roads.nearJunction(at, 0),
    allowedAt,
    structures: G.megaStructures.map((ms) => ({
      s: Number(ms.userData.s ?? NaN),
      visible: ms.visible !== false,
    })),
    ramps: G.rampsPool || [],
    stops: exitPool,
    repairs: G.repairPool || [],
  });
}

/** Машины пробки берутся из общего пула, а не создаются заново. */
function seedRepairQueue(s: number, length: number, laneIdx: number, laneOffset: number): number {
  const targets = repairQueueTargets(s, length, laneIdx, repairQueueCount());
  if (!targets.length) return 0;
  const candidates = G.trafficPool.filter((car) => {
    if (car.repairQueued) return false;
    if (car.model.type === 'qute_traffic') return false;
    // Не трогаем машины в кадре: только невидимые впереди или позади игрока.
    return !car.active || (car.s != null && (car.s > G.playerS + 180 || car.s < G.playerS - 60));
  });
  const middle = s - 25;
  // Машины без позиции (вне дороги) — в конец: с s = null сравнение давало NaN.
  const away = (car: TrafficCar) => (car.s == null ? Infinity : Math.abs(car.s - middle));
  candidates.sort((a, b) => away(a) - away(b));
  const used = Math.min(targets.length, candidates.length);
  for (let i = 0; i < used; i++) {
    const car = candidates[i];
    const target = targets[i];
    resetTrafficVehicle(car, target.s, laneOffset);
    car.repairQueued = true;
    car.speedKmh = 0;
    car.changingLane = false;
    car.heading = 0;
    car.nearMissAwarded = false;
    car.jumpedInCurrentJump = false;
    car.retiring = false;
  }
  return used;
}

function releaseRepairQueue() {
  for (const car of G.trafficPool) car.repairQueued = false;
}

/** options нужны только отладке: точная точка, полоса и длина зоны. */
export function spawnRepair(opts: RepairSpawnOptions = {}): boolean {
  if (G.repairEvent.active) return false;
  const forcedS = Number(opts.s);
  const hasForcedS = Number.isFinite(forcedS) && forcedS > 0;
  let s = hasForcedS ? forcedS : G.playerS + 200;
  if (!opts.force && !hasForcedS && !allowedHere()) return false;
  if (!opts.force && G.jumpState.airborne) return false;
  if (!opts.force) {
    // Первая свободная площадка вперёд, а не только фиксированные +200 м.
    for (let attempt = 0; attempt < 6 && siteBlocked(s); attempt++) s += 90;
    if (siteBlocked(s)) return false;
  }
  if (!allowedAt(s)) return false;

  // Полосы дороги маршрута в точке ремонта: только попутные основного хода.
  const withLanes = G.roads.withLanes(s);
  if (!withLanes.length) return false;
  let laneIdx = withLanes[Math.floor(repairRandom() * withLanes.length)].index;
  const forcedLane = opts.laneIdx == null ? NaN : Number(opts.laneIdx);
  if (Number.isInteger(forcedLane)) {
    const lane = withLanes.find((item) => item.index === forcedLane);
    if (lane) laneIdx = lane.index;
  }
  const laneOffset = (withLanes.find((lane) => lane.index === laneIdx) || withLanes[0]).offset;

  const forcedLength = opts.length == null ? NaN : Number(opts.length);
  const length = Number.isFinite(forcedLength)
    ? Math.max(6, Math.min(10, forcedLength))
    : 6 + repairRandom() * 4;
  const slot = G.repairPool.find((item) => !item.active);
  if (!slot) return false;

  slot.active = true;
  slot.s = s;
  slot.laneIdx = laneIdx;
  slot.lateralOffset = laneOffset;
  slot.length = length;
  slot.group.visible = true;
  slot.group.scale.set(1, 1, length / 8);
  G.repairEvent = {
    active: true,
    s,
    laneIdx,
    length,
    laneOffset,
    biome: biomeIdAt(s)
  };
  seedRepairQueue(s, length, laneIdx, laneOffset);
  pushEvent({ kind: 'bad', value: 'Ремонт', label: 'впереди · сужение', long: true });
  return true;
}

/** Попадание в яму в мировых метрах поперёк дороги, как и сама отрисовка. */
function checkRepairCollision(playerS: number, playerWorldLat: number, halfW = 1.7): boolean {
  const ev = G.repairEvent;
  if (!ev.active) return false;
  const siteLat = G.roads.nearestLane(ev.s, ev.laneOffset);
  return repairCollision(playerS, playerWorldLat, ev.s, siteLat, ev.length, halfW);
}

export function updateRepair(dt: number, now: number): void {
  if (G.started && !G.ended && allowedHere()) {
    // Считаем те же метры, что проехал байк: со скоростью мира, а не спидометра.
    repairProgress += worldMeters(G.speed, dt);
  }
  if (G.started && !G.ended && !G.repairEvent.active && allowedHere() && repairProgress >= repairNextS) {
    if (spawnRepair()) {
      repairProgress = 0;
      repairNextS = nextMark();
    }
  }

  const ev = G.repairEvent;
  const slot = ev.active ? G.repairPool.find((item) => item.active && item.s === ev.s) : null;
  if (!slot) return;

  if (slot.s < G.playerS - 100) {
    slot.active = false;
    slot.group.visible = false;
    releaseRepairQueue();
    G.repairEvent = emptyEvent();
    return;
  }

  // Если маршрут впереди сменил дорогу, ремонт садится на ближайшую попутную.
  slot.lateralOffset = G.roads.nearestLane(slot.s, slot.lateralOffset);
  ev.laneOffset = slot.lateralOffset;
  placeOnRoad(slot.group, slot.s, slot.lateralOffset, 0);
  const dist = Math.abs(slot.s - G.playerS);
  slot.near.visible = dist < 150;
  const wave = Math.sin(now * 0.001);
  for (const worker of slot.workers) {
    worker.head.rotation.y = wave * 0.35;
    worker.arm.rotation.x = wave * 0.5;
  }
  slot.digger.boom.rotation.x = Math.sin(now * 0.0005) * 0.18;

  if (!G.started || G.ended || (G.jumpState.airborne)) return;
  if (G.accidentCooldown > 0 || G.uiModal) return;
  const bikeLat = G.laneOffset;
  const half = resolveVehicleProfile(selectedBike()).hitHalfWidthM;
  if (!checkRepairCollision(G.playerS, bikeLat, 1.7 + half)) return;
  G.accidentCooldown = 2.5;
  handleAccident(null);
}

export function resetRepair(): void {
  for (const slot of G.repairPool) {
    slot.active = false;
    slot.group.visible = false;
  }
  releaseRepairQueue();
  G.repairEvent = emptyEvent();
  repairProgress = 0;
  repairNextS = nextMark();
}

/** Площадки ремонта в сцене и первая отметка, где он появится. */
export function initRepair(): void {
  repairProgress = 0;
  repairNextS = nextMark();
  G.repairEvent = emptyEvent();
  G.repairPool = buildRepairSlots(2);
}

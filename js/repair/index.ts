import { selectedBike } from '../catalog.js';
import { handleAccident } from '../economy/accident.js';
import { exitPool } from '../economy/stops/models.js';
import { pushEvent } from '../effects/feed.js';
import { runStream } from '../engine/random.js';
import { worldMeters } from '../engine/ride/bike.js';
import { resolveVehicleProfile } from '../engine/ride/chassis.js';
import { BIOMES } from '../engine/world/biomes.js';
import {
  repairAllowed,
  repairCollision,
  repairMark,
  repairQueueCount,
  repairSiteClear,
  repairStopS,
} from '../engine/world/repair.js';
import type { TrafficCar } from '../game-state.js';
import { t } from '../i18n/index.js';
import { lodDistanceTo } from '../render/focus.js';
import { trackAnchor } from '../roads/anchor.js';
import { G } from '../state.js';
import { megaStructures, rampsPool } from '../structures.js';
import { resetTrafficVehicle } from '../traffic/spawn.js';
import { buildRepairModel, type RepairModel } from './site.js';
import { repair } from './state.js';

/** Случайность подсистемы «repair»: свой поток от зерна заезда. */
const repairRandom = runStream('repair');

/** Сколько метров города и МКАД осталось до следующего ремонта. */
export let repairLeftM: number;

/** Площадка: щиты, конусы, рабочие, экскаватор. Одна — двух ремонтов сразу не бывает. */
let model: RepairModel;

const SPAWN_AHEAD_M = 200;
const SPAWN_STEP_M = 90;
const SPAWN_TRIES = 6;
/** Проехали дальше этого — ремонт убирается, метры. */
const BEHIND_M = 100;
const NEAR_LOD_M = 150;
/** Полуширина ямы, метры. */
const PIT_HALF_WIDTH_M = 1.7;

const allowedAt = (s: number): boolean => repairAllowed(BIOMES[G.roads.dominant(s)].id);

const siteClear = (s: number): boolean =>
  repairSiteClear(s, {
    junctionAt: (at) => G.roads.nearJunction(at, 0),
    allowedAt,
    structures: megaStructures.map((ms) => ({ s: ms.userData.s as number, visible: ms.visible })),
    ramps: rampsPool,
    stops: exitPool,
  });

/** Первая свободная площадка впереди. null — в окне поиска места нет. */
function findSite(): number | null {
  for (let i = 0; i < SPAWN_TRIES; i++) {
    const s = G.playerS + SPAWN_AHEAD_M + i * SPAWN_STEP_M;
    if (siteClear(s)) return s;
  }
  return null;
}

/** Машины пробки берутся из общего пула, а не создаются заново. */
function seedQueue(s: number, length: number, lat: number): void {
  const middle = s - 25;
  // Машины без позиции на маршруте — в конец.
  const away = (car: TrafficCar) => (car.s == null ? Infinity : Math.abs(car.s - middle));
  G.trafficPool
    .filter(
      (car) =>
        car.model.type !== 'qute_traffic' &&
        // Не трогаем машины в кадре: только невидимые, впереди или позади игрока.
        (!car.active || (car.s != null && (car.s > G.playerS + 180 || car.s < G.playerS - 60)))
    )
    .sort((a, b) => away(a) - away(b))
    .slice(0, repairQueueCount())
    .forEach((car, rank) => {
      resetTrafficVehicle(car, repairStopS(s, length, rank), lat);
      car.repairQueued = true;
      car.speedKmh = 0;
    });
}

/** Ставит ремонт впереди. `forcedS` — точное место без проверки соседей, для отладки. */
export function spawnRepair(forcedS?: number): boolean {
  if (repair.site) return false;
  const s = forcedS ?? findSite();
  if (s == null || !allowedAt(s)) return false;
  // Полосы дороги маршрута в точке ремонта: только попутные основного хода.
  const lanes = G.roads.withLanes(s);
  if (!lanes.length) return false;
  const lat = lanes[Math.floor(repairRandom() * lanes.length)].offset;
  const length = 6 + repairRandom() * 4;

  const anchor = G.roads.anchorAt(s, lat);
  repair.site = { anchor, s, length, hit: false };
  G.roads.placeAtAnchor(model.group, anchor);
  model.group.scale.z = length / 8;
  model.group.visible = true;
  seedQueue(s, length, lat);
  pushEvent({ kind: 'bad', value: t('feedRepairValue'), label: t('feedRepairLabel'), long: true });
  return true;
}

function removeRepair(): void {
  repair.site = null;
  model.group.visible = false;
  for (const car of G.trafficPool) car.repairQueued = false;
}

function animateSite(now: number): void {
  const { x, z } = model.group.position;
  model.near.visible = lodDistanceTo(x, z) < NEAR_LOD_M;
  const wave = Math.sin(now * 0.001);
  for (const worker of model.workers) {
    worker.head.rotation.y = wave * 0.35;
    worker.arm.rotation.x = wave * 0.5;
  }
  model.boom.rotation.x = Math.sin(now * 0.0005) * 0.18;
}

export function updateRepair(dt: number, now: number): void {
  if (G.started && !repair.site && allowedAt(G.playerS)) {
    // Считаем те же метры, что проехал байк: со скоростью мира, а не спидометра.
    repairLeftM -= worldMeters(G.speed, dt);
    if (repairLeftM <= 0 && !G.jumpState.airborne && spawnRepair()) repairLeftM = repairMark();
  }

  const { site } = repair;
  if (!site) return;
  const { odo, stale } = trackAnchor(site.anchor, BEHIND_M);
  if (stale) {
    removeRepair();
    return;
  }
  site.s = odo;
  animateSite(now);

  if (odo == null || site.hit || !G.started || G.jumpState.airborne || G.accidentCooldown > 0) return;
  const halfW = PIT_HALF_WIDTH_M + resolveVehicleProfile(selectedBike()).hitHalfWidthM;
  if (!repairCollision(G.playerS, G.laneOffset, odo, site.anchor.lat, site.length, halfW)) return;
  site.hit = true;
  handleAccident(null);
}

export function resetRepair(): void {
  removeRepair();
  repairLeftM = repairMark();
}

/** Площадка ремонта в сцене и первая отметка, где он появится. */
export function initRepair(): void {
  model = buildRepairModel();
  resetRepair();
}

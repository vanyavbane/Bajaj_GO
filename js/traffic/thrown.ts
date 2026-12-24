/* =========================================================================
 * ТРАФИК: БРОШЕННЫЕ ПРЕДМЕТЫ
 * -------------------------------------------------------------------------
 * Модели создаются один раз и ходят по кругу. Полёт и попадание —
 * engine/traffic/thrown.ts, здесь бросок из окна, меши и последствия.
 * ========================================================================= */

import * as THREE from 'three';
import { playSfx } from '../audio/sfx.js';
import { pushEvent } from '../effects/feed.js';
import { spawnImpactParticles } from '../effects/particles.js';
import { clamp } from '../engine/math.js';
import { SweptGap } from '../engine/traffic/contact.js';
import { driverRandom } from '../engine/traffic/driver.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import { leadThrow, stepThrown, type Thrown, type ThrownKind, throwItem, thrownHit } from '../engine/traffic/thrown.js';
import type { TrafficCar } from '../game-state.d.ts';
import { t } from '../i18n/index.js';
import { THROWN_MODELS } from '../models/thrown.js';
import { G } from '../state.js';
import { crashGame } from '../ui/runEnd.js';
import { carBox } from './carBox.js';
import { hitTraffic } from './thrownHits.js';
import { clearVisor, splatVisor } from './visor.js';

interface Slot {
  mesh: THREE.Group;
  /** Номер модели в THROWN_MODELS. */
  variant: number;
  item: Thrown | null;
  gap: SweptGap;
  /** Машины, которые этот предмет уже ударил. */
  felt: Set<TrafficCar>;
  /** Дорога под предметом: по ней он знает высоту земли. */
  roadId: string;
  roadS: number;
}

/** Место в пуле берётся по кругу: занятое — самое старое. */
interface Pool {
  slots: Slot[];
  next: number;
}

function makePool(kind: ThrownKind, size: number): Pool {
  // Модель каждого вида строится один раз, копии делят геометрию и материалы.
  const models = THROWN_MODELS[kind].map((build) => build());
  const slots = Array.from({ length: size }, (_, i) => {
    const variant = i % models.length;
    const mesh = models[variant]!.clone();
    mesh.visible = false;
    G.scene.add(mesh);
    return { mesh, variant, item: null, gap: new SweptGap(), felt: new Set<TrafficCar>(), roadId: '', roadS: 0 };
  });
  return { slots, next: 0 };
}

let pools: Record<ThrownKind, Pool>;

export function initThrown(): void {
  pools = { trash: makePool('trash', 9), kettlebell: makePool('kettlebell', 3) };
}

/** Куда летит предмет: вбок к байку, вдоль дороги, и доля скорости машины (вдоль дороги). */
function aim(kind: ThrownKind, oncoming: boolean): { side: number; along: number; carry: number } {
  if (kind === 'kettlebell') return { side: 0.85, along: -0.52, carry: -0.55 };
  return { side: 0.92, along: oncoming ? -0.35 : 0.35, carry: oncoming ? -0.35 : 0.35 };
}

/** Доля бросков не в игрока, а в соседнюю машину, если до неё можно добросить. */
const AT_TRAFFIC = 0.5;
/** Дальше этого от водителя соседа не замечают, м. */
const MARK_REACH_M = 60;

/** Скорость броска в ближайшую машину, до которой можно добросить. Позади байка не бросают: игрок не увидит. */
function aimAtTraffic(thrower: TrafficCar, kind: ThrownKind, from: THREE.Vector3): Thrown['vel'] | null {
  if (driverRandom() >= AT_TRAFFIC) return null;
  const own = carBox(thrower);
  let best: Thrown['vel'] | null = null;
  let nearest = MARK_REACH_M;
  for (const car of G.trafficPool) {
    if (car === thrower || !car.active || car.s == null || car.s < G.playerS) continue;
    if (car.motoCrash || isKnockedOver(car.oncoming)) continue;
    const at = car.model.root.position;
    const dist = Math.hypot(at.x - from.x, at.z - from.z);
    if (dist >= nearest) continue;
    const mark = carBox(car);
    const vel = leadThrow(kind, from, own, { ...mark, y: mark.y + mark.roofHeight * 0.65 });
    if (!vel) continue;
    nearest = dist;
    best = vel;
  }
  return best;
}

const _window = new THREE.Vector3();
const _from = new THREE.Vector3();

/** Водитель бросает предмет из окна: в байк или в соседнюю машину. */
export function throwFromCar(car: TrafficCar, odo: number, kind: ThrownKind, oncoming: boolean): void {
  const { root, driverSeat } = car.model;
  root.updateMatrixWorld();
  root.localToWorld(_window.copy(driverSeat));
  const groundY = root.position.y;
  _window.y = Math.max(groundY + 0.5, _window.y);

  const at = G.roads.embed(odo, car.lateralOffset);
  const bike = G.bikeRoot.position;
  const toBike = (bike.x - _window.x) * at.rx + (bike.z - _window.z) * at.rz >= 0 ? 1 : -1;
  const { side, along, carry } = aim(kind, oncoming);
  const carrySpeed = (car.speedKmh / 3.6) * carry;

  const pool = pools[kind];
  const slot = pool.slots[pool.next]!;
  pool.next = (pool.next + 1) % pool.slots.length;
  slot.gap = new SweptGap();
  slot.felt.clear();
  slot.roadId = car.roadId;
  slot.roadS = car.roadS;
  const aimed = aimAtTraffic(car, kind, _window);
  slot.item = throwItem({
    kind,
    aimed,
    from: _window,
    groundY,
    dirX: at.rx * toBike * side + at.fx * along,
    dirZ: at.rz * toBike * side + at.fz * along,
    carryX: at.fx * carrySpeed,
    carryZ: at.fz * carrySpeed,
  });
  slot.mesh.visible = true;
  if (kind === 'kettlebell') announceKettlebell(t(aimed ? 'feedKettleAside' : 'feedKettleFly'));
}

function announceKettlebell(label: string): void {
  pushEvent({ kind: 'bad', key: 'kettlebell', value: t('feedKettlebell'), label, level: 3, long: true });
}

function hitByKettlebell(): void {
  clearVisor();
  spawnImpactParticles(G.bikeRoot.position);
  announceKettlebell(t('feedKettleHit'));
  crashGame(G.speed);
}

function hitByTrash(item: Thrown, variant: number): void {
  item.vel.y = Math.max(item.vel.y, 3.2);
  item.vel.x = (item.pos.x >= G.bikeRoot.position.x ? 1 : -1) * 4.5;
  G.jumpState.wobbleTimer = Math.max(G.jumpState.wobbleTimer || 0, 0.35);
  splatVisor(variant);
  playSfx('scrape');
  pushEvent({ kind: 'info', key: 'driver_trash', value: t('feedTrash'), label: t('feedTrashLabel'), level: 1 });
}

function hide(slot: Slot): void {
  slot.item = null;
  slot.felt.clear();
  slot.mesh.visible = false;
}

/** Земля под предметом: от машины он отлетает далеко, а дорога идёт в гору. */
function settleGround(slot: Slot, item: Thrown): void {
  if (!G.roads.net.has(slot.roadId)) return;
  const road = G.roads.net.get(slot.roadId);
  const at = road.pose(slot.roadS);
  const along = (item.pos.x - at.x) * at.fx + (item.pos.z - at.z) * at.fz;
  slot.roadS = clamp(slot.roadS + along, road.from + 1, road.to - 1);
  item.groundY = road.pose(slot.roadS).y;
}

function stepSlot(slot: Slot, dt: number, playerHalfW: number): void {
  const { item, mesh } = slot;
  if (!item) return;
  settleGround(slot, item);
  _from.copy(item.pos);
  if (!stepThrown(item, dt)) {
    hide(slot);
    return;
  }
  hitTraffic(item, _from, slot.felt, dt);
  mesh.position.copy(item.pos);
  mesh.rotation.set(item.rot.x, item.rot.y, item.rot.z);

  const bike = G.bikeRoot.position;
  const distM = slot.gap.step(item.pos.x - bike.x, item.pos.z - bike.z);
  // После аварии предметы долетают, но уже никого не бьют.
  if (G.ended) return;
  const hit = thrownHit(item, {
    distM,
    height: G.jumpState.height,
    speed: G.speed,
    playerHalfW,
    cooldown: G.accidentCooldown,
  });
  if (!hit) return;
  item.spent = true;
  if (hit === 'crash') hitByKettlebell();
  else hitByTrash(item, slot.variant);
}

function eachSlot(fn: (slot: Slot) => void): void {
  for (const pool of Object.values(pools)) pool.slots.forEach(fn);
}

export function updateThrown(dt: number, playerHalfW: number): void {
  eachSlot((slot) => stepSlot(slot, dt, playerHalfW));
}

export function resetThrown(): void {
  eachSlot(hide);
  for (const pool of Object.values(pools)) pool.next = 0;
}

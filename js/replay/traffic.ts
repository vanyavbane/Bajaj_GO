/* =========================================================================
 * REPLAY: ТРАФИК, УПАВШИЕ МОТОЦИКЛЫ И ПЕРЕСЧЁТ LOD
 * -------------------------------------------------------------------------
 * Ставит машины по записанным позам, управляет рэгдоллом упавших
 * мотоциклов трафика и пересчитывает LOD трафика на каждом кадре реплея
 * (включая паузу и свободный полёт FPV-дрона).
 * ========================================================================= */
import * as THREE from 'three';
import { interpolatePoseInto, lerpNum, type ReplayPose, slerpPoseInto } from '../engine/replay/interp.js';
import type { TrafficCar } from '../game-state.d.ts';
import { lodDistanceTo } from '../render/focus.js';
import { G } from '../state.js';
import { updateTrafficHeadlights } from '../traffic/headlights.js';
import { clearHeadGlow, clearOncomingBlinker, poseDoor, showDetail } from '../traffic/look.js';
import { resetMotoCrash } from '../traffic/motoCrash.js';
import type { ReplayFrame, ReplayTrafficCar } from './types.js';
import { RESEAT_M } from './scenery.js';

export interface ReplayTrafficStats {
  total: number;
  hiDetail: number;
  loDetail: number;
  hidden: number;
}

const scratchPoseA: ReplayPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
const scratchPoseOut: ReplayPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
const scratchMotoOffset = new THREE.Vector3();

const usedPool: boolean[] = [];
const carFlow: (1 | -1)[] = [];
const carHeadGlow: boolean[] = [];
const carMotoDetached: boolean[] = [];

const stats: ReplayTrafficStats = {
  total: 0,
  hiDetail: 0,
  loDetail: 0,
  hidden: 0,
};

function findNextCar(list: readonly ReplayTrafficCar[], poolIdx: number): ReplayTrafficCar | null {
  for (let i = 0; i < list.length; i++) {
    if (list[i].poolIdx === poolIdx) return list[i];
  }
  return null;
}

function placeTrafficMeshFromPose(object: THREE.Object3D, centerY: number, pose: ReplayPose): void {
  object.quaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
  scratchMotoOffset.set(0, centerY, 0).applyQuaternion(object.quaternion);
  object.position.set(pose.x - scratchMotoOffset.x, pose.y - scratchMotoOffset.y, pose.z - scratchMotoOffset.z);
}

function applyFallenTrafficMoto(
  car: TrafficCar,
  poolIdx: number,
  a: NonNullable<ReplayTrafficCar['motoCrash']>,
  b: ReplayTrafficCar['motoCrash'] | null,
  alpha: number
): void {
  const riderGroup = car.model.riderGroup;
  if (riderGroup && riderGroup.parent !== G.scene) {
    G.scene.attach(riderGroup);
    carMotoDetached[poolIdx] = true;
  }
  const bikePose = interpolatePoseInto(a.bike, b ? b.bike : null, alpha, scratchPoseOut);
  if (bikePose) placeTrafficMeshFromPose(car.model.root, 0.52, bikePose);
  const riderPose = interpolatePoseInto(a.rider, b ? b.rider : null, alpha, scratchPoseA);
  if (riderGroup && riderPose) {
    placeTrafficMeshFromPose(riderGroup, 0.92, riderPose);
    riderGroup.visible = true;
  }
  car.model.root.visible = true;
  car.model.hiDetail.visible = true;
  car.model.loDetail.visible = false;
}

/** Очищает транзиентные флаги пула трафика при входе в реплей. */
export function prepareReplayTraffic(): void {
  const pool = G.trafficPool;
  carMotoDetached.length = pool.length;
  for (let i = 0; i < pool.length; i++) {
    const car = pool[i];
    carMotoDetached[i] = false;
    resetMotoCrash(car);
    car.model.alertSprite.visible = false;
    if (car.model.crazyVisual) car.model.crazyVisual.root.visible = false;
    clearOncomingBlinker(car);
    clearHeadGlow(car);
  }
}

/** Возвращает отцепленных райдеров трафика и сбрасывает счётчики при выходе из реплея. */
export function resetReplayTraffic(): void {
  const pool = G.trafficPool;
  for (let i = 0; i < pool.length; i++) {
    if (carMotoDetached[i]) {
      resetMotoCrash(pool[i]);
      carMotoDetached[i] = false;
    }
  }
  stats.total = 0;
  stats.hiDetail = 0;
  stats.loDetail = 0;
  stats.hidden = 0;
}

/** Применяет кадр трафика из записи. */
export function applyReplayTraffic(f0: ReplayFrame, f1: ReplayFrame, alpha: number, stepDt: number): void {
  const pool = G.trafficPool;
  usedPool.length = pool.length;
  carFlow.length = pool.length;
  carHeadGlow.length = pool.length;
  carMotoDetached.length = pool.length;
  usedPool.fill(false);
  stats.total = 0;

  for (const a of f0.traffic) {
    const i = a.poolIdx;
    const car = pool[i];
    if (!car) continue;
    usedPool[i] = true;
    carFlow[i] = a.flow;
    carHeadGlow[i] = a.headGlow;
    stats.total += 1;

    const next = findNextCar(f1.traffic, i);
    if (a.motoCrash) {
      applyFallenTrafficMoto(car, i, a.motoCrash, next?.motoCrash ?? null, alpha);
      continue;
    }
    if (carMotoDetached[i]) {
      resetMotoCrash(car);
      carMotoDetached[i] = false;
    }

    // За кадр машина переехала далеко — это уже другая машина на том же месте пула.
    const b = next && Math.hypot(next.x - a.x, next.z - a.z) < RESEAT_M ? next : a;
    const pose = slerpPoseInto(a, b, alpha, scratchPoseOut);
    const { root } = car.model;
    root.position.set(pose.x, pose.y, pose.z);
    root.quaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
    root.visible = true;
    car.steerAngle = lerpNum(a.steerAngle, b.steerAngle, alpha);
    car.driver.doorAngle = lerpNum(a.doorAngle, b.doorAngle, alpha);
    showDetail(car, lodDistanceTo(pose.x, pose.z), (a.speedKmh / 3.6) * stepDt, a.flow, a.headGlow);
    poseDoor(car);
  }

  for (let i = 0; i < pool.length; i++) {
    if (!usedPool[i]) {
      if (carMotoDetached[i]) {
        resetMotoCrash(pool[i]);
        carMotoDetached[i] = false;
      }
      pool[i].model.root.visible = false;
    }
  }
}

/**
 * Пересчёт LOD трафика в реплее после обновления камеры на КАЖДОМ кадре (включая паузу).
 * Гарантирует, что машины вокруг летящего райдера и перед FPV-дроном/орбитой сразу грузятся в hi-detail.
 */
export function refreshReplayTrafficLod(): void {
  const pool = G.trafficPool;
  stats.hiDetail = 0;
  stats.loDetail = 0;
  stats.hidden = 0;
  for (let i = 0; i < pool.length; i++) {
    if (!usedPool[i]) continue;
    const car = pool[i];
    if (carMotoDetached[i]) {
      car.model.root.visible = true;
      car.model.hiDetail.visible = true;
      car.model.loDetail.visible = false;
      stats.hiDetail += 1;
      continue;
    }
    const pos = car.model.root.position;
    const dist = lodDistanceTo(pos.x, pos.z);
    car.model.root.visible = true;
    showDetail(car, dist, 0, carFlow[i] ?? 1, carHeadGlow[i] ?? false);
    if (!car.model.root.visible) stats.hidden += 1;
    else if (car.model.hiDetail.visible) stats.hiDetail += 1;
    else stats.loDetail += 1;
  }
  updateTrafficHeadlights(true);
}

/** Копия счётчиков трафика и LOD для диагностики реплея. */
export function getReplayTrafficStats(): ReplayTrafficStats {
  return { ...stats };
}

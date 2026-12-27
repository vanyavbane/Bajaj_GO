/* =========================================================================
 * REPLAY: ТРАФИК, УПАВШИЕ МОТОЦИКЛЫ И ПЕРЕСЧЁТ LOD
 * -------------------------------------------------------------------------
 * Ставит записанный трафик на дорожную сеть (или по мировой позе/кватерниону,
 * если дорога уже вычищена pruneNetwork), управляет рэгдоллом упавших
 * мотоциклов трафика и пересчитывает LOD трафика на каждом кадре реплея
 * (включая паузу и свободный полёт FPV-дрона).
 * ========================================================================= */
import * as THREE from 'three';
import { angleLerp, interpolatePoseInto, lerpNum, type ReplayPose, slerpPoseInto } from '../engine/replay/interp.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import type { TrafficCar } from '../game-state.d.ts';
import { lodDistanceTo } from '../render/focus.js';
import { G } from '../state.js';
import { clearHeadGlow, clearOncomingBlinker, poseDoor, showDetail } from '../traffic/look.js';
import { resetMotoCrash } from '../traffic/motoCrash.js';
import { placeCar } from '../traffic/place.js';
import type { ReplayFrame, ReplayTrafficCar } from './record.js';

export interface ReplayTrafficStats {
  total: number;
  onNetwork: number;
  offNetworkFallback: number;
  hiDetail: number;
  loDetail: number;
  hidden: number;
}

const scratchPoseA: ReplayPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
const scratchPoseB: ReplayPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
const scratchPoseOut: ReplayPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
const scratchMotoOffset = new THREE.Vector3();

const usedPool: boolean[] = [];
const carFlow: (1 | -1)[] = [];
const carHeadGlow: boolean[] = [];
const carMotoDetached: boolean[] = [];

const stats: ReplayTrafficStats = {
  total: 0,
  onNetwork: 0,
  offNetworkFallback: 0,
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
  stats.onNetwork = 0;
  stats.offNetworkFallback = 0;
  stats.hiDetail = 0;
  stats.loDetail = 0;
  stats.hidden = 0;
}

/** Применяет кадр трафика из записи с интерполяцией и честным fallback вне дорожной сетки. */
export function applyReplayTraffic(f0: ReplayFrame, f1: ReplayFrame, alpha: number, stepDt: number): void {
  const rec0 = f0.traffic;
  const rec1 = f1.traffic;
  const pool = G.trafficPool;
  usedPool.length = pool.length;
  carFlow.length = pool.length;
  carHeadGlow.length = pool.length;
  carMotoDetached.length = pool.length;
  for (let i = 0; i < pool.length; i++) usedPool[i] = false;

  const net = G.roads.net;
  stats.total = 0;
  stats.onNetwork = 0;
  stats.offNetworkFallback = 0;

  for (let k = 0; k < rec0.length; k++) {
    const a = rec0[k];
    const car = pool[a.poolIdx];
    if (!car) continue;
    usedPool[a.poolIdx] = true;
    stats.total += 1;

    const b = findNextCar(rec1, a.poolIdx);
    const sameRoad = b !== null && b.roadId === a.roadId;

    car.roadId = a.roadId;
    car.roadS = sameRoad ? lerpNum(a.roadS, b.roadS, alpha) : a.roadS;
    car.s = sameRoad && a.s != null && b.s != null ? lerpNum(a.s, b.s, alpha) : a.s;
    car.lateralOffset = sameRoad ? lerpNum(a.lateralOffset, b.lateralOffset, alpha) : a.lateralOffset;
    car.speedKmh = sameRoad ? lerpNum(a.speedKmh, b.speedKmh, alpha) : a.speedKmh;
    car.heading = sameRoad ? angleLerp(a.heading, b.heading, alpha) : a.heading;
    car.laneYaw = sameRoad ? angleLerp(a.laneYaw, b.laneYaw, alpha) : a.laneYaw;
    car.steerAngle = sameRoad ? lerpNum(a.steerAngle, b.steerAngle, alpha) : a.steerAngle;
    car.motoLean = sameRoad ? lerpNum(a.motoLean, b.motoLean, alpha) : a.motoLean;
    car.rampHeight = sameRoad ? lerpNum(a.rampHeight, b.rampHeight, alpha) : a.rampHeight;
    car.rampPitch = sameRoad ? lerpNum(a.rampPitch, b.rampPitch, alpha) : a.rampPitch;
    car.laneIdx = a.laneIdx;
    car.changingLane = a.changingLane;
    Object.assign(car.oncoming, a.oncoming);
    Object.assign(car.startle, a.startle);
    car.driver.doorAngle = sameRoad ? lerpNum(a.doorAngle, b.doorAngle, alpha) : a.doorAngle;

    const flow: 1 | -1 = Math.cos(car.heading) < 0 ? -1 : 1;
    const headGlow = car.s == null || flow < 0 || isKnockedOver(car.oncoming);
    carFlow[a.poolIdx] = flow;
    carHeadGlow[a.poolIdx] = headGlow;

    if (a.motoCrash) {
      applyFallenTrafficMoto(car, a.poolIdx, a.motoCrash, b?.motoCrash ?? null, alpha);
      stats.onNetwork += 1;
      continue;
    }

    if (carMotoDetached[a.poolIdx]) {
      resetMotoCrash(car);
      carMotoDetached[a.poolIdx] = false;
    }

    if (net.has(car.roadId)) {
      placeCar(car, flow, 0);
      stats.onNetwork += 1;
    } else {
      // Дорога уже вычищена pruneNetwork — ставим машину по записанной мировой позе и кватерниону.
      stats.offNetworkFallback += 1;
      car.model.root.visible = true;
      scratchPoseA.x = a.wx;
      scratchPoseA.y = a.wy;
      scratchPoseA.z = a.wz;
      scratchPoseA.qx = a.qx;
      scratchPoseA.qy = a.qy;
      scratchPoseA.qz = a.qz;
      scratchPoseA.qw = a.qw;
      if (sameRoad && b) {
        scratchPoseB.x = b.wx;
        scratchPoseB.y = b.wy;
        scratchPoseB.z = b.wz;
        scratchPoseB.qx = b.qx;
        scratchPoseB.qy = b.qy;
        scratchPoseB.qz = b.qz;
        scratchPoseB.qw = b.qw;
        slerpPoseInto(scratchPoseA, scratchPoseB, alpha, scratchPoseOut);
      } else {
        Object.assign(scratchPoseOut, scratchPoseA);
      }
      car.model.root.position.set(scratchPoseOut.x, scratchPoseOut.y, scratchPoseOut.z);
      car.model.root.quaternion.set(scratchPoseOut.qx, scratchPoseOut.qy, scratchPoseOut.qz, scratchPoseOut.qw);
    }

    const pos = car.model.root.position;
    const dist = lodDistanceTo(pos.x, pos.z);
    const move = stepDt > 0 ? (car.speedKmh / 3.6) * stepDt : 0;
    showDetail(car, dist, move, flow, headGlow);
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
}

/** Копия счётчиков трафика и LOD для диагностики реплея. */
export function getReplayTrafficStats(): ReplayTrafficStats {
  return { ...stats };
}

/* =========================================================================
 * ТРАФИК: ЛЁГКИЙ РЕГДОЛЛ САМОКАТА
 * -------------------------------------------------------------------------
 * При столкновении самоката трафика с игроком райдер и самокат разъединяются
 * в мировых координатах и разлетаются через общую физику js/engine/ride/ragdoll.ts.
 * В отличие от motoCrash (per-car, без лимита) здесь лёгкий менеджер:
 * не более SCOOTER_CRASH_MAX_ACTIVE активных регдоллов, время жизни ~4 с.
 * Конечности райдера (RiderNodes) покачиваются процедурно во время полёта.
 * ========================================================================= */

import { playSfx } from '../audio/sfx.js';
import { dropBody, type FallenBody, stepFallen } from '../crash/fallenBody.js';
import { spawnImpactParticles } from '../effects/particles.js';
import { clamp } from '../engine/math.js';
import { runStream } from '../engine/random.js';
import { worldMeters } from '../engine/ride/bike.js';
import { type GroundContact, hitWall } from '../engine/ride/ragdoll.js';
import type { Road } from '../engine/road/road.js';
import {
  SCOOTER_CRASH_MAX_ACTIVE,
  SCOOTER_FALLEN_TTL_S,
  SCOOTER_RIDER_SPEC,
  SCOOTER_SCOOTER_SPEC,
} from '../engine/traffic/scooter.js';
import type { TrafficCar } from '../game-state.d.ts';
import { puffSmoke } from '../loop/driftSmoke.js';
import type { RiderNodes } from '../models/scooter/scooterRider.js';
import { getRenderFocus } from '../render/focus.js';
import { G } from '../state.js';

/** Броски принадлежат заезду: сбитый самокат остаётся на дороге. */
const scooterCrashRandom = runStream('scooterCrash');

const CAR_NEAR_M = 14;
const SHOULDER_LIMIT_M = 2.6;
const EXPIRE_BEHIND_M = 160;
const EXPIRE_DIST_M = 440;

interface FallenActor extends FallenBody {
  roadS: number;
  lat: number;
  nextPuff: number;
  /** Базовые позы узлов райдера для регдолл-анимации (только у райдера). */
  pose?: NodePose[];
}

export interface ScooterCrashState {
  age: number;
  roadId: string;
  scooter: FallenActor;
  rider: FallenActor;
}

/** Активные регдоллы самокатов на карте (для лимита SCOOTER_CRASH_MAX_ACTIVE). */
function activeScooterCrashCount(): number {
  let n = 0;
  for (const car of G.trafficPool) if (car.active && car.scooterCrash) n++;
  return n;
}

/* ---------- процедурная анимация конечностей ---------- */

interface NodePose {
  node: { rotation: { x: number; y: number; z: number } };
  rx: number;
  ry: number;
  rz: number;
  /** Фаза колебаний и множитель амплитуды. */
  phase: number;
  gain: number;
}

/** Снять базовые позы узлов и задать фазы/усиления для регдолл-покачивания. */
function captureNodePoses(nodes: RiderNodes): NodePose[] {
  const defs: { node: { rotation: { x: number; y: number; z: number } }; phase: number; gain: number }[] = [
    { node: nodes.torso, phase: 0.0, gain: 0.5 },
    { node: nodes.head, phase: 1.1, gain: 0.7 },
    { node: nodes.upperArmL, phase: 2.2, gain: 1.0 },
    { node: nodes.upperArmR, phase: 3.3, gain: 1.0 },
    { node: nodes.foreArmL, phase: 4.4, gain: 1.2 },
    { node: nodes.foreArmR, phase: 5.5, gain: 1.2 },
    { node: nodes.thighL, phase: 0.7, gain: 0.8 },
    { node: nodes.thighR, phase: 1.8, gain: 0.8 },
    { node: nodes.shinL, phase: 2.9, gain: 1.1 },
    { node: nodes.shinR, phase: 4.0, gain: 1.1 },
  ];
  return defs.map((d) => ({
    node: d.node,
    rx: d.node.rotation.x,
    ry: d.node.rotation.y,
    rz: d.node.rotation.z,
    phase: d.phase,
    gain: d.gain,
  }));
}

/** Лёгкое покачивание рук/ног/торса: амплитуда от скорости и фазы времени. */
function animateRiderNodes(poses: NodePose[], age: number, speed: number, grounded: boolean): void {
  const amp = clamp(speed * 0.05, 0, 1.1) * (grounded ? 0.3 : 1);
  if (amp <= 0.02) return;
  const t = age * 9;
  for (const p of poses) {
    const s = Math.sin(t + p.phase);
    p.node.rotation.x = p.rx + s * 0.28 * p.gain * amp;
    p.node.rotation.y = p.ry + Math.sin(t * 0.7 + p.phase * 1.3) * 0.22 * p.gain * amp;
    p.node.rotation.z = p.rz + Math.sin(t * 0.9 + p.phase * 0.6) * 0.2 * p.gain * amp;
  }
}

/* ---------- триггер / сброс / шаг ---------- */

/** Запустить падение самоката трафика с отделением райдера в ragdoll. */
export function triggerScooterCrash(car: TrafficCar, road: Road, flow: 1 | -1): void {
  if (car.scooterCrash || !car.model.riderGroup) return;
  if (activeScooterCrashCount() >= SCOOTER_CRASH_MAX_ACTIVE) return;

  car.model.hiDetail.visible = true;
  car.model.loDetail.visible = false;
  car.model.root.visible = true;
  car.model.root.updateMatrixWorld(true);

  const riderGroup = car.model.riderGroup;
  G.scene.attach(riderGroup);

  const pose = road.pose(car.roadS);
  const dfx = pose.fx * flow;
  const dfz = pose.fz * flow;
  const speed = Math.max(6, worldMeters(Math.max(car.speedKmh, 24), 1));
  const side = scooterCrashRandom() < 0.5 ? -1 : 1;
  const jitter = () => scooterCrashRandom() - 0.5;
  const actorOf = (fallen: FallenBody): FallenActor => ({
    ...fallen,
    roadS: car.roadS,
    lat: car.lateralOffset,
    nextPuff: 0,
  });

  // Самокат: ниже и тяжелее райдера, улетает меньше и кувыркается вокруг своей оси.
  const scooterActor = actorOf(
    dropBody(
      car.model.root,
      0.3,
      SCOOTER_SCOOTER_SPEC,
      {
        x: dfx * speed * 0.5 - pose.rx * side * 2.0,
        y: 1.2,
        z: dfz * speed * 0.5 - pose.rz * side * 2.0,
      },
      { x: dfx * side * 3.0, y: jitter() * 5, z: dfz * side * 3.0 }
    )
  );

  // Райдер: выше и быстрее, отлетает сильнее в сторону от точки удара.
  const riderActor = actorOf(
    dropBody(
      riderGroup,
      0.95,
      SCOOTER_RIDER_SPEC,
      {
        x: dfx * speed * 0.9 + pose.rx * side * (2.0 + scooterCrashRandom() * 1.8),
        y: 2.4 + Math.min(2.4, speed * 0.05),
        z: dfz * speed * 0.9 + pose.rz * side * (2.0 + scooterCrashRandom() * 1.8),
      },
      { x: dfz * speed * 0.18, y: jitter() * 5, z: -dfx * speed * 0.18 }
    )
  );

  car.scooterCrash = {
    age: 0,
    roadId: car.roadId,
    scooter: scooterActor,
    rider: riderActor,
  };
  car.speedKmh = 0;
  car.changingLane = false;
  car.targetLaneIdx = car.laneIdx;
  car.motoLean = 0;
  car.model.alertSprite.visible = false;

  // Позы узлов фиксируем один раз при запуске: анимация добавляет дельту.
  const nodes = car.model.riderNodes;
  if (nodes) riderActor.pose = captureNodePoses(nodes);

  const p = scooterActor.body.pos;
  spawnImpactParticles(p);
  const focus = getRenderFocus();
  const dist = Math.hypot(p.x - focus.x, p.z - focus.z);
  if (dist < 85) {
    playSfx('jump_land', { volume: clamp(1 - dist / 95, 0.12, 0.65) });
  }
}

/** Вернуть райдера в седло и очистить состояние падения перед респавном/скрытием. */
export function resetScooterCrash(car: TrafficCar): void {
  const { riderGroup, riderSeatPos, riderSeatQuat, hiDetail } = car.model;
  if (riderGroup && riderSeatPos && riderSeatQuat) {
    if (riderGroup.parent !== hiDetail) hiDetail.add(riderGroup);
    riderGroup.position.copy(riderSeatPos);
    riderGroup.quaternion.copy(riderSeatQuat);
    riderGroup.visible = true;
  }
  car.scooterCrash = null;
  car.motoLean = 0;
}

/** Шаг физики упавшего самоката и райдера. True — пора убрать с дороги. */
export function stepScooterCrash(car: TrafficCar, dt: number): boolean {
  const state = car.scooterCrash;
  if (!state) return false;
  state.age += dt;
  if (state.age >= SCOOTER_FALLEN_TTL_S || !G.roads.net.has(state.roadId)) return true;

  const road = G.roads.net.get(state.roadId);
  const focus = getRenderFocus();

  for (const actor of [state.scooter, state.rider]) {
    const { body } = actor;
    const from = road.pose(actor.roadS);
    actor.roadS = clamp(
      actor.roadS + (body.pos.x - from.x) * from.fx + (body.pos.z - from.z) * from.fz,
      road.from + 1,
      road.to - 1
    );
    const at = road.pose(actor.roadS);
    actor.lat = (body.pos.x - at.x) * at.rx + (body.pos.z - at.z) * at.rz;

    const sec = road.section(actor.roadS);
    if (actor.lat < sec.left - SHOULDER_LIMIT_M) {
      hitWall(body, at.rx, at.rz, sec.left - SHOULDER_LIMIT_M - actor.lat);
    } else if (actor.lat > sec.right + SHOULDER_LIMIT_M) {
      hitWall(body, -at.rx, -at.rz, actor.lat - (sec.right + SHOULDER_LIMIT_M));
    }

    const slope = clamp(road.pose(actor.roadS + 0.5).y - road.pose(actor.roadS - 0.5).y, -0.4, 0.4);
    const over = Math.max(sec.left - actor.lat, actor.lat - sec.right);
    const ground: GroundContact = {
      y: at.y,
      slopeX: at.fx * slope,
      slopeZ: at.fz * slope,
      soft: clamp(over / 0.8, 0, 1),
    };

    stepFallen(actor, dt, ground, CAR_NEAR_M, (other) => other === car || !!other.motoCrash || !!other.scooterCrash);

    const slideSpeed = Math.hypot(body.vel.x, body.vel.z);
    if (
      body.grounded &&
      slideSpeed > 3.5 &&
      state.age >= actor.nextPuff &&
      Math.hypot(body.pos.x - focus.x, body.pos.z - focus.z) < 120
    ) {
      actor.nextPuff = state.age + 0.08;
      puffSmoke(body.pos, ground.soft > 0.4 ? 'dust' : 'smoke');
    }
  }

  // Анимация конечностей райдера: лёгкое покачивание по скорости и времени.
  if (state.rider.pose) {
    const rv = state.rider.body.vel;
    animateRiderNodes(state.rider.pose, state.age, Math.hypot(rv.x, rv.y, rv.z), state.rider.body.grounded);
  }

  car.roadS = state.scooter.roadS;
  car.lateralOffset = state.scooter.lat;
  car.s = G.roads.odoOf(state.roadId, car.roadS);

  if (car.s != null && car.s < focus.s - EXPIRE_BEHIND_M) return true;
  const dist = Math.hypot(state.scooter.body.pos.x - focus.x, state.scooter.body.pos.z - focus.z);
  return dist > EXPIRE_DIST_M;
}

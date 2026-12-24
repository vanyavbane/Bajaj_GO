/* =========================================================================
 * ТРАФИК: ПАДЕНИЕ МОТОЦИКЛА И СТОЛКНОВЕНИЯ С УПАВШИМ БАЙКОМ / РАЙДЕРОМ
 * -------------------------------------------------------------------------
 * При столкновении мотоцикла трафика с машиной райдер отцепляется от байка
 * и оба летят/скользят по дороге через общую физику js/engine/ride/ragdoll.ts.
 * Упавший мотоцикл остаётся смертельным препятствием для игрока, а попадание
 * по телу упавшего райдера засчитывается как чирк (без смерти).
 * ========================================================================= */
import * as THREE from 'three';
import { playSfx } from '../audio/sfx.js';
import { spawnImpactParticles } from '../effects/particles.js';
import { clamp } from '../engine/math.js';
import { fxRandom } from '../engine/random.js';
import { worldMeters } from '../engine/ride/bike.js';
import {
  type BodySpec,
  type CarBox,
  createBody,
  type GroundContact,
  hitWall,
  type RagdollBody,
  stepBody,
  type Vec3,
} from '../engine/ride/ragdoll.js';
import type { Road } from '../engine/road/road.js';
import { SweptGap } from '../engine/traffic/contact.js';
import { MOTO_BIKE_SPEC, MOTO_FALLEN_TTL_S, MOTO_RIDER_SPEC } from '../engine/traffic/moto.js';
import type { TrafficCar } from '../game-state.d.ts';
import { puffSmoke } from '../loop/driftSmoke.js';
import { G } from '../state.js';

const CAR_NEAR_M = 14;
const MAX_CAR_HITS = 3;
const SHOULDER_LIMIT_M = 2.6;
const EXPIRE_BEHIND_M = 160;
const EXPIRE_DIST_M = 440;

interface FallenActor {
  body: RagdollBody;
  object: THREE.Object3D;
  center: THREE.Vector3;
  roadS: number;
  lat: number;
  hits: Map<TrafficCar, number>;
  nextPuff: number;
  /** Расстояние до байка игрока. */
  gap: SweptGap;
}

export interface MotoCrashState {
  age: number;
  roadId: string;
  bike: FallenActor;
  rider: FallenActor;
  riderGrazed: boolean;
}

const _offset = new THREE.Vector3();
const _forward = new THREE.Vector3();

function makeFallenActor(
  object: THREE.Object3D,
  center: THREE.Vector3,
  spec: BodySpec,
  roadS: number,
  lat: number,
  vel: Vec3,
  spin: Vec3
): FallenActor {
  const pos = center.clone().applyQuaternion(object.quaternion).add(object.position);
  const q = object.quaternion;
  return {
    body: createBody(spec, pos, vel, spin, { x: q.x, y: q.y, z: q.z, w: q.w }),
    object,
    center,
    roadS,
    lat,
    hits: new Map(),
    nextPuff: 0,
    gap: new SweptGap(),
  };
}

function toCarBox(other: TrafficCar): CarBox {
  const { root, halfLength, halfWidth, roofHeight } = other.model;
  _forward.set(0, 0, -1).applyQuaternion(root.quaternion);
  const flat = Math.hypot(_forward.x, _forward.z) || 1;
  const fx = _forward.x / flat;
  const fz = _forward.z / flat;
  const v = worldMeters(other.speedKmh, 1);
  const { x, y, z } = root.position;
  return { x, y, z, fx, fz, halfLength, halfWidth, roofHeight, vx: fx * v, vz: fz * v };
}

function nearbyCars(self: TrafficCar, actor: FallenActor): TrafficCar[] {
  const { pos } = actor.body;
  const near: TrafficCar[] = [];
  for (const other of G.trafficPool) {
    if (
      other === self ||
      !other.active ||
      !other.model.root.visible ||
      other.motoCrash ||
      (actor.hits.get(other) ?? 0) >= MAX_CAR_HITS
    ) {
      continue;
    }
    const p = other.model.root.position;
    if (Math.abs(p.x - pos.x) < CAR_NEAR_M && Math.abs(p.z - pos.z) < CAR_NEAR_M) near.push(other);
  }
  return near;
}

/** Запустить падение мотоцикла трафика с отделением райдера в ragdoll. */
export function triggerMotoCrash(car: TrafficCar, road: Road, flow: 1 | -1): void {
  if (car.motoCrash || !car.model.riderGroup) return;

  car.model.hiDetail.visible = true;
  car.model.loDetail.visible = false;
  car.model.root.visible = true;
  car.model.root.updateMatrixWorld(true);

  const riderGroup = car.model.riderGroup;
  G.scene.attach(riderGroup);

  const pose = road.pose(car.roadS);
  const dfx = pose.fx * flow;
  const dfz = pose.fz * flow;
  const speed = Math.max(7, worldMeters(Math.max(car.speedKmh, 30), 1));
  const side = fxRandom() < 0.5 ? -1 : 1;
  const jitter = () => fxRandom() - 0.5;

  const bikeActor = makeFallenActor(
    car.model.root,
    new THREE.Vector3(0, 0.52, 0),
    MOTO_BIKE_SPEC,
    car.roadS,
    car.lateralOffset,
    {
      x: dfx * speed * 0.52 - pose.rx * side * 2.2,
      y: 1.4,
      z: dfz * speed * 0.52 - pose.rz * side * 2.2,
    },
    { x: dfx * side * 3.4, y: jitter() * 6, z: dfz * side * 3.4 }
  );

  const riderActor = makeFallenActor(
    riderGroup,
    new THREE.Vector3(0, 0.92, 0),
    MOTO_RIDER_SPEC,
    car.roadS,
    car.lateralOffset,
    {
      x: dfx * speed * 0.88 + pose.rx * side * (1.8 + fxRandom() * 1.6),
      y: 2.3 + Math.min(2.6, speed * 0.06),
      z: dfz * speed * 0.88 + pose.rz * side * (1.8 + fxRandom() * 1.6),
    },
    { x: dfz * speed * 0.16, y: jitter() * 5.5, z: -dfx * speed * 0.16 }
  );

  car.motoCrash = {
    age: 0,
    roadId: car.roadId,
    bike: bikeActor,
    rider: riderActor,
    riderGrazed: false,
  };
  car.speedKmh = 0;
  car.changingLane = false;
  car.targetLaneIdx = car.laneIdx;
  car.motoLean = 0;
  car.model.alertSprite.visible = false;

  const p = bikeActor.body.pos;
  spawnImpactParticles(p);
  const bp = G.bikeRoot.position;
  const dist = Math.hypot(p.x - bp.x, p.z - bp.z);
  if (dist < 85) {
    playSfx('jump_land', { volume: clamp(1 - dist / 95, 0.12, 0.65) });
  }
}

/** Вернуть райдера в седло и очистить состояние падения перед респавном/скрытием. */
export function resetMotoCrash(car: TrafficCar): void {
  const { riderGroup, riderSeatPos, riderSeatQuat, hiDetail } = car.model;
  if (riderGroup && riderSeatPos && riderSeatQuat) {
    if (riderGroup.parent !== hiDetail) hiDetail.add(riderGroup);
    riderGroup.position.copy(riderSeatPos);
    riderGroup.quaternion.copy(riderSeatQuat);
    riderGroup.visible = true;
  }
  car.motoCrash = null;
  car.motoLean = 0;
}

/** Шаг физики упавшего мотоцикла и райдера. True — пора убрать с дороги. */
export function stepMotoCrash(car: TrafficCar, dt: number): boolean {
  const state = car.motoCrash;
  if (!state) return false;
  state.age += dt;
  if (state.age >= MOTO_FALLEN_TTL_S || !G.roads.net.has(state.roadId)) return true;

  const road = G.roads.net.get(state.roadId);
  const bp = G.bikeRoot.position;

  for (const actor of [state.bike, state.rider]) {
    const { body, object } = actor;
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

    const near = nearbyCars(car, actor);
    stepBody(body, dt, ground, near.map(toCarBox));
    if (body.hitBy >= 0) {
      const hitter = near[body.hitBy]!;
      actor.hits.set(hitter, (actor.hits.get(hitter) ?? 0) + 1);
    }

    object.quaternion.set(body.quat.x, body.quat.y, body.quat.z, body.quat.w);
    _offset.copy(actor.center).applyQuaternion(object.quaternion);
    object.position.set(body.pos.x - _offset.x, body.pos.y - _offset.y, body.pos.z - _offset.z);

    const slideSpeed = Math.hypot(body.vel.x, body.vel.z);
    if (
      body.grounded &&
      slideSpeed > 3.5 &&
      state.age >= actor.nextPuff &&
      Math.hypot(body.pos.x - bp.x, body.pos.z - bp.z) < 120
    ) {
      actor.nextPuff = state.age + 0.08;
      puffSmoke(body.pos, ground.soft > 0.4 ? 'dust' : 'smoke');
    }
  }

  car.roadS = state.bike.roadS;
  car.lateralOffset = state.bike.lat;
  car.s = G.roads.odoOf(state.roadId, car.roadS);

  if (car.s != null && car.s < G.playerS - EXPIRE_BEHIND_M) return true;
  const dist = Math.hypot(state.bike.body.pos.x - bp.x, state.bike.body.pos.z - bp.z);
  return dist > EXPIRE_DIST_M;
}

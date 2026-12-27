/* =========================================================================
 * REPLAY: СНИМОК И ВОССТАНОВЛЕНИЕ МИРА
 * -------------------------------------------------------------------------
 * Перед стартом реплея сохраняет живое состояние байка, погоды, камеры и
 * пула трафика, а при выходе возвращает всё обратно без побочных эффектов.
 * Также хранит единую функцию копирования полей движения (`copyMotion`).
 * ========================================================================= */
import type * as THREE from 'three';
import { holdTimeOfDay } from '../atmosphere.js';
import { endReplayCrashPose } from '../crash/index.js';
import { type CrashState, crash } from '../crash/state.js';
import type { GearboxState } from '../engine/ride/gearbox.js';
import type { StuntState } from '../engine/ride/stunts.js';
import type { SuspensionState } from '../engine/ride/suspension.js';
import { type Ride, RoadNetwork, ZONE_M } from '../engine/road/network.js';
import type { RoadPlanState } from '../engine/road/plan.js';
import { RouteView } from '../engine/road/route.js';
import { Trip } from '../engine/road/trip.js';
import type { OncomingState } from '../engine/traffic/oncoming.js';
import type { StartleState } from '../engine/traffic/startle.js';
import type { JumpState } from '../game-state.d.ts';
import { resetPlayerPose } from '../loop/pose.js';
import { type MotionState, motion } from '../loop/state.js';
import { clearReplayFocus } from '../render/focus.js';
import { AHEAD_M, FIRST_DIVERGE_M } from '../roads/config.js';
import { world } from '../roads/world.js';
import { G } from '../state.js';
import { poseDoor } from '../traffic/look.js';
import { syncWeatherVisuals, weather } from '../weather.js';
import type { ReplayRun } from './record.js';

export type MotionSnapshot = Omit<MotionState, 'worldContact'>;

/** Копирует скалярные поля `motion` в отдельный объект (единый список полей для записи и снимка). */
export function copyMotion(src: Readonly<MotionState> = motion): MotionSnapshot {
  return {
    leanAngle: src.leanAngle,
    latAccel: src.latAccel,
    rearSlipAngle: src.rearSlipAngle,
    slideTimer: src.slideTimer,
    swayEnergy: src.swayEnergy,
    draft: src.draft,
    tireSlip: src.tireSlip,
    tractionRatio: src.tractionRatio,
    isBraking: src.isBraking,
    load: src.load,
    settleS: src.settleS,
    windBase: src.windBase,
  };
}

interface TrafficBackup {
  active: boolean;
  visible: boolean;
  hiVisible: boolean;
  loVisible: boolean;
  roadId: string;
  roadS: number;
  s: number | null;
  wx: number;
  wy: number;
  wz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  lateralOffset: number;
  speedKmh: number;
  heading: number;
  laneYaw: number;
  steerAngle: number;
  laneIdx: number;
  changingLane: boolean;
  oncoming: OncomingState;
  startle: StartleState;
  motoLean: number;
  rampHeight: number;
  rampPitch: number;
  doorAngle: number;
}

interface RoadWorldBackup {
  net: RoadNetwork | null;
  trip: Trip | null;
  ride: Ride | null;
  route: RouteView;
  version: number;
  latShift: number;
  plan: RoadPlanState;
}

export interface WorldSnapshot {
  playerS: number;
  laneOffset: number;
  lateralVelocity: number;
  speed: number;
  steerVisual: number;
  slipDriftVel: number;
  accelPitchOffset: number;
  jump: JumpState;
  suspension: SuspensionState | undefined;
  stunt: StuntState;
  gearbox: GearboxState;
  motion: MotionSnapshot;
  weather: { rain: number; cloud: number; wet: number };
  crashPhase: CrashState['phase'];
  cameraParent: THREE.Object3D | null;
  cameraFov: number;
  roadWorld: RoadWorldBackup;
  traffic: TrafficBackup[];
}

export function captureWorldSnapshot(): WorldSnapshot {
  const pool = G.trafficPool;
  const traffic: TrafficBackup[] = new Array(pool.length);
  for (let i = 0; i < pool.length; i++) {
    const car = pool[i];
    const p = car.model.root.position;
    const q = car.model.root.quaternion;
    traffic[i] = {
      active: car.active,
      visible: car.model.root.visible,
      hiVisible: car.model.hiDetail.visible,
      loVisible: car.model.loDetail.visible,
      roadId: car.roadId,
      roadS: car.roadS,
      s: car.s,
      wx: p.x,
      wy: p.y,
      wz: p.z,
      qx: q.x,
      qy: q.y,
      qz: q.z,
      qw: q.w,
      lateralOffset: car.lateralOffset,
      speedKmh: car.speedKmh,
      heading: car.heading,
      laneYaw: car.laneYaw,
      steerAngle: car.steerAngle,
      laneIdx: car.laneIdx,
      changingLane: car.changingLane,
      oncoming: { ...car.oncoming },
      startle: { ...car.startle },
      motoLean: car.motoLean ?? 0,
      rampHeight: car.rampHeight ?? 0,
      rampPitch: car.rampPitch ?? 0,
      doorAngle: car.driver.doorAngle,
    };
  }
  return {
    playerS: G.playerS,
    laneOffset: G.laneOffset,
    lateralVelocity: G.lateralVelocity,
    speed: G.speed,
    steerVisual: G.steerVisual,
    slipDriftVel: G.slipDriftVel,
    accelPitchOffset: G.accelPitchOffset,
    jump: { ...G.jumpState },
    suspension: G.suspension ? { ...G.suspension } : undefined,
    stunt: { ...G.stunt },
    gearbox: { ...G.gearbox },
    motion: copyMotion(),
    weather: { rain: weather.rain, cloud: weather.cloud, wet: weather.wet },
    crashPhase: crash.phase,
    cameraParent: G.camera.parent,
    cameraFov: G.camera.fov,
    roadWorld: {
      net: world.net,
      trip: world.trip,
      ride: world.ride ? { ...world.ride } : null,
      route: world.route,
      version: world.version,
      latShift: world.latShift,
      plan: {
        biome: world.plan.biome,
        visits: world.plan.visits.slice(),
        odometer: world.plan.odometer,
      },
    },
    traffic,
  };
}

/**
 * Если записанный заезд загружен из IndexedDB (после перезагрузки / из архива) или
 * его дороги уже вычистил pruneNetwork в меню, пересобирает детерминированную сеть
 * дорог по `run.roadPlan` и прогоняет по ней траекторию игрока без записи в хранилище.
 */
export function prepareReplayRoadWorld(run: ReplayRun): void {
  const rp = run.roadPlan;
  const frames = run.frames;
  if (!rp || frames.length === 0) return;

  const firstFrame = frames[0];
  const midFrame = frames[Math.floor(frames.length / 2)];
  const lastFrame = frames[frames.length - 1];
  const curNet = world.net;
  const samePlan =
    world.plan.biome === rp.biome && Math.floor(world.plan.odometer / ZONE_M) === Math.floor(rp.odometer / ZONE_M);
  const sampleFrames = [firstFrame, midFrame, lastFrame];
  const allRoadsPresent =
    !!curNet && samePlan && sampleFrames.every((f) => f.traffic.every((car) => curNet.has(car.roadId)));
  if (allRoadsPresent) return;

  // Если кольцевой буфер сдвинулся далеко от s=0, пересборка от нуля может не знать прошлых развилок.
  if (firstFrame.player.playerS > 25 && curNet && samePlan) return;

  const net = new RoadNetwork({
    start: { x: 0, z: 0, heading: 0 },
    biome: rp.biome,
    visits: rp.visits.slice(),
    zone: Math.floor(rp.odometer / ZONE_M),
    firstDiverge: FIRST_DIVERGE_M,
  });
  const firstRoad = net.firstRoad();
  net.layInterchange(firstRoad.id);
  net.pinStart(firstRoad.id);

  let ride: Ride = { roadId: firstRoad.id, s: 0, lat: firstFrame.player.laneOffset };
  const trip = new Trip(ride);
  let prevS = 0;

  const stride = Math.max(1, Math.floor(frames.length / 300));
  for (let i = 0; i < frames.length; i += stride) {
    const f = frames[i];
    const targetS = Math.max(prevS, f.player.playerS);
    const ds = targetS - prevS;
    if (ds > 0.01) {
      const moved = net.travel({ ...ride, lat: f.player.laneOffset }, ds);
      for (const ev of moved.events) trip.record(ev);
      ride = moved.ride;
      prevS = targetS;
    }
  }
  const tailS = Math.max(prevS, lastFrame.player.playerS);
  if (tailS > prevS + 0.01) {
    const moved = net.travel({ ...ride, lat: lastFrame.player.laneOffset }, tailS - prevS);
    for (const ev of moved.events) trip.record(ev);
    ride = moved.ride;
    prevS = tailS;
  }

  const route = new RouteView();
  route.build(net, trip, ride, prevS, AHEAD_M);

  world.net = net;
  world.trip = trip;
  world.ride = ride;
  world.route = route;
  world.version += 1;
}

export function restoreWorldSnapshot(snap: WorldSnapshot): void {
  endReplayCrashPose();
  clearReplayFocus();
  holdTimeOfDay(null);
  resetPlayerPose();

  world.net = snap.roadWorld.net;
  world.trip = snap.roadWorld.trip;
  world.ride = snap.roadWorld.ride;
  world.route = snap.roadWorld.route;
  world.version = snap.roadWorld.version + 1;
  world.latShift = snap.roadWorld.latShift;
  world.plan = snap.roadWorld.plan;

  G.playerS = snap.playerS;
  G.laneOffset = snap.laneOffset;
  G.lateralVelocity = snap.lateralVelocity;
  G.speed = snap.speed;
  G.steerVisual = snap.steerVisual;
  G.slipDriftVel = snap.slipDriftVel;
  G.accelPitchOffset = snap.accelPitchOffset;
  Object.assign(G.jumpState, snap.jump);
  G.suspension = snap.suspension ? { ...snap.suspension } : undefined;
  Object.assign(G.stunt, snap.stunt);
  Object.assign(G.gearbox, snap.gearbox);
  Object.assign(motion, snap.motion);
  weather.rain = snap.weather.rain;
  weather.cloud = snap.weather.cloud;
  weather.wet = snap.weather.wet;
  syncWeatherVisuals(0);
  crash.phase = snap.crashPhase;

  const pool = G.trafficPool;
  for (let i = 0; i < pool.length && i < snap.traffic.length; i++) {
    const car = pool[i];
    const b = snap.traffic[i];
    car.active = b.active;
    car.roadId = b.roadId;
    car.roadS = b.roadS;
    car.s = b.s;
    car.lateralOffset = b.lateralOffset;
    car.speedKmh = b.speedKmh;
    car.heading = b.heading;
    car.laneYaw = b.laneYaw;
    car.steerAngle = b.steerAngle;
    car.laneIdx = b.laneIdx;
    car.changingLane = b.changingLane;
    Object.assign(car.oncoming, b.oncoming);
    Object.assign(car.startle, b.startle);
    car.motoLean = b.motoLean;
    car.rampHeight = b.rampHeight;
    car.rampPitch = b.rampPitch;
    car.driver.doorAngle = b.doorAngle;
    car.model.root.position.set(b.wx, b.wy, b.wz);
    car.model.root.quaternion.set(b.qx, b.qy, b.qz, b.qw);
    car.model.hiDetail.visible = b.hiVisible;
    car.model.loDetail.visible = b.loVisible;
    car.model.root.visible = b.visible;
    poseDoor(car);
  }

  // Возвращаем камеру в исходного родителя и исходный FOV.
  const targetParent = snap.cameraParent ?? G.scene;
  if (G.camera.parent !== targetParent) targetParent.add(G.camera);
  G.camera.fov = snap.cameraFov;
  G.camera.updateProjectionMatrix();
}

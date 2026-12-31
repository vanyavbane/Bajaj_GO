/* =========================================================================
 * REPLAY: СНИМОК И ВОССТАНОВЛЕНИЕ МИРА
 * -------------------------------------------------------------------------
 * Перед стартом реплея сохраняет живое состояние байка, погоды, камеры и
 * пула трафика, а при выходе возвращает всё обратно без побочных эффектов.
 * Также хранит единую функцию копирования полей движения (`copyMotion`).
 * ========================================================================= */
import type * as THREE from 'three';
import { holdTimeOfDay } from '../environment/atmosphere.js';
import { endReplayCrashPose } from '../crash/index.js';
import { type CrashState, crash } from '../crash/state.js';
import type { GearboxState } from '../engine/ride/gearbox.js';
import type { StuntState } from '../engine/ride/stunts.js';
import type { SuspensionState } from '../engine/ride/suspension.js';
import type { Ride, RoadNetwork } from '../engine/road/network.js';
import type { RoadPlanState } from '../engine/road/plan.js';
import type { RouteView } from '../engine/road/route.js';
import type { Trip } from '../engine/road/trip.js';
import type { JumpState } from '../game-state.d.ts';
import { resetPlayerPose } from '../loop/pose.js';
import { type MotionState, motion } from '../loop/state.js';
import { clearReplayFocus } from '../render/focus.js';
import { world } from '../roads/world.js';
import { G } from '../state.js';
import { poseDoor } from '../traffic/look.js';
import { syncWeatherVisuals, weather } from '../environment/weather.js';
import { applyScenery, captureScenery, type SceneryFrame } from './scenery.js';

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
    overdriveBoost: src.overdriveBoost,
    overdriveTuck: src.overdriveTuck,
    overdriveRock: src.overdriveRock,
    overdriveStrain: src.overdriveStrain,
    overdriveShimmy: src.overdriveShimmy,
    justLandedS: src.justLandedS,
  };
}

interface TrafficBackup {
  visible: boolean;
  hiVisible: boolean;
  loVisible: boolean;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  steerAngle: number;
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
  scenery: SceneryFrame;
}

export function captureWorldSnapshot(): WorldSnapshot {
  const traffic = G.trafficPool.map(
    ({ model, steerAngle, driver }): TrafficBackup => ({
      visible: model.root.visible,
      hiVisible: model.hiDetail.visible,
      loVisible: model.loDetail.visible,
      position: model.root.position.clone(),
      quaternion: model.root.quaternion.clone(),
      steerAngle,
      doorAngle: driver.doorAngle,
    })
  );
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
    scenery: captureScenery(),
  };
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

  G.trafficPool.forEach((car, i) => {
    const was = snap.traffic[i];
    if (!was) return;
    const { model } = car;
    model.root.position.copy(was.position);
    model.root.quaternion.copy(was.quaternion);
    model.root.visible = was.visible;
    model.hiDetail.visible = was.hiVisible;
    model.loDetail.visible = was.loVisible;
    car.steerAngle = was.steerAngle;
    car.driver.doorAngle = was.doorAngle;
    poseDoor(car);
  });
  applyScenery(snap.scenery, snap.scenery, 0, 0);

  // Возвращаем камеру в исходного родителя и исходный FOV.
  const targetParent = snap.cameraParent ?? G.scene;
  if (G.camera.parent !== targetParent) targetParent.add(G.camera);
  G.camera.fov = snap.cameraFov;
  G.camera.updateProjectionMatrix();
}

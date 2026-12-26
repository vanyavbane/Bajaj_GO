/* =========================================================================
 * REPLAY: ВОСПРОИЗВЕДЕНИЕ ПОСЛЕДНЕГО ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Читает кольцевой буфер из record.ts и проигрывает его по таймлайну:
 * линейная интерполяция скаляров, сферическая — кватернионов регдолов.
 * При старте сохраняет снимок живого мира (игрок, трафик, родитель и FOV
 * камеры), а при выходе полностью его восстанавливает.
 * Камера управляется исключительно модулем cameras.ts.
 * ========================================================================= */
import type * as THREE from 'three';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { type CrashState, crash } from '../crash/state.ts';
import type { GearboxState } from '../engine/ride/gearbox.ts';
import type { RagdollBody } from '../engine/ride/ragdoll.js';
import type { StuntState } from '../engine/ride/stunts.ts';
import type { SuspensionState } from '../engine/ride/suspension.ts';
import type { EffectiveStats, JumpState } from '../game-state.d.ts';
import { placePlayer, spinOwnWheels } from '../loop/pose.ts';
import { frameStats, type MotionState, motion } from '../loop/state.ts';
import { G } from '../state.js';
import { poseDoor, showDetail } from '../traffic/look.ts';
import { placeCar } from '../traffic/place.ts';
import {
  getReplayData,
  hasReplay,
  REPLAY_FRAME_STEP,
  type ReplayFrame,
  type ReplayPose,
  type ReplayRun,
  type ReplayTrafficCar,
} from './record.ts';

/* ------------------------------------------------------------------ */
/* Состояние воспроизведения.                                          */
/* ------------------------------------------------------------------ */

let replayActive = false;
let paused = false;
let playbackSpeed = 1;
let currentTime = 0;
let duration = 0;
let replay: ReplayRun | null = null;
let lastProfile: EffectiveStats['profile'] | null = null;

/** Переиспользуемые scratch-буферы: 0 аллокаций в кадре проигрывания. */
const scratchPose: ReplayPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
const scratchIdx = { i0: 0, i1: 0, alpha: 0 };
const usedPool: boolean[] = [];

interface TrafficBackup {
  visible: boolean;
  roadId: string;
  roadS: number;
  lateralOffset: number;
  speedKmh: number;
  heading: number;
  laneYaw: number;
  steerAngle: number;
  laneIdx: number;
  changingLane: boolean;
  motoLean: number;
  rampHeight: number;
  rampPitch: number;
  doorAngle: number;
}

interface WorldSnapshot {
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
  motion: Omit<MotionState, 'worldContact'>;
  crashPhase: CrashState['phase'];
  cameraParent: THREE.Object3D | null;
  cameraFov: number;
  traffic: TrafficBackup[];
}

let savedWorld: WorldSnapshot | null = null;

function captureWorldSnapshot(): WorldSnapshot {
  const pool = G.trafficPool;
  const traffic: TrafficBackup[] = new Array(pool.length);
  for (let i = 0; i < pool.length; i++) {
    const car = pool[i];
    traffic[i] = {
      visible: car.model.root.visible,
      roadId: car.roadId,
      roadS: car.roadS,
      lateralOffset: car.lateralOffset,
      speedKmh: car.speedKmh,
      heading: car.heading,
      laneYaw: car.laneYaw,
      steerAngle: car.steerAngle,
      laneIdx: car.laneIdx,
      changingLane: car.changingLane,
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
    motion: {
      leanAngle: motion.leanAngle,
      latAccel: motion.latAccel,
      rearSlipAngle: motion.rearSlipAngle,
      slideTimer: motion.slideTimer,
      swayEnergy: motion.swayEnergy,
      draft: motion.draft,
      tireSlip: motion.tireSlip,
      tractionRatio: motion.tractionRatio,
      isBraking: motion.isBraking,
      load: motion.load,
      settleS: motion.settleS,
      windBase: motion.windBase,
    },
    crashPhase: crash.phase,
    cameraParent: G.camera.parent,
    cameraFov: G.camera.fov,
    traffic,
  };
}

function restoreWorldSnapshot(snap: WorldSnapshot): void {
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
  crash.phase = snap.crashPhase;

  const pool = G.trafficPool;
  for (let i = 0; i < pool.length && i < snap.traffic.length; i++) {
    const car = pool[i];
    const b = snap.traffic[i];
    car.roadId = b.roadId;
    car.roadS = b.roadS;
    car.lateralOffset = b.lateralOffset;
    car.speedKmh = b.speedKmh;
    car.heading = b.heading;
    car.laneYaw = b.laneYaw;
    car.steerAngle = b.steerAngle;
    car.laneIdx = b.laneIdx;
    car.changingLane = b.changingLane;
    car.motoLean = b.motoLean;
    car.rampHeight = b.rampHeight;
    car.rampPitch = b.rampPitch;
    car.driver.doorAngle = b.doorAngle;
    car.model.root.visible = b.visible;
  }

  // Возвращаем камеру в исходного родителя и исходный FOV.
  const targetParent = snap.cameraParent ?? G.scene;
  if (G.camera.parent !== targetParent) targetParent.add(G.camera);
  G.camera.fov = snap.cameraFov;
  G.camera.updateProjectionMatrix();
}

/* ------------------------------------------------------------------ */
/* Публичный API.                                                      */
/* ------------------------------------------------------------------ */

export function isReplayActive(): boolean {
  return replayActive;
}

export function isPaused(): boolean {
  return paused;
}

export function getPlaybackSpeed(): number {
  return playbackSpeed;
}

export function getReplayTime(): number {
  return currentTime;
}

export function getReplayDuration(): number {
  return duration;
}

/** Начать проигрывание последнего заезда. false — если записей нет. */
export function startReplay(): boolean {
  if (!hasReplay()) return false;
  replay = getReplayData();
  if (!replay || replay.frames.length === 0) return false;
  savedWorld = captureWorldSnapshot();
  // Открепляем камеру от riderPivot в мировую сцену, чтобы мировые координаты камер работали всегда.
  if (G.camera.parent !== G.scene) G.scene.add(G.camera);
  // В реплее всегда показываем внешнюю модель транспорта.
  syncVehicleAndCameraVisibility(true);
  replayActive = true;
  paused = false;
  currentTime = 0;
  duration = replay.durationS;
  applyFrameAt(0);
  return true;
}

/** Остановить проигрывание и восстановить состояние мира и камеры. */
export function stopReplay(): void {
  if (!replayActive) return;
  replayActive = false;
  paused = false;
  currentTime = 0;
  replay = null;
  if (savedWorld) {
    restoreWorldSnapshot(savedWorld);
    savedWorld = null;
  }
}

export function togglePause(): void {
  if (!replayActive) return;
  paused = !paused;
}

export function seekReplay(timeSec: number): void {
  if (!replayActive || !replay) return;
  currentTime = Math.max(0, Math.min(duration, timeSec));
  applyFrameAt(currentTime);
}

export function setReplaySpeed(speed: number): void {
  if (speed === 0.5 || speed === 1 || speed === 2) {
    playbackSpeed = speed;
  }
}

/* ------------------------------------------------------------------ */
/* Интерполяция между кадрами 1/60 с (без аллокаций).                  */
/* ------------------------------------------------------------------ */

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function slerpPoseInto(a: ReplayPose, b: ReplayPose, t: number, out: ReplayPose): ReplayPose {
  let bx = b.qx;
  let by = b.qy;
  let bz = b.qz;
  let bw = b.qw;
  let dot = a.qx * bx + a.qy * by + a.qz * bz + a.qw * bw;
  if (dot < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
    dot = -dot;
  }
  out.x = lerp(a.x, b.x, t);
  out.y = lerp(a.y, b.y, t);
  out.z = lerp(a.z, b.z, t);
  if (dot > 0.9995) {
    out.qx = lerp(a.qx, bx, t);
    out.qy = lerp(a.qy, by, t);
    out.qz = lerp(a.qz, bz, t);
    out.qw = lerp(a.qw, bw, t);
    return out;
  }
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);
  const wa = Math.sin((1 - t) * omega) / sinOmega;
  const wb = Math.sin(t * omega) / sinOmega;
  out.qx = a.qx * wa + bx * wb;
  out.qy = a.qy * wa + by * wb;
  out.qz = a.qz * wa + bz * wb;
  out.qw = a.qw * wa + bw * wb;
  return out;
}

function fillFrameIndices(t: number): void {
  const frames = replay!.frames;
  const last = frames.length - 1;
  let i0 = Math.floor(t / REPLAY_FRAME_STEP);
  if (i0 < 0) i0 = 0;
  if (i0 > last) i0 = last;
  const i1 = Math.min(i0 + 1, last);
  const dt = frames[i1].t - frames[i0].t;
  scratchIdx.i0 = i0;
  scratchIdx.i1 = i1;
  scratchIdx.alpha = dt > 0 ? Math.max(0, Math.min(1, (t - frames[i0].t) / dt)) : 0;
}

/* ------------------------------------------------------------------ */
/* Применение кадра: игрок, регдолл, трафик.                           */
/* ------------------------------------------------------------------ */

function applyPlayerFrame(f0: ReplayFrame, f1: ReplayFrame, alpha: number): void {
  const p0 = f0.player;
  const p1 = f1.player;
  const m0 = p0.motion;
  const m1 = p1.motion;

  G.playerS = lerp(p0.playerS, p1.playerS, alpha);
  G.laneOffset = lerp(p0.laneOffset, p1.laneOffset, alpha);
  G.lateralVelocity = lerp(p0.lateralVelocity, p1.lateralVelocity, alpha);
  G.speed = lerp(p0.speed, p1.speed, alpha);
  G.steerVisual = lerp(p0.steerVisual, p1.steerVisual, alpha);
  G.slipDriftVel = lerp(p0.slipDriftVel, p1.slipDriftVel, alpha);
  G.accelPitchOffset = lerp(p0.accelPitchOffset, p1.accelPitchOffset, alpha);

  const j0 = p0.jump;
  const j1 = p1.jump;
  const js = G.jumpState;
  js.airborne = alpha < 0.5 ? j0.airborne : j1.airborne;
  js.height = lerp(j0.height, j1.height, alpha);
  js.vy = lerp(j0.vy, j1.vy, alpha);
  js.pitch = lerp(j0.pitch, j1.pitch, alpha);
  js.spin = lerp(j0.spin, j1.spin, alpha);
  js.flipping = alpha < 0.5 ? j0.flipping : j1.flipping;
  js.startS = alpha < 0.5 ? j0.startS : j1.startS;
  js.carsJumped = alpha < 0.5 ? j0.carsJumped : j1.carsJumped;
  js.liveBonus = alpha < 0.5 ? j0.liveBonus : j1.liveBonus;
  js.wobbleTimer = lerp(j0.wobbleTimer, j1.wobbleTimer, alpha);

  // Мутируем на месте, чтобы не ломать внешние ссылки и не плодить объекты.
  const susp = alpha < 0.5 ? p0.suspension : p1.suspension;
  if (susp) {
    if (G.suspension) Object.assign(G.suspension, susp);
    else G.suspension = { ...susp };
  }
  const stunt = alpha < 0.5 ? p0.stunt : p1.stunt;
  if (stunt) Object.assign(G.stunt, stunt);
  const gearbox = alpha < 0.5 ? p0.gearbox : p1.gearbox;
  if (gearbox) Object.assign(G.gearbox, gearbox);

  motion.leanAngle = lerp(m0.leanAngle, m1.leanAngle, alpha);
  motion.latAccel = lerp(m0.latAccel, m1.latAccel, alpha);
  motion.rearSlipAngle = lerp(m0.rearSlipAngle, m1.rearSlipAngle, alpha);
  motion.slideTimer = lerp(m0.slideTimer, m1.slideTimer, alpha);
  motion.swayEnergy = lerp(m0.swayEnergy, m1.swayEnergy, alpha);
  motion.draft = lerp(m0.draft, m1.draft, alpha);
  motion.tireSlip = lerp(m0.tireSlip, m1.tireSlip, alpha);
  motion.tractionRatio = lerp(m0.tractionRatio, m1.tractionRatio, alpha);
  motion.isBraking = alpha < 0.5 ? m0.isBraking : m1.isBraking;
  motion.load = lerp(m0.load, m1.load, alpha);
  motion.settleS = lerp(m0.settleS, m1.settleS, alpha);
  motion.windBase = lerp(m0.windBase, m1.windBase, alpha);

  const profile = frameStats?.profile ?? lastProfile;
  if (profile) {
    lastProfile = profile;
    placePlayer(profile, 0);
  }
  const metersPerFrame = (G.speed / 3.6) * REPLAY_FRAME_STEP;
  spinOwnWheels(metersPerFrame * playbackSpeed);
}

function writeBodyPose(body: RagdollBody | null, pose: ReplayPose | null): void {
  if (!body || !pose) return;
  body.pos.x = pose.x;
  body.pos.y = pose.y;
  body.pos.z = pose.z;
  body.quat.x = pose.qx;
  body.quat.y = pose.qy;
  body.quat.z = pose.qz;
  body.quat.w = pose.qw;
}

function applyCrashFrame(f0: ReplayFrame, f1: ReplayFrame, alpha: number): void {
  const c0 = f0.crash;
  const c1 = f1.crash;
  crash.phase = alpha < 0.5 ? c0.phase : c1.phase;

  const r0 = c0.rider;
  const r1 = c1.rider;
  if (r0 && r1) writeBodyPose(crash.rider, slerpPoseInto(r0, r1, alpha, scratchPose));
  else if (r0) writeBodyPose(crash.rider, r0);

  const b0 = c0.bike;
  const b1 = c1.bike;
  if (b0 && b1) writeBodyPose(crash.bike, slerpPoseInto(b0, b1, alpha, scratchPose));
  else if (b0) writeBodyPose(crash.bike, b0);
}

function findNextCar(list: readonly ReplayTrafficCar[], poolIdx: number): ReplayTrafficCar | null {
  for (let i = 0; i < list.length; i++) {
    if (list[i].poolIdx === poolIdx) return list[i];
  }
  return null;
}

function applyTrafficFrame(f0: ReplayFrame, f1: ReplayFrame, alpha: number): void {
  const rec0 = f0.traffic;
  const rec1 = f1.traffic;
  const pool = G.trafficPool;
  usedPool.length = pool.length;
  for (let i = 0; i < pool.length; i++) usedPool[i] = false;

  const playerEmbed = G.roads.embed(G.playerS, G.laneOffset);
  for (let k = 0; k < rec0.length; k++) {
    const a = rec0[k];
    const car = pool[a.poolIdx];
    if (!car) continue;
    usedPool[a.poolIdx] = true;

    const b = findNextCar(rec1, a.poolIdx);
    const sameRoad = b !== null && b.roadId === a.roadId;

    car.roadId = a.roadId;
    car.roadS = sameRoad ? lerp(a.roadS, b.roadS, alpha) : a.roadS;
    car.lateralOffset = sameRoad ? lerp(a.lateralOffset, b.lateralOffset, alpha) : a.lateralOffset;
    car.speedKmh = sameRoad ? lerp(a.speedKmh, b.speedKmh, alpha) : a.speedKmh;
    car.heading = sameRoad ? lerp(a.heading, b.heading, alpha) : a.heading;
    car.laneYaw = sameRoad ? lerp(a.laneYaw, b.laneYaw, alpha) : a.laneYaw;
    car.steerAngle = sameRoad ? lerp(a.steerAngle, b.steerAngle, alpha) : a.steerAngle;
    car.motoLean = sameRoad ? lerp(a.motoLean, b.motoLean, alpha) : a.motoLean;
    car.rampHeight = sameRoad ? lerp(a.rampHeight, b.rampHeight, alpha) : a.rampHeight;
    car.rampPitch = sameRoad ? lerp(a.rampPitch, b.rampPitch, alpha) : a.rampPitch;
    car.laneIdx = a.laneIdx;
    car.changingLane = a.changingLane;
    Object.assign(car.oncoming, a.oncoming);
    Object.assign(car.startle, a.startle);
    car.driver.doorAngle = sameRoad ? lerp(a.doorAngle, b.doorAngle, alpha) : a.doorAngle;

    const flow: 1 | -1 = Math.cos(car.heading) < 0 ? -1 : 1;
    placeCar(car, flow, 0);

    const odo = G.roads.odoOf(car.roadId, car.roadS);
    const dist =
      odo === null
        ? 1e9
        : Math.hypot(
            G.roads.embed(odo, car.lateralOffset).x - playerEmbed.x,
            G.roads.embed(odo, car.lateralOffset).z - playerEmbed.z
          );
    const move = (car.speedKmh / 3.6) * REPLAY_FRAME_STEP * playbackSpeed;
    showDetail(car, dist, move, flow, false);
    poseDoor(car);
  }

  for (let i = 0; i < pool.length; i++) {
    if (!usedPool[i]) pool[i].model.root.visible = false;
  }
}

/* ------------------------------------------------------------------ */
/* Сборка кадра и шаг проигрывания.                                    */
/* ------------------------------------------------------------------ */

function applyFrameAt(t: number): void {
  if (!replay) return;
  fillFrameIndices(t);
  const f0 = replay.frames[scratchIdx.i0];
  const f1 = replay.frames[scratchIdx.i1];
  applyPlayerFrame(f0, f1, scratchIdx.alpha);
  applyCrashFrame(f0, f1, scratchIdx.alpha);
  applyTrafficFrame(f0, f1, scratchIdx.alpha);
}

/** Шаг проигрывания: двигает таймлайн по реальному dt (без slow-mo), зацикливает в конце. */
export function stepReplay(dt: number): void {
  if (!replayActive || paused || !replay || !(dt > 0)) return;
  currentTime += dt * playbackSpeed;
  if (duration > 0) {
    while (currentTime >= duration) currentTime -= duration;
  }
  applyFrameAt(currentTime);
}

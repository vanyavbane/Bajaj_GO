/* =========================================================================
 * REPLAY: ВОСПРОИЗВЕДЕНИЕ ПОСЛЕДНЕГО ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Читает кольцевой буфер из record.ts и проигрывает его по таймлайну:
 * - линейная интерполяция скаляров, angleLerp для углов, slerp для рэгдола;
 * - реальная посадка байка (placePlayer с dt/snap) и живой рэгдолл ДТП;
 * - защита от удалённых дорог (net.has) и сохранение времени суток;
 * - обновляет единый центр рендера/LOD (setReplayFocus) на райдере.
 * ========================================================================= */
import type * as THREE from 'three';
import { holdTimeOfDay, todIsNight } from '../atmosphere.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { applyReplayCrashPose, endReplayCrashPose } from '../crash/index.js';
import { type CrashState, crash } from '../crash/state.js';
import { angleLerp, lerpNum, type ReplayPose, slerpPoseInto } from '../engine/replay/interp.js';
import type { GearboxState } from '../engine/ride/gearbox.js';
import type { StuntState } from '../engine/ride/stunts.js';
import type { SuspensionState } from '../engine/ride/suspension.js';
import type { OncomingState } from '../engine/traffic/oncoming.js';
import type { StartleState } from '../engine/traffic/startle.js';
import type { EffectiveStats, JumpState } from '../game-state.d.ts';
import { placePlayer, resetPlayerPose, spinOwnWheels } from '../loop/pose.js';
import { frameStats, type MotionState, motion } from '../loop/state.js';
import { clearReplayFocus, setReplayFocus } from '../render/focus.js';
import { G } from '../state.js';
import { poseDoor, showDetail } from '../traffic/look.js';
import { placeCar } from '../traffic/place.js';
import {
  getReplayData,
  hasReplay,
  REPLAY_FRAME_STEP,
  type ReplayFrame,
  type ReplayRun,
  type ReplayTrafficCar,
} from './record.js';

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
const scratchRiderPose: ReplayPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
const scratchBikePose: ReplayPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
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
  oncoming: OncomingState;
  startle: StartleState;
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
  endReplayCrashPose();
  clearReplayFocus();
  holdTimeOfDay(null);
  resetPlayerPose();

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
    Object.assign(car.oncoming, b.oncoming);
    Object.assign(car.startle, b.startle);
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
  // В реплее показываем внешнюю модель транспорта.
  syncVehicleAndCameraVisibility(true);
  replayActive = true;
  paused = false;
  currentTime = 0;
  duration = replay.durationS;
  applyFrameAt(0, 0, true);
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
  } else {
    endReplayCrashPose();
    clearReplayFocus();
    holdTimeOfDay(null);
  }
}

export function togglePause(): void {
  if (!replayActive) return;
  paused = !paused;
}

export function seekReplay(timeSec: number): void {
  if (!replayActive || !replay) return;
  currentTime = Math.max(0, Math.min(duration, timeSec));
  applyFrameAt(currentTime, 0, true);
}

export function setReplaySpeed(speed: number): void {
  if (speed === 0.5 || speed === 1 || speed === 2) {
    playbackSpeed = speed;
  }
}

/* ------------------------------------------------------------------ */
/* Выбор кадров по времени (без аллокаций).                            */
/* ------------------------------------------------------------------ */

function fillFrameIndices(t: number): void {
  const run = replay!;
  const frames = run.frames;
  const last = frames.length - 1;
  const absT = run.startTime + t;
  let i0 = Math.floor(t / REPLAY_FRAME_STEP);
  if (i0 < 0) i0 = 0;
  if (i0 > last) i0 = last;
  const i1 = Math.min(i0 + 1, last);
  const dt = frames[i1].t - frames[i0].t;
  scratchIdx.i0 = i0;
  scratchIdx.i1 = i1;
  scratchIdx.alpha = dt > 0 ? Math.max(0, Math.min(1, (absT - frames[i0].t) / dt)) : 0;
}

/* ------------------------------------------------------------------ */
/* Применение кадра: игрок, рэгдолл, единый фокус, трафик.             */
/* ------------------------------------------------------------------ */

function applyPlayerState(f0: ReplayFrame, f1: ReplayFrame, alpha: number): void {
  const p0 = f0.player;
  const p1 = f1.player;
  const m0 = p0.motion;
  const m1 = p1.motion;

  G.playerS = lerpNum(p0.playerS, p1.playerS, alpha);
  G.laneOffset = lerpNum(p0.laneOffset, p1.laneOffset, alpha);
  G.lateralVelocity = lerpNum(p0.lateralVelocity, p1.lateralVelocity, alpha);
  G.speed = lerpNum(p0.speed, p1.speed, alpha);
  G.steerVisual = lerpNum(p0.steerVisual, p1.steerVisual, alpha);
  G.slipDriftVel = lerpNum(p0.slipDriftVel, p1.slipDriftVel, alpha);
  G.accelPitchOffset = lerpNum(p0.accelPitchOffset, p1.accelPitchOffset, alpha);

  const j0 = p0.jump;
  const j1 = p1.jump;
  const js = G.jumpState;
  js.airborne = alpha < 0.5 ? j0.airborne : j1.airborne;
  js.height = lerpNum(j0.height, j1.height, alpha);
  js.vy = lerpNum(j0.vy, j1.vy, alpha);
  js.pitch = lerpNum(j0.pitch, j1.pitch, alpha);
  js.spin = lerpNum(j0.spin, j1.spin, alpha);
  js.flipping = alpha < 0.5 ? j0.flipping : j1.flipping;
  js.startS = alpha < 0.5 ? j0.startS : j1.startS;
  js.carsJumped = alpha < 0.5 ? j0.carsJumped : j1.carsJumped;
  js.liveBonus = alpha < 0.5 ? j0.liveBonus : j1.liveBonus;
  js.wobbleTimer = lerpNum(j0.wobbleTimer, j1.wobbleTimer, alpha);

  const susp = alpha < 0.5 ? p0.suspension : p1.suspension;
  if (susp) {
    if (G.suspension) Object.assign(G.suspension, susp);
    else G.suspension = { ...susp };
  }
  const stunt = alpha < 0.5 ? p0.stunt : p1.stunt;
  if (stunt) Object.assign(G.stunt, stunt);
  const gearbox = alpha < 0.5 ? p0.gearbox : p1.gearbox;
  if (gearbox) Object.assign(G.gearbox, gearbox);

  motion.leanAngle = lerpNum(m0.leanAngle, m1.leanAngle, alpha);
  motion.latAccel = lerpNum(m0.latAccel, m1.latAccel, alpha);
  motion.rearSlipAngle = lerpNum(m0.rearSlipAngle, m1.rearSlipAngle, alpha);
  motion.slideTimer = lerpNum(m0.slideTimer, m1.slideTimer, alpha);
  motion.swayEnergy = lerpNum(m0.swayEnergy, m1.swayEnergy, alpha);
  motion.draft = lerpNum(m0.draft, m1.draft, alpha);
  motion.tireSlip = lerpNum(m0.tireSlip, m1.tireSlip, alpha);
  motion.tractionRatio = lerpNum(m0.tractionRatio, m1.tractionRatio, alpha);
  motion.isBraking = alpha < 0.5 ? m0.isBraking : m1.isBraking;
  motion.load = lerpNum(m0.load, m1.load, alpha);
  motion.settleS = lerpNum(m0.settleS, m1.settleS, alpha);
  motion.windBase = lerpNum(m0.windBase, m1.windBase, alpha);
}

function interpolatePose(
  a: ReplayPose | null,
  b: ReplayPose | null,
  alpha: number,
  out: ReplayPose
): ReplayPose | null {
  if (a && b) return slerpPoseInto(a, b, alpha, out);
  const pick = a ?? b;
  if (!pick) return null;
  out.x = pick.x;
  out.y = pick.y;
  out.z = pick.z;
  out.qx = pick.qx;
  out.qy = pick.qy;
  out.qz = pick.qz;
  out.qw = pick.qw;
  return out;
}

function applyPlayerAndCrash(f0: ReplayFrame, f1: ReplayFrame, alpha: number, stepDt: number, snap: boolean): void {
  applyPlayerState(f0, f1, alpha);

  // Сохраняем реальное время суток из записи.
  holdTimeOfDay(lerpNum(f0.tod, f1.tod, alpha));

  const c0 = f0.crash;
  const c1 = f1.crash;
  crash.phase = alpha < 0.5 ? c0.phase : c1.phase;
  const riderPose = crash.phase !== 'ride' ? interpolatePose(c0.rider, c1.rider, alpha, scratchRiderPose) : null;
  const bikePose = crash.phase !== 'ride' ? interpolatePose(c0.bike, c1.bike, alpha, scratchBikePose) : null;

  if (crash.phase !== 'ride' && riderPose) {
    const crashTime = lerpNum(c0.time, c1.time, alpha);
    applyReplayCrashPose(riderPose, bikePose, crashTime, replay?.isQute ?? false);
    const riderS = lerpNum(c0.riderS, c1.riderS, alpha);
    // В ДТП единый центр рендера и LOD летит за отцепленным райдером.
    setReplayFocus(riderPose.x, riderPose.y, riderPose.z, riderS, true);
    return;
  }

  endReplayCrashPose();
  const profile = frameStats?.profile ?? lastProfile;
  if (profile) {
    lastProfile = profile;
    placePlayer(profile, stepDt, snap);
  }
  if (stepDt > 0) {
    spinOwnWheels((G.speed / 3.6) * stepDt);
  }
  const bp = G.bikeRoot.position;
  setReplayFocus(bp.x, bp.y, bp.z, G.playerS, false);
}

function findNextCar(list: readonly ReplayTrafficCar[], poolIdx: number): ReplayTrafficCar | null {
  for (let i = 0; i < list.length; i++) {
    if (list[i].poolIdx === poolIdx) return list[i];
  }
  return null;
}

function applyTrafficFrame(
  f0: ReplayFrame,
  f1: ReplayFrame,
  alpha: number,
  stepDt: number,
  focusX: number,
  focusZ: number
): void {
  const rec0 = f0.traffic;
  const rec1 = f1.traffic;
  const pool = G.trafficPool;
  usedPool.length = pool.length;
  for (let i = 0; i < pool.length; i++) usedPool[i] = false;

  const net = G.roads.net;
  for (let k = 0; k < rec0.length; k++) {
    const a = rec0[k];
    const car = pool[a.poolIdx];
    if (!car) continue;
    usedPool[a.poolIdx] = true;

    const b = findNextCar(rec1, a.poolIdx);
    const sameRoad = b !== null && b.roadId === a.roadId;

    car.roadId = a.roadId;
    car.roadS = sameRoad ? lerpNum(a.roadS, b.roadS, alpha) : a.roadS;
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
    if (net.has(car.roadId)) {
      placeCar(car, flow, 0);
    } else {
      // Дорога уже вычищена pruneNetwork — ставим машину по записанной мировой точке без падения.
      car.model.root.visible = true;
      car.model.root.position.set(
        sameRoad ? lerpNum(a.wx, b.wx, alpha) : a.wx,
        sameRoad ? lerpNum(a.wy, b.wy, alpha) : a.wy,
        sameRoad ? lerpNum(a.wz, b.wz, alpha) : a.wz
      );
    }

    const pos = car.model.root.position;
    const dist = Math.hypot(pos.x - focusX, pos.z - focusZ);
    const move = stepDt > 0 ? (car.speedKmh / 3.6) * stepDt : 0;
    showDetail(car, dist, move, flow, !!todIsNight);
    poseDoor(car);
  }

  for (let i = 0; i < pool.length; i++) {
    if (!usedPool[i]) pool[i].model.root.visible = false;
  }
}

/* ------------------------------------------------------------------ */
/* Сборка кадра и шаг проигрывания.                                    */
/* ------------------------------------------------------------------ */

function applyFrameAt(t: number, stepDt: number, snap: boolean): void {
  if (!replay) return;
  fillFrameIndices(t);
  const f0 = replay.frames[scratchIdx.i0];
  const f1 = replay.frames[scratchIdx.i1];
  applyPlayerAndCrash(f0, f1, scratchIdx.alpha, stepDt, snap);
  // Берём свежий фокус (летящий райдер в ДТП или байк при езде) для LOD трафика.
  const focusPos = crash.phase !== 'ride' && f0.crash.rider ? scratchRiderPose : G.bikeRoot.position;
  applyTrafficFrame(f0, f1, scratchIdx.alpha, stepDt, focusPos.x, focusPos.z);
}

/** Шаг проигрывания: двигает таймлайн по реальному dt (без slow-mo), зацикливает в конце. */
export function stepReplay(dt: number): void {
  if (!replayActive || paused || !replay || !(dt > 0)) return;
  const stepDt = dt * playbackSpeed;
  currentTime += stepDt;
  let wrapped = false;
  if (duration > 0) {
    while (currentTime >= duration) {
      currentTime -= duration;
      wrapped = true;
    }
  }
  applyFrameAt(currentTime, wrapped ? 0 : stepDt, wrapped);
}

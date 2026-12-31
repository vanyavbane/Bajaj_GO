/* =========================================================================
 * REPLAY: КООРДИНАТОР ВОСПРОИЗВЕДЕНИЯ ПОСЛЕДНЕГО ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Управляет таймлайном (play/pause/seek/speed/loop), применяет кадр игрока
 * и рэгдолла ДТП, держит единый фокус рендера/LOD на райдере и отдаёт
 * явную диагностику. Снимок мира — snapshot.ts, трафик и LOD — traffic.ts.
 * ========================================================================= */
import { holdTimeOfDay } from '../environment/atmosphere.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { selectedBike } from '../catalog.js';
import { applyReplayCrashPose, endReplayCrashPose } from '../crash/index.js';
import { type CrashState, crash } from '../crash/state.js';
import { interpolatePoseInto, lerpNum, type ReplayPose } from '../engine/replay/interp.js';
import type { EffectiveStats } from '../game-state.d.ts';
import { placePlayer, spinOwnWheels } from '../loop/pose.js';
import { frameStats, motion } from '../loop/state.js';
import {
  clearReplayFocus,
  getRenderFocus,
  type RenderFocusSnapshot,
  renderFocusSnapshot,
  setReplayFocus,
} from '../render/focus.js';
import { G } from '../state.js';
import { resetStructureDebris } from '../structures/destruction.js';
import { resetTrafficWaterSpray } from '../traffic/waterSpray.js';
import { weather } from '../environment/weather.js';
import { getReplayCameraMode, type ReplayCameraMode } from './cameras.js';
import { getReplayData, hasReplay, REPLAY_FRAME_STEP } from './record.js';
import type { ReplayFrame, ReplayPlayer, ReplayRun } from './types.js';
import { openRoads } from './roads.js';
import { applyScenery } from './scenery.js';
import { isReplayAutoSaveEnabled } from './settings.js';
import { captureWorldSnapshot, restoreWorldSnapshot, type WorldSnapshot } from './snapshot.js';
import { listSavedReplays } from './store.js';
import {
  applyReplayTraffic,
  getReplayTrafficStats,
  prepareReplayTraffic,
  type ReplayTrafficStats,
  refreshReplayTrafficLod as refreshTrafficLod,
  resetReplayTraffic,
} from './traffic.js';

export interface ReplayDiagnostics {
  active: boolean;
  hasRecord: boolean;
  autoSaveEnabled: boolean;
  savedCount: number;
  paused: boolean;
  time: number;
  duration: number;
  speed: number;
  cameraMode: ReplayCameraMode;
  frameCount: number;
  runSeed: string;
  recordedBikeId: string;
  currentBikeId: string;
  bikeMismatch: boolean;
  crashPhase: CrashState['phase'];
  focus: RenderFocusSnapshot;
  traffic: ReplayTrafficStats;
}

/* ------------------------------------------------------------------ */
/* Состояние воспроизведения.                                          */
/* ------------------------------------------------------------------ */

let replayActive = false;
let paused = false;
let playbackSpeed = 1;
let currentTime = 0;
let duration = 0;
let replay: ReplayRun | null = null;
let savedWorld: WorldSnapshot | null = null;
let lastProfile: EffectiveStats['profile'] | null = null;

/** Переиспользуемые scratch-буферы: 0 аллокаций в кадре проигрывания. */
const scratchRiderPose: ReplayPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
const scratchBikePose: ReplayPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
const scratchIdx = { i0: 0, i1: 0, alpha: 0 };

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

/** Начать проигрывание переданного заезда или последнего заезда из RAM. false — если записей нет. */
export function startReplay(customRun?: ReplayRun | null): boolean {
  const source = customRun ?? (hasReplay() ? getReplayData() : null);
  if (!source || source.frames.length === 0) return false;
  if (!savedWorld) savedWorld = captureWorldSnapshot();
  else {
    // Переключение на другой сохранённый реплей без выхода в меню: сбрасываем текущую сцену реплея.
    endReplayCrashPose();
    resetReplayTraffic();
    resetTrafficWaterSpray();
    resetStructureDebris();
    restoreWorldSnapshot(savedWorld);
  }
  replay = source;
  const last = replay.frames[replay.frames.length - 1];
  openRoads(replay.roads, { whole: replay.frames[0].roadOps, ride: last.ride, odo: last.player.playerS });
  prepareReplayTraffic();
  resetTrafficWaterSpray();
  resetStructureDebris();

  // Открепляем камеру от riderPivot в мировую сцену, чтобы мировые координаты камер работали всегда.
  if (G.camera.parent !== G.scene) G.scene.add(G.camera);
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
  resetReplayTraffic();
  resetTrafficWaterSpray();
  resetStructureDebris();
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

/** Пересчёт LOD трафика в реплее после обновления камеры (включая паузу и полёт FPV-дрона). */
export function refreshReplayTrafficLod(): void {
  if (!replayActive) return;
  refreshTrafficLod();
}

/* ------------------------------------------------------------------ */
/* Выбор кадров и применение состояния игрока и рэгдолла.              */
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

function applyPlayerState(f0: ReplayFrame, f1: ReplayFrame, alpha: number): void {
  const p0 = f0.player;
  const p1 = f1.player;
  const m0 = p0.motion;
  const m1 = p1.motion;

  G.playerS = lerpNum(p0.playerS, p1.playerS, alpha);
  // Кадры по разные стороны стыка меряют смещение от осей разных дорог: сводим к оси под байком.
  const latAt = (p: ReplayPlayer) => G.roads.carry(p.laneOffset, G.playerS, p.playerS);
  G.laneOffset = lerpNum(latAt(p0), latAt(p1), alpha);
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

function applyPlayerAndCrash(f0: ReplayFrame, f1: ReplayFrame, alpha: number, stepDt: number, snap: boolean): void {
  applyPlayerState(f0, f1, alpha);

  holdTimeOfDay(lerpNum(f0.tod, f1.tod, alpha));
  weather.rain = lerpNum(f0.weather.rain, f1.weather.rain, alpha);
  weather.cloud = lerpNum(f0.weather.cloud, f1.weather.cloud, alpha);
  weather.wet = lerpNum(f0.weather.wet, f1.weather.wet, alpha);

  const c0 = f0.crash;
  const c1 = f1.crash;
  crash.phase = alpha < 0.5 ? c0.phase : c1.phase;
  const riderPose = crash.phase !== 'ride' ? interpolatePoseInto(c0.rider, c1.rider, alpha, scratchRiderPose) : null;
  const bikePose = crash.phase !== 'ride' ? interpolatePoseInto(c0.bike, c1.bike, alpha, scratchBikePose) : null;

  if (crash.phase !== 'ride' && riderPose) {
    const riderS = lerpNum(c0.riderS, c1.riderS, alpha);
    const crashTime = lerpNum(c0.time, c1.time, alpha);
    // В ДТП единый центр рендера и LOD летит за отцепленным райдером.
    setReplayFocus(riderPose.x, riderPose.y, riderPose.z, riderS, true);
    const focus = getRenderFocus();
    applyReplayCrashPose(riderPose, bikePose, crashTime, replay?.isQute ?? false, focus.fx, focus.fz);
    return;
  }

  endReplayCrashPose();
  const profile = frameStats?.profile ?? lastProfile;
  if (profile) {
    lastProfile = profile;
    placePlayer(profile, stepDt, snap);
  }
  if (stepDt > 0) spinOwnWheels((G.speed / 3.6) * stepDt);
  const bp = G.bikeRoot.position;
  setReplayFocus(bp.x, bp.y, bp.z, G.playerS, false);
}

function applyFrameAt(t: number, stepDt: number, snap: boolean): void {
  if (!replay) return;
  fillFrameIndices(t);
  const f0 = replay.frames[scratchIdx.i0];
  const f1 = replay.frames[scratchIdx.i1];
  applyPlayerAndCrash(f0, f1, scratchIdx.alpha, stepDt, snap);
  applyReplayTraffic(f0, f1, scratchIdx.alpha, stepDt);
  applyScenery(f0.scenery, f1.scenery, scratchIdx.alpha, t);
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

/** Явный снимок состояния реплея: источник фокуса, LOD трафика и несовпадение байка. */
export function getReplayDiagnostics(): ReplayDiagnostics {
  const currentBikeId = selectedBike().id;
  const recordedBikeId = replay?.bikeId ?? '';
  return {
    active: replayActive,
    hasRecord: hasReplay() || listSavedReplays().length > 0,
    autoSaveEnabled: isReplayAutoSaveEnabled(),
    savedCount: listSavedReplays().length,
    paused,
    time: Math.round(currentTime * 100) / 100,
    duration: Math.round(duration * 100) / 100,
    speed: playbackSpeed,
    cameraMode: getReplayCameraMode(),
    frameCount: replay?.frameCount ?? 0,
    runSeed: replay?.runSeed ?? '',
    recordedBikeId,
    currentBikeId,
    bikeMismatch: replayActive && !!recordedBikeId && recordedBikeId !== currentBikeId,
    crashPhase: crash.phase,
    focus: renderFocusSnapshot(),
    traffic: getReplayTrafficStats(),
  };
}

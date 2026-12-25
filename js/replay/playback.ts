/* =========================================================================
 * REPLAY: ВОСПРОИЗВЕДЕНИЕ ПОСЛЕДНЕГО ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Читает буфер кадров из record.ts и проигрывает его по таймлайну:
 * время шагами dt * playbackSpeed, автоцикл в начало при достижении конца.
 * Между кадрами 1/60 с — линейная интерполяция скалярных величин и
 * сферическая для кватернионов поз регдолов. Живая физика и updateTraffic
 * НЕ запускаются: игрок и трафик позиционируются статическими функциями
 * placement (placePlayer / placeCar / showDetail / poseDoor), а позы
 * crash.rider и crash.bike просто восстанавливаются по записанным значениям.
 * ========================================================================= */
import { crash } from '../crash/state.ts';
import { frameStats, motion } from '../loop/state.ts';
import { placePlayer, spinOwnWheels } from '../loop/pose.ts';
import { G } from '../state.js';
import { poseDoor, showDetail } from '../traffic/look.ts';
import { placeCar } from '../traffic/place.ts';
import { getReplayData, hasReplay, type ReplayRun } from './record.ts';
import type { ReplayFrame, ReplayPose, ReplayTrafficCar } from './record.ts';
import type { RagdollBody } from '../engine/ride/ragdoll.js';
import type { EffectiveStats, TrafficCar } from '../game-state.d.ts';

/** Фиксированный шаг записи: 60 кадров в секунду (как в record.ts). */
const FRAME_STEP = 1 / 60;

/** Режимы камеры воспроизведения: шесть режимов. */
export type ReplayCameraMode = 'chase' | 'cockpit' | 'side' | 'top' | 'orbit' | 'free';

/* ------------------------------------------------------------------ */
/* Состояние воспроизведения (только модуль, без localStorage/диска).   */
/* ------------------------------------------------------------------ */

/** Идёт ли сейчас проигрывание записанного заезда. */
let replayActive = false;
/** Пауза: время не продвигается, кадр остаётся на месте. */
let paused = false;
/** Скорость проигрывания: 0.5 / 1 / 2. */
let playbackSpeed = 1;
/** Текущее время проигрывания, сек от старта записи. */
let currentTime = 0;
/** Длительность записанного заезда, сек. */
let duration = 0;
/** Буфер кадров проигрываемого заезда. */
let replay: ReplayRun | null = null;
/** Режим камеры воспроизведения. */
let cameraMode: ReplayCameraMode = 'chase';
/** Дистанция камеры (м) для режимов chase / side / top / orbit. */
let cameraDistance = 8;
/** Скрыт ли HUD во время проигрывания. */
let hudHidden = false;

/* ------------------------------------------------------------------ */
/* Состояние камеры и FOV (локальные, модуль не зависит от camera/*).   */
/* ------------------------------------------------------------------ */

interface ReplayCamera {
  position: { x: number; y: number; z: number };
  lookAt(x: number, y: number, z: number): void;
  updateProjectionMatrix(): void;
}

/**
 * Установить FOV камеры. В проекте есть канонический модуль камеры
 * (js/camera/*), но его API неизвестен этому файлу, поэтому FOV
 * применяется напрямую через G.camera; при появлении общего setFov
 * его стоит импортировать вместо этой локальной версии.
 */
function setFov(fov: number): void {
  const cam = (G as unknown as { camera?: ReplayCamera & { fov: number } }).camera;
  if (!cam) return;
  cam.fov = fov;
  cam.updateProjectionMatrix();
}

/* ------------------------------------------------------------------ */
/* Публичный API: состояние и управление.                             */
/* ------------------------------------------------------------------ */

/** Идёт ли проигрывание записанного заезда. */
export function isReplayActive(): boolean {
  return replayActive;
}

/** Стоит ли проигрывание на паузе. */
export function isPaused(): boolean {
  return paused;
}

/** Скорость проигрывания: 0.5 / 1 / 2. */
export function getPlaybackSpeed(): number {
  return playbackSpeed;
}

/** Текущее время проигрывания, сек. */
export function getReplayTime(): number {
  return currentTime;
}

/** Длительность записанного заезда, сек. */
export function getReplayDuration(): number {
  return duration;
}

/** Текущий режим камеры воспроизведения. */
export function getCameraMode(): ReplayCameraMode {
  return cameraMode;
}

/** Дистанция камеры воспроизведения, м. */
export function getCameraDistance(): number {
  return cameraDistance;
}

/** Скрыт ли HUD во время проигрывания. */
export function isHudHidden(): boolean {
  return hudHidden;
}

/** Сменить режим камеры воспроизведения. */
export function setCameraMode(mode: ReplayCameraMode): void {
  cameraMode = mode;
  applyReplayCamera();
}

/** Сменить дистанцию камеры воспроизведения. */
export function setCameraDistance(distance: number): void {
  cameraDistance = Math.max(1, distance);
  applyReplayCamera();
}

/** Скрыть/показать HUD во время проигрывания. */
export function setHudHidden(hidden: boolean): void {
  hudHidden = hidden;
}

/**
 * Начать проигрывание последнего заезда: буфер берётся из record.ts,
 * время сбрасывается в начало, мир восстанавливается по сиду заезда.
 * false — записанных кадров нет.
 */
export function startReplay(): boolean {
  if (!hasReplay()) return false;
  replay = getReplayData();
  if (!replay || replay.frames.length === 0) return false;
  replayActive = true;
  paused = false;
  currentTime = 0;
  duration = replay.durationS;
  applyFrameAt(0);
  return true;
}

/** Остановить проигрывание и сбросить FOV камеры к 100. */
export function stopReplay(): void {
  replayActive = false;
  paused = false;
  currentTime = 0;
  replay = null;
  setFov(100);
}

/** Переключить паузу проигрывания. */
export function togglePause(): void {
  if (!replayActive) return;
  paused = !paused;
}

/**
 * Скраб по таймлайну: переместить время на timeSec (клампится в
 * [0, duration]) и сразу пересобрать кадр.
 */
export function seekReplay(timeSec: number): void {
  if (!replayActive || !replay) return;
  const t = Math.max(0, Math.min(duration, timeSec));
  currentTime = t;
  applyFrameAt(t);
}

/** Установить скорость проигрывания (допустимы 0.5 / 1 / 2). */
export function setReplaySpeed(speed: number): void {
  if (speed === 0.5 || speed === 1 || speed === 2) {
    playbackSpeed = speed;
  }
}

/* ------------------------------------------------------------------ */
/* Интерполяция между кадрами 1/60 с.                                  */
/* ------------------------------------------------------------------ */

/** Линейная интерполяция скаляра. */
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Сферическая интерполяция кватерниона (плоские числа x,y,z,w).
 * При dot < 0 кватернион b разворачивается, чтобы идти кратчайшим путём.
 */
function slerpPose(a: ReplayPose, b: ReplayPose, t: number): ReplayPose {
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
  if (dot > 0.9995) {
    return {
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
      z: lerp(a.z, b.z, t),
      qx: lerp(a.qx, bx, t),
      qy: lerp(a.qy, by, t),
      qz: lerp(a.qz, bz, t),
      qw: lerp(a.qw, bw, t),
    };
  }
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);
  const wa = Math.sin((1 - t) * omega) / sinOmega;
  const wb = Math.sin(t * omega) / sinOmega;
  return {
    x: a.x * wa + b.x * wb,
    y: a.y * wa + b.y * wb,
    z: a.z * wa + b.z * wb,
    qx: a.qx * wa + bx * wb,
    qy: a.qy * wa + by * wb,
    qz: a.qz * wa + bz * wb,
    qw: a.qw * wa + bw * wb,
  };
}

/** Индекс кадра i0 и доля alpha между i0 и следующим кадром для времени t. */
function frameIndices(t: number): { i0: number; i1: number; alpha: number } {
  const frames = replay!.frames;
  const last = frames.length - 1;
  let i0 = Math.floor(t / FRAME_STEP);
  if (i0 < 0) i0 = 0;
  if (i0 > last) i0 = last;
  const i1 = Math.min(i0 + 1, last);
  const dt = frames[i1].t - frames[i0].t;
  const alpha = dt > 0 ? Math.max(0, Math.min(1, (t - frames[i0].t) / dt)) : 0;
  return { i0, i1, alpha };
}

/* ------------------------------------------------------------------ */
/* Применение кадра: игрок.                                            */
/* ------------------------------------------------------------------ */

/** Последний валидный профиль техники; запасной вариант, если frameStats пуст. */
let lastProfile: EffectiveStats['profile'] | null = null;

/**
 * Записать интерполированные значения игрока в G и motion и статически
 * посадить байк на дорогу: placePlayer + spinOwnWheels. Живая физика не
 * выполняется — dt=0, чтобы база байка не сглаживалась между кадрами.
 */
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

  // Прыжок: скалярные поля интерполируются, флаги берутся дискретно.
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

  // Состояние подвески/трюка/коробки — объектные снимки, берутся дискретно.
  // Записанные stunt/gearbox всегда непусты (record.ts копирует живые объекты);
  // если снимок отсутствует, текущее состояние G не трогаем.
  const suspension = alpha < 0.5 ? p0.suspension : p1.suspension;
  G.suspension = suspension ? { ...suspension } : undefined;
  const stunt = alpha < 0.5 ? p0.stunt : p1.stunt;
  if (stunt) G.stunt = { ...stunt };
  const gearbox = alpha < 0.5 ? p0.gearbox : p1.gearbox;
  if (gearbox) G.gearbox = { ...gearbox };

  // Телеметрия движения: leanAngle и др. читаются placePlayer из motion.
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

  // Позиционирование игрока на дороге.
  const profile = frameStats && frameStats.profile ? frameStats.profile : lastProfile;
  if (profile) {
    lastProfile = profile;
    placePlayer(profile, 0);
  }
  // Колёса крутятся на пройденный за кадр путь (записанная скорость).
  const metersPerFrame = (G.speed / 3.6) * FRAME_STEP;
  spinOwnWheels(metersPerFrame * playbackSpeed);
}

/* ------------------------------------------------------------------ */
/* Применение кадра: регдоллы аварии.                                  */
/* ------------------------------------------------------------------ */

/**
 * Применить записанные позы rider/bike к телам аварии: прямая запись
 * pos/quat без запуска живой физики регдола. Позы интерполируются
 * сферически (кватернионы) и линейно (позиции). Фаза берётся дискретно
 * из ближайшего более раннего кадра.
 */
function applyCrashFrame(f0: ReplayFrame, f1: ReplayFrame, alpha: number): void {
  const c0 = f0.crash;
  const c1 = f1.crash;
  // Фаза — дискретно: берём значение кадра i0.
  crash.phase = alpha < 0.5 ? c0.phase : c1.phase;

  const applyPose = (body: RagdollBody | null, pose: ReplayPose | null): void => {
    if (!body || !pose) return;
    body.pos.x = pose.x;
    body.pos.y = pose.y;
    body.pos.z = pose.z;
    body.quat.x = pose.qx;
    body.quat.y = pose.qy;
    body.quat.z = pose.qz;
    body.quat.w = pose.qw;
  };

  // Позы интерполируются, если есть обе (иначе — только имеющаяся).
  const r0 = c0.rider;
  const r1 = c1.rider;
  if (r0 && r1) {
    applyPose(crash.rider, slerpPose(r0, r1, alpha));
  } else if (r0) {
    applyPose(crash.rider, r0);
  }
  const b0 = c0.bike;
  const b1 = c1.bike;
  if (b0 && b1) {
    applyPose(crash.bike, slerpPose(b0, b1, alpha));
  } else if (b0) {
    applyPose(crash.bike, b0);
  }
}

/* ------------------------------------------------------------------ */
/* Применение кадра: трафик.                                           */
/* ------------------------------------------------------------------ */

/** Дистанция от машины до игрока по одамилетру дорог; вне трассы — скрыть. */
function distToPlayerFor(roadId: string, roadS: number, lateralOffset: number): number {
  const odo = G.roads.odoOf(roadId, roadS);
  if (odo === null) return 1e9;
  const a = G.roads.embed(odo, lateralOffset);
  const b = G.roads.embed(G.playerS, G.laneOffset);
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.hypot(dx, dz);
}

/**
 * Направить recorded-машину по live-пулу: поиск по roadId и близости
 * roadS. Пул заморожен (updateTraffic в реплее не запускается), поэтому
 * машины сопоставляются по координатам записи, а не по id.
 */
function findPoolCar(rec: ReplayTrafficCar, used: boolean[]): TrafficCar | null {
  let best: TrafficCar | null = null;
  let bestDist = Infinity;
  const pool = G.trafficPool;
  for (let i = 0; i < pool.length; i++) {
    const car = pool[i];
    if (used[i] || !car.active) continue;
    if (car.roadId !== rec.roadId) continue;
    const d = Math.abs(car.roadS - rec.roadS);
    if (d < bestDist) {
      bestDist = d;
      best = car;
      used[i] = true;
    }
  }
  return best;
}

/**
 * Позиционирование трафика: записанные машины сопоставляются с живым
 * пулом, к каждой применяются запись (placeCar + showDetail + poseDoor),
 * оставшиеся активные машины пула скрываются. Живая физика трафика
 * (updateTraffic и движение по маршрутам) не запускается.
 */
function applyTrafficFrame(f0: ReplayFrame, f1: ReplayFrame, alpha: number): void {
  const rec0 = f0.traffic;
  const rec1 = f1.traffic;
  const used: boolean[] = [];
  const pool = G.trafficPool;
  for (let i = 0; i < pool.length; i++) used.push(false);

  // Записанные машины: интерполируются скаляры, объектные флаги дискретно.
  const n = Math.max(rec0.length, rec1.length);
  for (let k = 0; k < n; k++) {
    const a = rec0[k];
    const b = rec1[k];
    if (!a && !b) continue;
    const rec: ReplayTrafficCar = { ...((a ?? b) as ReplayTrafficCar) };
    // Интерполяция только если это та же машина (тот же roadId), иначе
    // кадр просто берётся целиком по стороне alpha.
    if (a && b && a.roadId === b.roadId) {
      rec.roadS = lerp(a.roadS, b.roadS, alpha);
      rec.lateralOffset = lerp(a.lateralOffset, b.lateralOffset, alpha);
      rec.speedKmh = lerp(a.speedKmh, b.speedKmh, alpha);
      rec.heading = lerp(a.heading, b.heading, alpha);
      rec.laneYaw = lerp(a.laneYaw, b.laneYaw, alpha);
      rec.steerAngle = lerp(a.steerAngle, b.steerAngle, alpha);
      rec.motoLean = lerp(a.motoLean, b.motoLean, alpha);
    }

    const car = findPoolCar(rec, used);
    if (!car) continue;

    // Записать кинематику в live-машину.
    car.roadS = rec.roadS;
    car.lateralOffset = rec.lateralOffset;
    car.speedKmh = rec.speedKmh;
    car.heading = rec.heading;
    car.laneYaw = rec.laneYaw;
    car.steerAngle = rec.steerAngle;
    car.laneIdx = rec.laneIdx;
    car.changingLane = rec.changingLane;
    car.motoLean = rec.motoLean;
    car.oncoming = { ...rec.oncoming };
    car.startle = { ...rec.startle };
    car.driver.doorAngle = rec.doorAngle;

    // Направление потока: записанный курс ≈ против направления дороги —
    // встречная машина (flow = -1), иначе по ходу (flow = 1).
    const flow: 1 | -1 = Math.cos(rec.heading) < 0 ? -1 : 1;
    placeCar(car, flow, 0);

    const dist = distToPlayerFor(rec.roadId, rec.roadS, rec.lateralOffset);
    const move = (rec.speedKmh / 3.6) * FRAME_STEP * playbackSpeed;
    showDetail(car, dist, move, flow, false);
    poseDoor(car);
  }

  // Машины пула, не сопоставленные с записью, скрываются.
  for (let i = 0; i < pool.length; i++) {
    const car = pool[i];
    if (car.active && !used[i]) car.model.root.visible = false;
  }
}

/* ------------------------------------------------------------------ */
/* Камера воспроизведения.                                             */
/* ------------------------------------------------------------------ */

/**
 * Расставить камеру по режиму воспроизведения. Режим 'free' — свободный
 * полёт, камера не трогается. Направление берётся из кривой дороги
 * (embed), позиция байка — из G.bikeRoot после placePlayer.
 */
function applyReplayCamera(): void {
  const cam = (G as unknown as { camera?: ReplayCamera }).camera;
  if (!cam || cameraMode === 'free') return;
  const bike = G.bikeRoot;
  const here = G.roads.embed(G.playerS, G.laneOffset);
  const fwdLen = Math.hypot(here.fx, here.fz) || 1;
  const fx = here.fx / fwdLen;
  const fz = here.fz / fwdLen;
  const rx = here.rx / fwdLen;
  const rz = here.rz / fwdLen;
  const bx = bike.position.x;
  const by = bike.position.y;
  const bz = bike.position.z;
  const d = cameraDistance;
  switch (cameraMode) {
    case 'chase':
      cam.position.x = bx - fx * d;
      cam.position.y = by + 3;
      cam.position.z = bz - fz * d;
      cam.lookAt(bx, by + 1, bz);
      break;
    case 'cockpit':
      cam.position.x = bx + fx * 0.6;
      cam.position.y = by + 0.9;
      cam.position.z = bz + fz * 0.6;
      cam.lookAt(bx + fx * 8, by + 0.7, bz + fz * 8);
      break;
    case 'side':
      cam.position.x = bx + rx * d;
      cam.position.y = by + 1.5;
      cam.position.z = bz + rz * d;
      cam.lookAt(bx, by, bz);
      break;
    case 'top':
      cam.position.x = bx;
      cam.position.y = by + d;
      cam.position.z = bz;
      cam.lookAt(bx, by, bz);
      break;
    case 'orbit': {
      const ang = currentTime * 0.5;
      cam.position.x = bx + Math.cos(ang) * d;
      cam.position.y = by + d * 0.4;
      cam.position.z = bz + Math.sin(ang) * d;
      cam.lookAt(bx, by, bz);
      break;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Сборка кадра и шаг проигрывания.                                    */
/* ------------------------------------------------------------------ */

/** Собрать и применить кадр для времени t (интерполяция между кадрами). */
function applyFrameAt(t: number): void {
  if (!replay) return;
  const { i0, i1, alpha } = frameIndices(t);
  const f0 = replay.frames[i0];
  const f1 = replay.frames[i1];
  applyPlayerFrame(f0, f1, alpha);
  applyCrashFrame(f0, f1, alpha);
  applyTrafficFrame(f0, f1, alpha);
  applyReplayCamera();
}

/**
 * Шаг проигрывания: время продвигается на dt * playbackSpeed, при
 * достижении конца происходит автоцикл в начало, затем кадр собирается
 * и применяется. На паузе время не идёт.
 */
export function stepReplay(dt: number): void {
  if (!replayActive || paused || !replay) return;
  if (!(dt > 0)) return;
  currentTime += dt * playbackSpeed;
  while (duration > 0 && currentTime >= duration) {
    currentTime -= duration;
  }
  applyFrameAt(currentTime);
}

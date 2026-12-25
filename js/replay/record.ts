/* =========================================================================
 * REPLAY: ЗАПИСЬ ПОСЛЕДНЕГО ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Хранение только в RAM: без localStorage/диска, новый заезд перезаписывает
 * старый. Кадр пишется с фиксированным шагом 1/60 с: между записями
 * sampleReplayFrame только накапливает dt и не аллоцирует ничего.
 * Снимок кадра — плоские числа и мелкие объекты; в getReplayData буфер
 * отдаётся глубокой копией, внутренний не мутируется.
 * ========================================================================= */
import type { GearboxState } from '../engine/ride/gearbox.ts';
import type { RagdollBody } from '../engine/ride/ragdoll.js';
import type { SuspensionState } from '../engine/ride/suspension.ts';
import type { StuntState } from '../engine/ride/stunts.ts';
import type { OncomingState } from '../engine/traffic/oncoming.js';
import type { StartleState } from '../engine/traffic/startle.js';
import type { MotionState } from '../loop/state.ts';
import { motion } from '../loop/state.ts';
import type { CrashState } from '../crash/state.ts';
import { crash } from '../crash/state.ts';
import { G } from '../state.js';

/** Фиксированный шаг записи: 60 кадров в секунду. */
const FRAME_STEP = 1 / 60;

/** Поза регдола: позиция и кватернион плоскими числами, без THREE-объектов. */
export interface ReplayPose {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

/** Снимок прыжка игрока (копия JumpState). */
export interface ReplayJump {
  airborne: boolean;
  height: number;
  vy: number;
  pitch: number;
  spin: number;
  flipping: boolean;
  startS: number;
  carsJumped: number;
  liveBonus: number;
  wobbleTimer: number;
}

/** Снимок телеметрии шага заезда (копия MotionState; worldContact не пишем). */
export interface ReplayMotion {
  leanAngle: number;
  latAccel: number;
  rearSlipAngle: number;
  slideTimer: number;
  swayEnergy: number;
  draft: number;
  tireSlip: number;
  tractionRatio: number;
  isBraking: boolean;
  load: number;
  settleS: number;
  windBase: number;
}

/** Снимок состояния игрока. */
export interface ReplayPlayer {
  playerS: number;
  laneOffset: number;
  lateralVelocity: number;
  speed: number;
  steerVisual: number;
  slipDriftVel: number;
  accelPitchOffset: number;
  jump: ReplayJump;
  /** Пружинно-демпферная подвеска (мелкая копия; null — нет подвески). */
  suspension: SuspensionState | null;
  stunt: StuntState | null;
  gearbox: GearboxState | null;
  motion: ReplayMotion;
}

/** Снимок аварии: фаза и позы регдолов. */
export interface ReplayCrash {
  phase: CrashState['phase'];
  rider: ReplayPose | null;
  bike: ReplayPose | null;
}

/** Кинематика и флаги активной машины трафика. */
export interface ReplayTrafficCar {
  roadId: string;
  roadS: number;
  s: number | null;
  laneIdx: number;
  lateralOffset: number;
  speedKmh: number;
  heading: number;
  laneYaw: number;
  steerAngle: number;
  changingLane: boolean;
  oncoming: OncomingState;
  startle: StartleState;
  motoLean: number;
  /** Угол открытия водительской двери (0 — нет двери/закрыта). */
  doorAngle: number;
}

/** Один кадр записи. */
export interface ReplayFrame {
  /** Секунды от старта записи. */
  t: number;
  player: ReplayPlayer;
  crash: ReplayCrash;
  traffic: ReplayTrafficCar[];
}

/** Последний заезд целиком. */
export interface ReplayRun {
  runSeed: string;
  frameCount: number;
  durationS: number;
  frames: ReplayFrame[];
}

/* ------------------------------------------------------------------ */
/* Состояние записи (только RAM, без localStorage/диска).              */
/* ------------------------------------------------------------------ */

/** Идёт ли запись текущего заезда. */
let recording = false;
/** Сид заезда, переданный в startRecording. */
let runSeed = '';
/** Буфер кадров последнего заезда; новый заезд обнуляет его. */
let frames: ReplayFrame[] = [];
/** Накопленное время до следующего кадра фиксированного шага. */
let acc = 0;

/** Поза регдола как плоские числа; null у отсутствующего тела. */
function poseOf(body: RagdollBody | null): ReplayPose | null {
  if (!body) return null;
  const p = body.pos;
  const q = body.quat;
  return { x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w };
}

/** Глубокая копия буфера для getReplayData: вызывается только по запросу. */
function cloneValue(v: unknown): unknown {
  if (Array.isArray(v)) {
    const out: unknown[] = new Array(v.length);
    for (let i = 0; i < v.length; i++) out[i] = cloneValue(v[i]);
    return out;
  }
  if (v !== null && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    const src = v as Record<string, unknown>;
    for (const k in src) out[k] = cloneValue(src[k]);
    return out;
  }
  return v;
}

/**
 * Начать запись нового заезда: буфер сбрасывается, старый заезд
 * перезаписывается.
 */
export function startRecording(seed: string): void {
  frames.length = 0;
  acc = 0;
  runSeed = seed;
  recording = true;
}

/** Завершить запись; накопленный остаток времени не дописывается. */
export function stopRecording(): void {
  recording = false;
}

/** Снимок состояния игрока; аллокации только на такте записи 1/60 с. */
function playerSnapshot(): ReplayPlayer {
  const js = G.jumpState;
  return {
    playerS: G.playerS,
    laneOffset: G.laneOffset,
    lateralVelocity: G.lateralVelocity,
    speed: G.speed,
    steerVisual: G.steerVisual,
    slipDriftVel: G.slipDriftVel,
    accelPitchOffset: G.accelPitchOffset,
    jump: {
      airborne: js.airborne,
      height: js.height,
      vy: js.vy,
      pitch: js.pitch,
      spin: js.spin,
      flipping: js.flipping,
      startS: js.startS,
      carsJumped: js.carsJumped,
      liveBonus: js.liveBonus,
      wobbleTimer: js.wobbleTimer,
    },
    suspension: G.suspension ? { ...G.suspension } : null,
    stunt: { ...G.stunt },
    gearbox: { ...G.gearbox },
    motion: motionSnapshot(),
  };
}

/** Снимок телеметрии движения без worldContact. */
function motionSnapshot(): Pick<MotionState, Exclude<keyof MotionState, 'worldContact'>> {
  const m = motion;
  return {
    leanAngle: m.leanAngle,
    latAccel: m.latAccel,
    rearSlipAngle: m.rearSlipAngle,
    slideTimer: m.slideTimer,
    swayEnergy: m.swayEnergy,
    draft: m.draft,
    tireSlip: m.tireSlip,
    tractionRatio: m.tractionRatio,
    isBraking: m.isBraking,
    load: m.load,
    settleS: m.settleS,
    windBase: m.windBase,
  };
}

/** Снимок аварии: фаза и позы регдолов (rider/bike). */
function crashSnapshot(): ReplayCrash {
  return {
    phase: crash.phase,
    rider: poseOf(crash.rider),
    bike: poseOf(crash.bike),
  };
}

/** Кинематика и флаги активных машин трафика; for вместо map/filter. */
function trafficSnapshot(): ReplayTrafficCar[] {
  const out: ReplayTrafficCar[] = [];
  const pool = G.trafficPool;
  for (let i = 0; i < pool.length; i++) {
    const car = pool[i];
    if (!car.active) continue;
    out.push({
      roadId: car.roadId,
      roadS: car.roadS,
      s: car.s,
      laneIdx: car.laneIdx,
      lateralOffset: car.lateralOffset,
      speedKmh: car.speedKmh,
      heading: car.heading,
      laneYaw: car.laneYaw,
      steerAngle: car.steerAngle,
      changingLane: car.changingLane,
      oncoming: { ...car.oncoming },
      startle: { ...car.startle },
      motoLean: car.motoLean ?? 0,
      doorAngle: car.driver.doorAngle,
    });
  }
  return out;
}

/** Записать один кадр фиксированного шага; вызывается только из sampleReplayFrame. */
function pushFrame(): void {
  frames.push({
    t: frames.length * FRAME_STEP,
    player: playerSnapshot(),
    crash: crashSnapshot(),
    traffic: trafficSnapshot(),
  });
}

/**
 * Накопление времени и запись кадров с фиксированным шагом 1/60 с.
 * Между тактами записи только складывает dt — без аллокаций в кадре.
 */
export function sampleReplayFrame(dt: number): void {
  if (!recording) return;
  if (!(dt > 0)) return;
  acc += dt;
  while (acc >= FRAME_STEP) {
    acc -= FRAME_STEP;
    pushFrame();
  }
}

/** Есть ли записанный заезд для воспроизведения. */
export function hasReplay(): boolean {
  return frames.length > 0;
}

/**
 * Данные последнего заезда: глубокая копия буфера, внутренний буфер
 * не отдаётся. null, если записанных кадров нет.
 */
export function getReplayData(): ReplayRun | null {
  if (frames.length === 0) return null;
  return {
    runSeed,
    frameCount: frames.length,
    durationS: frames.length * FRAME_STEP,
    frames: (frames as unknown[]).map((f) => cloneValue(f) as ReplayFrame),
  };
}

/** Очистить буфер последнего заезда (и запись, если шла). */
export function clearReplay(): void {
  frames.length = 0;
  acc = 0;
  runSeed = '';
  recording = false;
}
/* =========================================================================
 * REPLAY: ЗАПИСЬ ПОСЛЕДНЕГО ЗАЕЗДА (КОЛЬЦЕВОЙ БУФЕР В RAM)
 * -------------------------------------------------------------------------
 * Хранение только в RAM, без localStorage и диска. Буфер ограничен
 * последними MAX_REPLAY_SECONDS секундами заезда (кольцевой буфер фиксированного
 * размера, без неограниченного роста памяти на длинных заездах).
 * Кадры пишутся с фиксированным шагом REPLAY_FRAME_STEP (1/60 с), включая
 * полную фазу полёта рэгдолла при ДТП.
 * ========================================================================= */
import { todCycleTime } from '../atmosphere.js';
import { selectedBike } from '../catalog.js';
import { crashRiderRoadS } from '../crash/index.js';
import { type CrashState, crash } from '../crash/state.js';
import type { ReplayPose } from '../engine/replay/interp.js';
import type { GearboxState } from '../engine/ride/gearbox.js';
import type { RagdollBody } from '../engine/ride/ragdoll.js';
import type { StuntState } from '../engine/ride/stunts.js';
import type { SuspensionState } from '../engine/ride/suspension.js';
import { isQuteBody } from '../engine/ride/vehicle.js';
import type { OncomingState } from '../engine/traffic/oncoming.js';
import type { StartleState } from '../engine/traffic/startle.js';
import { type MotionState, motion } from '../loop/state.js';
import { G } from '../state.js';

/** Фиксированный шаг записи: 60 кадров в секунду. */
export const REPLAY_FRAME_STEP = 1 / 60;

/** Максимальная длительность хранимого повтора (последние 90 с заезда). */
const MAX_REPLAY_SECONDS = 90;
const MAX_FRAMES = MAX_REPLAY_SECONDS * 60;

interface ReplayJump {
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

type ReplayMotion = Omit<MotionState, 'worldContact'>;

interface ReplayPlayer {
  playerS: number;
  laneOffset: number;
  lateralVelocity: number;
  speed: number;
  steerVisual: number;
  slipDriftVel: number;
  accelPitchOffset: number;
  jump: ReplayJump;
  suspension: SuspensionState | null;
  stunt: StuntState | null;
  gearbox: GearboxState | null;
  motion: ReplayMotion;
}

interface ReplayCrash {
  phase: CrashState['phase'];
  time: number;
  riderS: number;
  rider: ReplayPose | null;
  bike: ReplayPose | null;
}

/** Кинематика и флаги активной машины трафика с точным индексом в G.trafficPool. */
export interface ReplayTrafficCar {
  poolIdx: number;
  roadId: string;
  roadS: number;
  s: number | null;
  wx: number;
  wy: number;
  wz: number;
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
  rampHeight: number;
  rampPitch: number;
  doorAngle: number;
}

/** Один кадр записи. */
export interface ReplayFrame {
  /** Секунды от старта записи (не мутируется при чтении). */
  t: number;
  tod: number;
  player: ReplayPlayer;
  crash: ReplayCrash;
  traffic: ReplayTrafficCar[];
}

/** Снимок записанного заезда (только для чтения в playback.ts). */
export interface ReplayRun {
  readonly runSeed: string;
  readonly isQute: boolean;
  readonly startTime: number;
  readonly frameCount: number;
  readonly durationS: number;
  readonly frames: readonly ReplayFrame[];
}

/* ------------------------------------------------------------------ */
/* Кольцевой буфер записи (только RAM).                                */
/* ------------------------------------------------------------------ */

let recording = false;
let runSeed = '';
let recordedQute = false;
const ring: ReplayFrame[] = [];
let writeIdx = 0;
let totalRecorded = 0;
let acc = 0;

function poseOf(body: RagdollBody | null): ReplayPose | null {
  if (!body) return null;
  const p = body.pos;
  const q = body.quat;
  return { x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w };
}

/** Начать запись нового заезда: буфер сбрасывается, старый заезд перезаписывается. */
export function startRecording(seed: string): void {
  ring.length = 0;
  writeIdx = 0;
  totalRecorded = 0;
  acc = 0;
  runSeed = seed;
  recordedQute = isQuteBody(selectedBike().vType);
  recording = true;
}

/** Завершить запись. */
export function stopRecording(): void {
  recording = false;
}

/** Идёт ли сейчас запись. */
export function isRecording(): boolean {
  return recording;
}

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
  };
}

function crashSnapshot(): ReplayCrash {
  return {
    phase: crash.phase,
    time: crash.time,
    riderS: crash.phase !== 'ride' ? crashRiderRoadS() : G.playerS,
    rider: poseOf(crash.rider),
    bike: poseOf(crash.bike),
  };
}

function trafficSnapshot(): ReplayTrafficCar[] {
  const out: ReplayTrafficCar[] = [];
  const pool = G.trafficPool;
  for (let i = 0; i < pool.length; i++) {
    const car = pool[i];
    if (!car.active) continue;
    const pos = car.model.root.position;
    out.push({
      poolIdx: i,
      roadId: car.roadId,
      roadS: car.roadS,
      s: car.s,
      wx: pos.x,
      wy: pos.y,
      wz: pos.z,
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
      rampHeight: car.rampHeight ?? 0,
      rampPitch: car.rampPitch ?? 0,
      doorAngle: car.driver.doorAngle,
    });
  }
  return out;
}

function pushFrame(): void {
  const frame: ReplayFrame = {
    t: totalRecorded * REPLAY_FRAME_STEP,
    tod: todCycleTime,
    player: playerSnapshot(),
    crash: crashSnapshot(),
    traffic: trafficSnapshot(),
  };
  if (ring.length < MAX_FRAMES) {
    ring.push(frame);
  } else {
    ring[writeIdx] = frame;
  }
  writeIdx = (writeIdx + 1) % MAX_FRAMES;
  totalRecorded += 1;
}

/**
 * Накопление времени и запись кадров с фиксированным шагом 1/60 с.
 * Между тактами записи только складывает dt — без аллокаций в кадре.
 */
export function sampleReplayFrame(dt: number): void {
  if (!recording || !(dt > 0)) return;
  acc += Math.min(dt, 0.1);
  while (acc >= REPLAY_FRAME_STEP) {
    acc -= REPLAY_FRAME_STEP;
    pushFrame();
  }
}

/** Есть ли записанный заезд для воспроизведения. */
export function hasReplay(): boolean {
  return ring.length > 0;
}

/**
 * Возвращает хронологический список кадров последнего заезда без глубокого
 * клонирования и без мутации таймстампов в кольцевом буфере.
 */
export function getReplayData(): ReplayRun | null {
  const count = ring.length;
  if (count === 0) return null;
  let ordered: ReplayFrame[];
  if (count < MAX_FRAMES) {
    ordered = ring.slice();
  } else {
    ordered = new Array<ReplayFrame>(count);
    for (let i = 0; i < count; i++) {
      ordered[i] = ring[(writeIdx + i) % MAX_FRAMES];
    }
  }
  const startTime = ordered[0].t;
  const durationS = Math.max(0, ordered[count - 1].t - startTime);
  return {
    runSeed,
    isQute: recordedQute,
    startTime,
    frameCount: count,
    durationS,
    frames: ordered,
  };
}

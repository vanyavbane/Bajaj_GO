/* =========================================================================
 * REPLAY: ЗАПИСЬ ПОСЛЕДНЕГО ЗАЕЗДА (КОЛЬЦЕВОЙ БУФЕР В RAM)
 * -------------------------------------------------------------------------
 * В RAM — последние MAX_REPLAY_SECONDS секунд заезда. На конце записи заезд
 * уходит в IndexedDB (store.ts).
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
import type { Ride } from '../engine/road/network.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import { world } from '../roads/world.js';
import { G } from '../state.js';
import { weather } from '../weather.js';
import { followRoads, type RoadTape, roadOps, roadTape } from './roads.js';
import { captureScenery, type SceneryFrame } from './scenery.js';
import { isReplayAutoSaveEnabled } from './settings.js';
import { copyMotion, type MotionSnapshot } from './snapshot.js';
import { saveReplayRun } from './store.js';

/** Фиксированный шаг записи: 60 кадров в секунду. */
export const REPLAY_FRAME_STEP = 1 / 60;

/** Сколько после удара дописываем: полёт и падение, а не обрыв на окне итогов. */
const CRASH_TAIL_S = 4;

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

export interface ReplayPlayer {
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
  motion: MotionSnapshot;
}

interface ReplayCrash {
  phase: CrashState['phase'];
  time: number;
  riderS: number;
  rider: ReplayPose | null;
  bike: ReplayPose | null;
}

/** Погода в момент кадра (чтобы дождь и мокрый асфальт совпадали в реплее). */
interface ReplayWeather {
  rain: number;
  cloud: number;
  wet: number;
}

/** Записанные позы упавшего мотоцикла трафика и его райдера. */
interface ReplayTrafficMotoCrash {
  bike: ReplayPose;
  rider: ReplayPose;
}

/** Машина трафика в кадре: номер в G.trafficPool, поза в мире и то, что видно на модели. */
export interface ReplayTrafficCar extends ReplayPose {
  poolIdx: number;
  speedKmh: number;
  steerAngle: number;
  /** 1 — едет от начала своей дороги к концу, −1 — навстречу. */
  flow: 1 | -1;
  headGlow: boolean;
  doorAngle: number;
  motoCrash: ReplayTrafficMotoCrash | null;
}

/** Один кадр записи. */
export interface ReplayFrame {
  /** Секунды от старта записи (не мутируется при чтении). */
  t: number;
  tod: number;
  weather: ReplayWeather;
  player: ReplayPlayer;
  crash: ReplayCrash;
  /** Где байк на сети дорог и сколько записей в её журнале к этому кадру. */
  ride: Ride;
  roadOps: number;
  traffic: ReplayTrafficCar[];
  scenery: SceneryFrame;
}

/** Снимок записанного заезда (только для чтения в playback.ts и store.ts). */
export interface ReplayRun {
  readonly runSeed: string;
  readonly bikeId: string;
  readonly isQute: boolean;
  readonly roads: RoadTape;
  readonly endedInCrash: boolean;
  readonly distanceM: number;
  readonly maxSpeedKmh: number;
  readonly startTime: number;
  readonly frameCount: number;
  readonly durationS: number;
  readonly frames: readonly ReplayFrame[];
}

/* ------------------------------------------------------------------ */
/* Кольцевой буфер записи (RAM + автосохранение в IndexedDB).          */
/* ------------------------------------------------------------------ */

let recording = false;
let savedCurrentRun = false;
let runSeed = '';
let recordedBikeId = '';
let recordedQute = false;
/** Дороги законченной записи. */
let roads: RoadTape | null = null;
let recordedCrash = false;
let recordedMaxSpeed = 0;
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

/** Начать запись нового заезда (если автосохранение включено в настройках). */
export function startRecording(seed: string): void {
  // Рестарт раньше, чем дописалось падение: прошлый заезд всё равно сохраняется.
  stopRecording();
  ring.length = 0;
  writeIdx = 0;
  totalRecorded = 0;
  acc = 0;
  savedCurrentRun = false;
  recordedCrash = false;
  recordedMaxSpeed = 0;
  if (!isReplayAutoSaveEnabled()) {
    recording = false;
    return;
  }
  runSeed = seed;
  const bike = selectedBike();
  recordedBikeId = bike.id;
  recordedQute = isQuteBody(bike.vType);
  roads = null;
  followRoads();
  recording = true;
}

/** Завершить запись и (при включённом автосохранении) сохранить трек в IndexedDB. */
export function stopRecording(persist = true): void {
  if (!recording) return;
  recording = false;
  roads = roadTape();
  if (!persist || savedCurrentRun || ring.length === 0 || !isReplayAutoSaveEnabled()) return;
  const data = getReplayData();
  if (!data) return;
  savedCurrentRun = true;
  void saveReplayRun(data);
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
    motion: copyMotion(),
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
  G.trafficPool.forEach((car, poolIdx) => {
    if (!car.active) return;
    const { position: p, quaternion: q } = car.model.root;
    const flow = Math.cos(car.heading) < 0 ? -1 : 1;
    const mc = car.motoCrash;
    out.push({
      poolIdx,
      x: p.x,
      y: p.y,
      z: p.z,
      qx: q.x,
      qy: q.y,
      qz: q.z,
      qw: q.w,
      speedKmh: car.speedKmh,
      steerAngle: car.steerAngle,
      flow,
      headGlow: car.s == null || flow < 0 || isKnockedOver(car.oncoming),
      doorAngle: car.driver.doorAngle,
      motoCrash: mc ? { bike: poseOf(mc.bike.body)!, rider: poseOf(mc.rider.body)! } : null,
    });
  });
  return out;
}

function pushFrame(): void {
  if (!world.ride) return;
  if (crash.phase !== 'ride') recordedCrash = true;
  if (Number.isFinite(G.speed) && G.speed > recordedMaxSpeed) recordedMaxSpeed = G.speed;
  const frame: ReplayFrame = {
    t: totalRecorded * REPLAY_FRAME_STEP,
    tod: todCycleTime,
    weather: { rain: weather.rain, cloud: weather.cloud, wet: weather.wet },
    player: playerSnapshot(),
    crash: crashSnapshot(),
    ride: { ...world.ride },
    roadOps: roadOps(),
    traffic: trafficSnapshot(),
    scenery: captureScenery(),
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
  if (crash.time >= CRASH_TAIL_S && crash.phase !== 'ride') stopRecording();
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
  if (count === 0 || !roads) return null;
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
  const startS = ordered[0].player.playerS;
  const endS = ordered[count - 1].player.playerS;
  return {
    runSeed,
    bikeId: recordedBikeId,
    isQute: recordedQute,
    roads,
    endedInCrash: recordedCrash,
    distanceM: Math.max(0, endS - startS),
    maxSpeedKmh: recordedMaxSpeed,
    startTime,
    frameCount: count,
    durationS,
    frames: ordered,
  };
}

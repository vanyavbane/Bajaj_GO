import type { CrashState } from '../crash/state.js';
import type { ReplayPose } from '../engine/replay/interp.js';
import type { GearboxState } from '../engine/ride/gearbox.js';
import type { StuntState } from '../engine/ride/stunts.js';
import type { SuspensionState } from '../engine/ride/suspension.js';
import type { Ride } from '../engine/road/network.js';
import type { RoadTape } from './roads.js';
import type { SceneryFrame } from './scenery.js';
import type { MotionSnapshot } from './snapshot.js';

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

export interface ReplayCrash {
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

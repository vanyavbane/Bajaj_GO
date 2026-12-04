/** Чистая логика скорой: параметры, фазы, одометр, мигалки. Без Three.js/DOM. */
import { crashOverlap } from './contact.ts';

export const AMBULANCE_MIN_SPEED_KMH = 55;
export const AMBULANCE_RUN_M = 1500;
export const AMBULANCE_SPAWN_AHEAD_MIN_M = 10;
export const AMBULANCE_SPAWN_AHEAD_MAX_M = 20;
export const AMBULANCE_STOP_DECEL_MPS2 = 3.5;
export const AMBULANCE_LINGER_S = 4;
export const AMBULANCE_BEACON_HZ = 3;
export const AMBULANCE_YIELD_LOOK_MIN_M = 6;
export const AMBULANCE_YIELD_LOOK_MAX_M = 60;
export const AMBULANCE_PLAYER_CORRIDOR_MIN_M = 8;
export const AMBULANCE_PLAYER_CORRIDOR_MAX_M = 15;
/** Бампер скорой почти коснулся блокера — пора выбивать его с полосы. */
export const AMBULANCE_RAM_GAP_M = 1.2;
/** Сбитая машина улетает вбок не меньше и не дальше этого, метры. */
export const AMBULANCE_KNOCK_MIN_M = 2.4;
export const AMBULANCE_KNOCK_MAX_M = 8;

export type AmbulancePhase = 'approach' | 'stopping' | 'lingering' | 'done';

export interface AmbulanceState {
  phase: AmbulancePhase;
  /** Пройдено по маршруту с момента старта, метры. */
  traveledM: number;
  /** Сколько стоит у обочины, секунды. */
  lingerS: number;
  /** Время работы мигалок, секунды. */
  beaconT: number;
}

export function createAmbulanceState(): AmbulanceState {
  return { phase: 'approach', traveledM: 0, lingerS: 0, beaconT: 0 };
}

export function ambulanceTargetSpeedKmh(playerSpeedKmh: number): number {
  const p = Number.isFinite(playerSpeedKmh) ? Math.max(0, playerSpeedKmh) : 0;
  return Math.max(AMBULANCE_MIN_SPEED_KMH, p);
}

/** Шаг одометра и фаз. `movedM` — фактически пройденные метры за кадр. */
export function stepAmbulance(
  state: AmbulanceState,
  dt: number,
  movedM: number,
  speedKmh: number,
): AmbulanceState {
  if (state.phase === 'done') return state;
  const t = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  const move = Number.isFinite(movedM) ? Math.max(0, movedM) : 0;
  const next: AmbulanceState = {
    phase: state.phase,
    traveledM: state.traveledM + (state.phase === 'approach' ? move : 0),
    lingerS: state.lingerS,
    beaconT: state.beaconT + t,
  };

  if (next.phase === 'approach' && next.traveledM >= AMBULANCE_RUN_M) {
    next.phase = 'stopping';
  }
  if (next.phase === 'stopping' && speedKmh <= 0.5) {
    next.phase = 'lingering';
    next.lingerS = 0;
  }
  if (next.phase === 'lingering') {
    next.lingerS += t;
    if (next.lingerS >= AMBULANCE_LINGER_S) next.phase = 'done';
  }
  return next;
}

/** Плавное торможение до остановки. */
export function ambulanceStopSpeedKmh(currentKmh: number, dt: number): number {
  const cur = Number.isFinite(currentKmh) ? Math.max(0, currentKmh) : 0;
  const t = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  const decelKmhPerS = AMBULANCE_STOP_DECEL_MPS2 * 3.6;
  return Math.max(0, cur - decelKmhPerS * t);
}

export interface AmbulanceBeacon {
  left: number;
  right: number;
}

/** Две синие мигалки по очереди. 0..1 — яркость. */
export function ambulanceBeacon(beaconT: number): AmbulanceBeacon {
  const t = Number.isFinite(beaconT) ? Math.max(0, beaconT) : 0;
  const phase = (t * AMBULANCE_BEACON_HZ) % 1;
  const leftOn = phase < 0.5;
  const p = leftOn ? phase : phase - 0.5;
  const pulse = 0.65 + 0.35 * Math.sin(p * Math.PI * 4);
  return leftOn ? { left: pulse, right: 0.04 } : { left: 0.04, right: pulse };
}

/** Стоит ли уступать скорой: попутная машина впереди на её полосе. */
export function ambulanceShouldYield(
  carS: number,
  ambulanceS: number,
  lookMinM = AMBULANCE_YIELD_LOOK_MIN_M,
  lookMaxM = AMBULANCE_YIELD_LOOK_MAX_M,
): boolean {
  const distAhead = carS - ambulanceS;
  return distAhead >= lookMinM && distAhead <= lookMaxM;
}

/** Скорая в коридоре впереди игрока: держим байк в её полосе. */
export function ambulanceLeadCorridor(playerS: number, ambulanceS: number): boolean {
  const distAhead = ambulanceS - playerS;
  return distAhead >= AMBULANCE_PLAYER_CORRIDOR_MIN_M && distAhead <= AMBULANCE_PLAYER_CORRIDOR_MAX_M;
}

/**
 * Пора выбивать блокера: соседняя полоса занята, машина ещё не в кувырке,
 * а зазор между бамперами уже почти нулевой. `laneFree` — перестроение
 * началось или свободная полоса есть.
 */
export function ambulanceShouldKnock(
  gapM: number,
  laneFree: boolean,
  blockerTumbling = false,
): boolean {
  if (laneFree || blockerTumbling) return false;
  return Number.isFinite(gapM) && gapM <= AMBULANCE_RAM_GAP_M;
}

/**
 * Куда и насколько унести сбитую машину: знак — сторона обочины,
 * расстояние ограничено, чтобы кузов не улетел через всю карту.
 */
export function ambulanceKnockOffset(
  fromLat: number,
  toLat: number,
): { dir: 1 | -1; distanceM: number } {
  const delta = (Number.isFinite(toLat) ? toLat : 0) - (Number.isFinite(fromLat) ? fromLat : 0);
  const distanceM = Math.max(AMBULANCE_KNOCK_MIN_M, Math.min(AMBULANCE_KNOCK_MAX_M, Math.abs(delta)));
  return { dir: delta < 0 ? -1 : 1, distanceM };
}

export interface AmbulanceContact {
  dS: number;
  dLat: number;
  airborne: boolean;
  height: number;
  halfLength: number;
  halfWidth: number;
  roofHeight: number;
  playerHalfW: number;
}

/**
 * Байк задел скорую. Высокий прыжок над крышей — не удар; всё остальное —
 * смертельное столкновение, без окна выбора лекарств.
 */
export function ambulanceContact(hit: AmbulanceContact): boolean {
  if (hit.airborne && hit.height >= hit.roofHeight * 0.58) return false;
  return crashOverlap(hit.dS, hit.dLat, hit.halfLength, hit.halfWidth, hit.playerHalfW);
}

/** Реакция встречных машин на игрока, выехавшего на встречную полосу.
 *  Только правила и таймеры: Three.js, дороги и пул остаются в js/traffic/. */

import { runStream } from '../random.ts';
import type { Lane } from '../road/lanes.ts';

/** Случайность подсистемы «oncoming»: свой поток от зерна заезда. */
const oncomingRandom = runStream('oncoming');

/** Всё подкручивается здесь.Дистанции — по одометру маршрута, секунды — реальное время. */
export const ONCOMING_PARAMS = Object.freeze({
  /** Дальность моргания: ближе и дальше фар не видно. */
  flashMinM: 20,
  flashMaxM: 80,
  /** Зона, где бросается один шанс 2%. */
  reactionMinM: 30,
  reactionMaxM: 60,
  /** Сколько ближайших машин моргают одновременно. */
  maxFlashers: 3,
  /** Одна серия: 2–3 вспышки, интервал 0.2–0.4 с, пауза 1–2 с. */
  flashPulses: 3,
  flashOnS: 0.22,
  flashOffS: 0.3,
  flashPauseS: 1.4,
  /** Во сколько раз увеличивается glow-спрайт фары на вспышке. */
  flashScale: 1.7,
  /** Перестроение до решения: кувыркаться или нет. */
  maneuverS: 1.2,
  /** Кинематический кувырок и время «лежания» перед уходом в пул. */
  tumbleS: 2.6,
  downS: 3.5,
  /** Сбитая скорой машина лежит на обочине дольше: игрок успевает проехать мимо. */
  knockedDownS: 60,
  /** Разлёт кувырка по умолчанию, метры от прежней оси. */
  tumbleLateral: 1.1,
  chance: 0.02,
} as const);

type OncomingPhase = 'idle' | 'maneuver' | 'tumble' | 'down';

/** Состояние одной машины. Живёт в объекте трафика, сбрасывается на спавне/hide. */
export interface OncomingState {
  phase: OncomingPhase;
  /** Шанс проверяется один раз за время жизни машины, даже если не выпал. */
  rolled: boolean;
  targetLaneIdx: number | null;
  /** Куда уходит кузов при кувырке: −1 влево от оси дороги, +1 вправо. */
  tumbleDir: 1 | -1;
  maneuverTimer: number;
  tumbleTimer: number;
  downTimer: number;
  wasChanging: boolean;
  flashOn: boolean;
  flashPulse: number;
  flashTimer: number;
  /** Готовая поза для placeOnNetwork и латерального сдвига коллизии. */
  pitch: number;
  roll: number;
  height: number;
  lateral: number;
  /** На сколько метров кузов улетает вбок за кувырок. */
  tumbleLateral: number;
  /** Сбита скорой: улетает на обочину и лежит там долго. */
  knocked: boolean;
}

/** Машина кувыркается или лежит: она вне потока, обычная логика полос её не трогает. */
export function isKnockedOver(state: Pick<OncomingState, 'phase'>): boolean {
  return state.phase === 'tumble' || state.phase === 'down';
}

export function createOncomingState(): OncomingState {
  return {
    phase: 'idle',
    rolled: false,
    targetLaneIdx: null,
    tumbleDir: 1,
    maneuverTimer: 0,
    tumbleTimer: 0,
    downTimer: 0,
    wasChanging: false,
    flashOn: false,
    flashPulse: 0,
    flashTimer: 0,
    pitch: 0,
    roll: 0,
    height: 0,
    lateral: 0,
    tumbleLateral: ONCOMING_PARAMS.tumbleLateral,
    knocked: false,
  };
}

/** Сброс на место без замены объекта: машина из пула не должна тащить кувырок в новый заезд. */
export function resetOncomingState(state: OncomingState): void {
  Object.assign(state, createOncomingState());
}

/** Расстояние до встречной машины по ходу байка: она едет навстречу, s убывает. */
export function inFlashRange(ahead: number): boolean {
  return Number.isFinite(ahead) && ahead >= ONCOMING_PARAMS.flashMinM && ahead <= ONCOMING_PARAMS.flashMaxM;
}

export function inReactionRange(ahead: number): boolean {
  return Number.isFinite(ahead) && ahead >= ONCOMING_PARAMS.reactionMinM && ahead <= ONCOMING_PARAMS.reactionMaxM;
}

/** Моргание трёх вспышек с паузой. `allowed` выключает его сразу, фары возвращаются в норму. */
export function stepOncomingFlash(state: OncomingState, dt: number, allowed: boolean): boolean {
  if (!allowed) {
    if (state.flashOn || state.flashTimer !== 0 || state.flashPulse !== 0) {
      state.flashOn = false;
      state.flashTimer = 0;
      state.flashPulse = 0;
    }
    return false;
  }
  if (state.flashTimer > 0) {
    state.flashTimer = Math.max(0, state.flashTimer - dt);
    return state.flashOn && state.flashTimer > 0;
  }
  if (state.flashOn) {
    state.flashOn = false;
    state.flashPulse += 1;
    if (state.flashPulse >= ONCOMING_PARAMS.flashPulses) {
      state.flashPulse = 0;
      state.flashTimer = ONCOMING_PARAMS.flashPauseS;
    } else {
      state.flashTimer = ONCOMING_PARAMS.flashOffS;
    }
    return false;
  }
  state.flashOn = true;
  state.flashTimer = ONCOMING_PARAMS.flashOnS;
  return true;
}

/** Один бросок на машину. Возвращает false и при повторном вызове: шанс не накапливается. */
export function rollOncoming(state: OncomingState, rng: () => number = oncomingRandom): boolean {
  if (state.rolled) return false;
  state.rolled = true;
  return rng() < ONCOMING_PARAMS.chance;
}

/** Ближайшая свободная полоса того же направления. null — перестроение некуда, манёвр пойдёт по таймеру. */
export function chooseOncomingLane(
  lanes: readonly Lane[],
  laneIdx: number,
  free: (lane: Lane) => boolean
): number | null {
  const here = lanes[laneIdx];
  if (!here || here.direction !== 'against') return null;
  let best: Lane | null = null;
  let bestDist = Infinity;
  for (const lane of lanes) {
    if (lane.index === laneIdx || lane.direction !== here.direction) continue;
    const dist = Math.abs(lane.offset - here.offset);
    if (dist < 0.1 || dist >= bestDist) continue;
    if (!free(lane)) continue;
    best = lane;
    bestDist = dist;
  }
  return best ? best.index : null;
}

/** Манёвр начат: флаг rolled уже выставлен, повторного броска не будет. */
export function beginOncomingManeuver(
  state: OncomingState,
  targetLaneIdx: number | null,
  fromLat: number,
  toLat: number
): void {
  state.phase = 'maneuver';
  state.targetLaneIdx = targetLaneIdx;
  state.maneuverTimer = ONCOMING_PARAMS.maneuverS;
  state.wasChanging = targetLaneIdx != null;
  state.tumbleDir = toLat < fromLat ? -1 : 1;
  state.pitch = 0;
  state.roll = 0;
  state.height = 0;
  state.lateral = 0;
  state.tumbleLateral = ONCOMING_PARAMS.tumbleLateral;
  state.knocked = false;
}

/** Сбитую машину уносит вбок не меньше и не больше этого, м. */
export const KNOCK_MIN_M = 2.4;
export const KNOCK_MAX_M = 8;

/**
 * Куда и насколько унести сбитую машину: знак — сторона обочины,
 * расстояние ограничено, чтобы кузов не улетел через всю карту.
 */
export function knockOffset(fromLat: number, toLat: number): { dir: 1 | -1; distanceM: number } {
  const delta = (Number.isFinite(toLat) ? toLat : 0) - (Number.isFinite(fromLat) ? fromLat : 0);
  const distanceM = Math.max(KNOCK_MIN_M, Math.min(KNOCK_MAX_M, Math.abs(delta)));
  return { dir: delta < 0 ? -1 : 1, distanceM };
}

/**
 * Сбитая скорой или гирей машина: сразу кувырок, без манёвра и поворотника.
 * `lateralM` — на сколько метров её уносит вбок (к обочине).
 */
export function beginKnockedTumble(state: OncomingState, dir: 1 | -1, lateralM: number): void {
  state.phase = 'tumble';
  state.targetLaneIdx = null;
  state.wasChanging = false;
  state.tumbleDir = dir;
  state.tumbleTimer = ONCOMING_PARAMS.tumbleS;
  state.tumbleLateral = Math.max(0.6, Number.isFinite(lateralM) ? Math.abs(lateralM) : ONCOMING_PARAMS.tumbleLateral);
  state.knocked = true;
  state.pitch = 0;
  state.roll = 0;
  state.height = 0;
  state.lateral = 0;
}

export type ManeuverEnd = 'none' | 'settle' | 'tumble';

/**
 * Конец перестроения: завершение смены полосы или страховочный таймер.
 * `stillWrongWay` — игрок так и не ушёл со встречки; только тогда кувырок.
 */
export function stepOncomingManeuver(
  state: OncomingState,
  dt: number,
  changingLane: boolean,
  stillWrongWay: boolean
): ManeuverEnd {
  if (state.phase !== 'maneuver') return 'none';
  const byLane = state.wasChanging && !changingLane;
  if (!byLane) state.maneuverTimer = Math.max(0, state.maneuverTimer - dt);
  state.wasChanging = changingLane;
  if (!byLane && state.maneuverTimer > 0) return 'none';

  state.targetLaneIdx = null;
  if (!stillWrongWay) {
    state.phase = 'idle';
    return 'settle';
  }
  state.phase = 'tumble';
  state.tumbleTimer = ONCOMING_PARAMS.tumbleS;
  return 'tumble';
}

/** Кинематика кувырка: разворот с замедлением, подскок и смещение в сторону. */
export function stepOncomingTumble(state: OncomingState, dt: number): void {
  if (state.phase !== 'tumble') return;
  state.tumbleTimer = Math.max(0, state.tumbleTimer - dt);
  const t = 1 - state.tumbleTimer / ONCOMING_PARAMS.tumbleS;
  const ease = 1 - (1 - t) * (1 - t);
  state.pitch = Math.PI * 2 * ease;
  state.roll = Math.PI * 0.5 * state.tumbleDir * ease;
  state.height = Math.sin(Math.PI * ease) * (state.knocked ? 2.2 : 1.5);
  state.lateral = ease * state.tumbleLateral * state.tumbleDir;
  if (state.tumbleTimer <= 0) {
    state.phase = 'down';
    state.downTimer = state.knocked ? ONCOMING_PARAMS.knockedDownS : ONCOMING_PARAMS.downS;
    state.height = 0.18;
    state.lateral = state.tumbleLateral * state.tumbleDir;
  }
}

/** Лежит на дороге ещё downS секунд, затем true — машину уводят в пул. */
export function stepOncomingDown(state: OncomingState, dt: number): boolean {
  if (state.phase !== 'down') return false;
  state.downTimer = Math.max(0, state.downTimer - dt);
  return state.downTimer <= 0;
}

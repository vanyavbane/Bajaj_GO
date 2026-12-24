/**
 * Вилли, стоппи и дрифт. Без DOM и Three.js.
 *
 * Трюк начинает сам игрок: короткое нажатие и сразу второе с удержанием. Газ — вилли
 * (у Qute Юры — дрифт), тормоз — стоппи. Дальше байк — перевёрнутый маятник: педаль
 * поднимает колесо, без неё оно опускается. Держать надо у точки баланса. Первый перебор
 * байк вытягивает сам, второй вскоре после него — переворот.
 */

import { clamp } from '../math.ts';
import { worldMeters } from './bike.ts';
import type { VehicleHandlingProfile } from './chassis.ts';

/** Маятник одного трюка. Углы в радианах, ускорения в рад/с². */
export interface BalanceTuning {
  /** Угол, на котором колесо висит само. */
  balance: number;
  /** Дальше этого угла байк заметно раскачивает: пора отпускать педаль. */
  danger: number;
  /** Дальше этого — перебор: байк вытягивает сам или переворачивается. */
  limit: number;
  /** Скорость подъёма в момент старта, рад/с. */
  kick: number;
  /** Как сильно поднимает педаль. */
  lift: number;
  /** Как сильно тянет вниз вес: полностью внизу и ноль в точке баланса. */
  weight: number;
  /** Опускание без педали поверх веса: работает и за точкой баланса, поэтому спастись можно. */
  settle: number;
  /** Затухание, 1/с. */
  damping: number;
  /** Очки за метр в точке баланса. */
  pointsPerM: number;
}

export const WHEELIE: Readonly<BalanceTuning> = {
  balance: 0.62,
  danger: 0.84,
  limit: 1.1,
  kick: 1,
  lift: 2.2,
  weight: 1.6,
  settle: 0.9,
  damping: 3,
  pointsPerM: 0.15,
};

export const STOPPIE: Readonly<BalanceTuning> = {
  balance: 0.52,
  danger: 0.7,
  limit: 0.95,
  kick: 1,
  lift: 2.3,
  weight: 1.5,
  settle: 1,
  damping: 3,
  pointsPerM: 0.8,
};

export const STUNT = {
  /** Первое нажатие короче этого и пауза короче этой — двойное нажатие, с. */
  TAP_S: 0.25,
  GAP_S: 0.3,

  /** Вилли: выше этой доли максималки мотору не хватает тяги поднять колесо. */
  WHEELIE_START_FRAC: 0.75,
  /** Какую часть тяги съедает скорость к максималке. */
  WHEELIE_SPEED_FADE: 0.75,
  WHEELIE_STEER_SENSITIVITY: 0.58,
  /** Противоположная педаль роняет колесо с таким ускорением, рад/с². */
  DROP: 6,
  /** Колесо упало быстрее этого, рад/с — удар: байк раскачивает, очков вдвое меньше. */
  SLAM: 1.2,

  /** Столько секунд после спасения байк ещё не успокоился: новый перебор — переворот. */
  SHAKEN_S: 15,

  STOPPIE_MIN_SPEED: 60,
  /** Медленнее этого инерции нет: заднее колесо опускается само. */
  STOPPIE_END_SPEED: 8,
  /** На переднем колесе тормозит слабее, чтобы было что держать. */
  STOPPIE_BRAKE_MULTIPLIER: 0.6,

  /** Каждую секунду трюка байк резче на эту долю, но не больше NERVE_MAX. */
  NERVE_PER_S: 0.18,
  NERVE_MAX: 2.4,
  /** И каждый метр дороже: за столько секунд цена удваивается, но не больше GREED_MAX раз. */
  GREED_S: 8,
  GREED_MAX: 3,

  DRIFT_START_SPEED: 90,
  DRIFT_END_SPEED: 130,
  DRIFT_MAX_SLIP: 0.55,
  DRIFT_STEER_SENSITIVITY: 0.72,
  DRIFT_RISE_TIME: 0.35,
  DRIFT_FALL_TIME: 0.4,
} as const;

/** Каким жестом просят трюк. С автогазом педаль газа свободна, поэтому жест проще, а вилли доступно на любой скорости. */
interface StuntGesture {
  /** Короткое нажатие и пауза после него, секунды. */
  tapS: number;
  gapS: number;
  /** Хватает одного нажатия газа, второго не ждём. */
  oneTap: boolean;
  canWheelie(speed: number, maxSpeed: number): boolean;
  driftBelow(maxSpeed: number): number;
  /** Больше этой доли максималки тяга на вилли уже не падает. */
  fadeCap: number;
}

const MANUAL: StuntGesture = {
  tapS: STUNT.TAP_S,
  gapS: STUNT.GAP_S,
  oneTap: false,
  canWheelie: (speed, maxSpeed) => speed < maxSpeed * STUNT.WHEELIE_START_FRAC,
  driftBelow: () => STUNT.DRIFT_START_SPEED,
  fadeCap: 1,
};

const AUTO_GAS: StuntGesture = {
  tapS: 0.38,
  gapS: 0.4,
  oneTap: true,
  canWheelie: (speed) => speed >= 8,
  driftBelow: (maxSpeed) => maxSpeed * 0.95,
  fadeCap: 0.5,
};

const gestureOf = ({ autoGas }: StuntInput): StuntGesture => (autoGas ? AUTO_GAS : MANUAL);

type StuntMode = 'none' | 'stoppie' | 'wheelie' | 'drift';

/** Педаль: сколько держат, сколько прошло с отпускания, было ли последнее нажатие коротким. */
interface PedalTap {
  down: boolean;
  heldS: number;
  sinceS: number;
  short: boolean;
}

/** Чем кончился трюк: чисто, с ударом колеса о дорогу, еле спасся или перевернулся. */
export interface StuntEnd {
  mode: 'wheelie' | 'stoppie';
  how: 'clean' | 'slam' | 'saved' | 'flip';
  meters: number;
  points: number;
}

export interface StuntState {
  mode: StuntMode;
  /** Наклон байка: >0 — переднее колесо вверх, <0 — заднее. */
  pitch: number;
  /** Скорость подъёма колеса, рад/с: >0 — вверх в обоих трюках. */
  rise: number;
  /** Сколько длится трюк, с. */
  timeS: number;
  meters: number;
  points: number;
  /** Сколько секунд ещё помнится прошлый перебор. */
  shakenS: number;
  /** Занос дрифта и его дым, 0…1. */
  slip: number;
  smoke: number;
  driftEnding: boolean;
  gasTap: PedalTap;
  brakeTap: PedalTap;
  /** Только в шаге, где игрок попросил сальто: 1 — назад, −1 — вперёд. */
  flip: -1 | 0 | 1;
  /** Только в шаге, на котором трюк закончился. */
  end: StuntEnd | null;
}

const restingPedal = (): PedalTap => ({ down: false, heldS: 0, sinceS: 99, short: false });

export function blankStuntState(): StuntState {
  return {
    mode: 'none',
    pitch: 0,
    rise: 0,
    timeS: 0,
    meters: 0,
    points: 0,
    shakenS: 0,
    slip: 0,
    smoke: 0,
    driftEnding: false,
    gasTap: restingPedal(),
    brakeTap: restingPedal(),
    flip: 0,
    end: null,
  };
}

export interface StuntInput {
  dt: number;
  speed: number;
  gas: boolean;
  brake: boolean;
  airborne: boolean;
  /** Максималка с тюнингом: от неё зависит, на какой скорости хватает тяги на вилли. */
  maxSpeed: number;
  profile: Readonly<VehicleHandlingProfile>;
  /** Едет автогаз: жесты трюков берутся из AUTO_GAS. */
  autoGas?: boolean;
}

function approach(cur: number, target: number, rate: number): number {
  return cur < target ? Math.min(target, cur + rate) : Math.max(target, cur - rate);
}

/** Шаг педали. `double` — это второе нажатие двойного. */
function stepPedal(
  prev: PedalTap,
  down: boolean,
  dt: number,
  { tapS, gapS }: StuntGesture
): { tap: PedalTap; double: boolean } {
  if (down && !prev.down) {
    return { tap: { down, heldS: 0, sinceS: 0, short: false }, double: prev.short && prev.sinceS <= gapS };
  }
  if (down) return { tap: { ...prev, heldS: prev.heldS + dt }, double: false };
  if (prev.down) return { tap: { down, heldS: 0, sinceS: 0, short: prev.heldS <= tapS }, double: false };
  return { tap: { ...prev, sinceS: prev.sinceS + dt }, double: false };
}

/**
 * Сальто просят тем же жестом, но первое нажатие может быть долгим: на трамплин
 * въезжают с зажатым газом. Просто зажатая или впервые нажатая педаль не крутит.
 */
function flipAsked(prev: StuntState, input: StuntInput): -1 | 0 | 1 {
  const { gas, brake, airborne, profile } = input;
  const { oneTap } = gestureOf(input);
  if (!airborne || !profile.canWheelie) return 0;
  const again = (tap: PedalTap, down: boolean) => down && !tap.down && (oneTap || tap.sinceS <= STUNT.GAP_S);
  if (again(prev.gasTap, gas)) return 1;
  return again(prev.brakeTap, brake) ? -1 : 0;
}

/** Какой трюк начинает жест игрока. */
function stuntToStart(gasTrigger: boolean, brakeTwice: boolean, input: StuntInput): StuntMode {
  const { speed, maxSpeed, airborne, profile } = input;
  const gesture = gestureOf(input);
  if (airborne) return 'none';
  if (gasTrigger && profile.canDriftLaunch && speed < gesture.driftBelow(maxSpeed)) {
    return 'drift';
  }
  if (gasTrigger && profile.canWheelie && gesture.canWheelie(speed, maxSpeed)) {
    return 'wheelie';
  }
  if (brakeTwice && profile.canStoppie && speed >= STUNT.STOPPIE_MIN_SPEED) return 'stoppie';
  return 'none';
}

/** Чем кончается шаг маятника: null — трюк продолжается. */
function stepBalance(s: StuntState, input: StuntInput, tune: Readonly<BalanceTuning>): StuntEnd['how'] | null {
  const { dt, speed, gas, brake, maxSpeed } = input;
  const wheelie = s.mode === 'wheelie';
  const pedal = wheelie ? gas && !brake : brake && speed > STUNT.STOPPIE_END_SPEED;
  const drop = wheelie ? brake : gas && !brake;
  const speedFrac = clamp(speed / Math.max(1, maxSpeed), 0, gestureOf(input).fadeCap);
  const lift = wheelie ? tune.lift * (1 - STUNT.WHEELIE_SPEED_FADE * speedFrac * speedFrac) : tune.lift;

  const up = Math.abs(s.pitch);
  const weight = tune.weight * Math.max(0, 1 - up / tune.balance);
  const push = drop ? -STUNT.DROP : pedal ? lift : -tune.settle;
  s.timeS += dt;
  // Долгий трюк — нервный: те же силы, но резче.
  const nerve = Math.min(STUNT.NERVE_MAX, 1 + s.timeS * STUNT.NERVE_PER_S);
  s.rise += ((push - weight) * nerve - tune.damping * s.rise) * dt;
  const next = up + s.rise * dt;
  s.pitch = (wheelie ? 1 : -1) * Math.max(0, next);

  const greed = Math.min(STUNT.GREED_MAX, 1 + s.timeS / STUNT.GREED_S);
  const moved = worldMeters(speed, dt);
  s.meters += moved;
  s.points += moved * tune.pointsPerM * greed * clamp(up / tune.balance, 0, 1);

  if (next >= tune.limit) return s.shakenS > 0 ? 'flip' : 'saved';
  if (next > 0) return null;
  return s.rise < -STUNT.SLAM ? 'slam' : 'clean';
}

function finish(s: StuntState, how: StuntEnd['how']): void {
  if (s.mode !== 'wheelie' && s.mode !== 'stoppie') return;
  const share = how === 'clean' ? 1 : how === 'slam' ? 0.5 : 0;
  s.end = { mode: s.mode, how, meters: s.meters, points: Math.round(s.points * share) };
  if (how === 'saved') s.shakenS = STUNT.SHAKEN_S;
  s.mode = 'none';
  s.rise = 0;
}

function stepDrift(s: StuntState, { dt, speed, gas, brake, airborne }: StuntInput): void {
  if (speed >= STUNT.DRIFT_END_SPEED || !gas || brake || airborne) s.driftEnding = true;
  if (!s.driftEnding) {
    s.slip = approach(s.slip, STUNT.DRIFT_MAX_SLIP, (STUNT.DRIFT_MAX_SLIP / STUNT.DRIFT_RISE_TIME) * dt);
    s.smoke = approach(s.smoke, 1, dt * 2.5);
    return;
  }
  s.slip = approach(s.slip, 0, (STUNT.DRIFT_MAX_SLIP / STUNT.DRIFT_FALL_TIME) * dt);
  s.smoke = approach(s.smoke, 0, dt * 2.5);
  if (s.slip > 0.001) return;
  s.slip = 0;
  s.smoke = 0;
  s.mode = 'none';
}

export function stepStunt(state: StuntState, input: StuntInput): StuntState {
  const { dt, gas, brake, airborne } = input;
  const gesture = gestureOf(input);
  const gasStep = stepPedal(state.gasTap, gas, dt, gesture);
  const brakeStep = stepPedal(state.brakeTap, brake, dt, gesture);
  const s: StuntState = { ...state, gasTap: gasStep.tap, brakeTap: brakeStep.tap, end: null };
  s.flip = flipAsked(state, input);
  s.shakenS = Math.max(0, s.shakenS - dt);

  if (s.mode === 'none') {
    // После прыжка или переворота наклон возвращается плавно.
    s.pitch = approach(s.pitch, 0, dt * 3.5);
    const gasTrigger = gesture.oneTap ? gas && !state.gasTap.down : gasStep.double;
    s.mode = stuntToStart(gasTrigger, brakeStep.double, input);
    if (s.mode === 'none') return s;
    s.timeS = 0;
    s.meters = 0;
    s.points = 0;
    s.driftEnding = false;
    s.rise = s.mode === 'wheelie' ? WHEELIE.kick : s.mode === 'stoppie' ? STOPPIE.kick : 0;
    return s;
  }
  if (s.mode === 'drift') {
    stepDrift(s, input);
    return s;
  }
  if (airborne) {
    finish(s, 'clean');
    return s;
  }
  const how = stepBalance(s, input, s.mode === 'wheelie' ? WHEELIE : STOPPIE);
  if (how) finish(s, how);
  return s;
}

/** Где байк на шкале баланса: 0 — колесо на дороге, 1 — переворот. Null — трюка нет. */
export function balanceGauge(s: StuntState): { at: number; sweet: number; danger: number } | null {
  if (s.mode !== 'wheelie' && s.mode !== 'stoppie') return null;
  const tune = s.mode === 'wheelie' ? WHEELIE : STOPPIE;
  return {
    at: clamp(Math.abs(s.pitch) / tune.limit, 0, 1),
    sweet: tune.balance / tune.limit,
    danger: tune.danger / tune.limit,
  };
}

/** На сколько поднять байк, чтобы при наклоне опорное колесо осталось на дороге, м. */
export function stuntLift(pitch: number, wheelbaseM: number, axleY: number): number {
  const tilt = Math.abs(pitch);
  return Math.sin(tilt) * wheelbaseM * 0.5 + axleY * (1 - Math.cos(tilt));
}

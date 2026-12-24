/**
 * Вилли, стоппи и дрифт. Без DOM и Three.js.
 *
 * Трюк начинает сам игрок: короткое нажатие и сразу второе с удержанием. Газ — вилли
 * (у Qute Юры — дрифт), тормоз — стоппи. Дальше байк — перевёрнутый маятник: педаль
 * поднимает колесо, без неё оно опускается. Пока байк в зоне баланса, растёт множитель
 * очков, а мягко опущенное колесо даёт прибавку. Первый перебор байк вытягивает сам,
 * второй вскоре после него — переворот.
 */

import { clamp } from '../math.ts';
import { worldMeters } from './bike.ts';
import type { VehicleHandlingProfile } from './chassis.ts';

/** Маятник одного трюка. Углы в радианах, ускорения в рад/с². */
export interface BalanceTuning {
  /** Угол, на котором колесо висит само. */
  balance: number;
  /** Полуширина зоны вокруг баланса, где растёт множитель. */
  zone: number;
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
  zone: 0.14,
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
  zone: 0.12,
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
  /** Множитель очков: столько прибавляет секунда в зоне баланса и снимает секунда вне её. */
  FLOW_GAIN: 0.4,
  FLOW_LOSS: 1,
  FLOW_MAX: 4,
  /** Колесо коснулось дороги медленнее этого, рад/с: очков больше в SOFT_BONUS раз. */
  SOFT: 0.4,
  SOFT_BONUS: 1.25,

  /** Подъём и порыв ветра поднимают колесо, спуск опускает: рад/с² на единицу уклона и на м/с ветра. */
  ROAD_GRADE: 3,
  ROAD_WIND: 0.05,
  /** Сильнее дорога не толкает: педалью байк всегда можно поймать. */
  ROAD_MAX: 0.6,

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
  /** Хватает одного нажатия газа, второго не ждём. Вилли и дрифт со стика это не касается. */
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

/** Чем кончился трюк: мягко, чисто, с ударом колеса о дорогу, еле спасся или перевернулся. */
export interface StuntEnd {
  mode: 'wheelie' | 'stoppie';
  how: 'soft' | 'clean' | 'slam' | 'saved' | 'flip';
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
  /** Множитель очков, 1…FLOW_MAX. */
  flow: number;
  /** Сколько секунд ещё помнится прошлый перебор. */
  shakenS: number;
  /** Занос дрифта и его дым, 0…1. */
  slip: number;
  smoke: number;
  driftEnding: boolean;
  /** Жесты «вверх» и «вниз»: газ и тормоз, а на стике — рывки до упора. */
  upTap: PedalTap;
  downTap: PedalTap;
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
    flow: 1,
    shakenS: 0,
    slip: 0,
    smoke: 0,
    driftEnding: false,
    upTap: restingPedal(),
    downTap: restingPedal(),
    flip: 0,
    end: null,
  };
}

/** Жест трюка в этом шаге. */
export interface StuntAsk {
  up: boolean;
  down: boolean;
  /** Просят стиком: одного рывка для вилли мало даже с автогазом. */
  fromStick: boolean;
  /** Палец ушёл в руль: прошлые нажатия в двойное не складываются. */
  cancel: boolean;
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
  /** Жест трюка. Не задан — жест это сами педали. Со стика вилли всегда просят дважды. */
  trick?: StuntAsk;
  /** Уклон дороги и встречный ветер, м/с: сбивают баланс вилли. */
  grade?: number;
  wind?: number;
}

/** Чего просит игрок в этом шаге. */
function askOf({ gas, brake, trick }: StuntInput): StuntAsk {
  return trick ?? { up: gas, down: brake, fromStick: false, cancel: false };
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
  const { airborne, profile } = input;
  const { up, down: dive } = askOf(input);
  const { oneTap } = gestureOf(input);
  if (!airborne || !profile.canWheelie) return 0;
  const again = (tap: PedalTap, down: boolean) => down && !tap.down && (oneTap || tap.sinceS <= STUNT.GAP_S);
  if (again(prev.upTap, up)) return 1;
  return again(prev.downTap, dive) ? -1 : 0;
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

/** Как дорога толкает поднятое колесо, рад/с². */
function roadPush({ grade = 0, wind = 0 }: StuntInput): number {
  return clamp(grade * STUNT.ROAD_GRADE + wind * STUNT.ROAD_WIND, -STUNT.ROAD_MAX, STUNT.ROAD_MAX);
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
  const push = (drop ? -STUNT.DROP : pedal ? lift : -tune.settle) + (wheelie ? roadPush(input) : 0);
  s.timeS += dt;
  // Долгий трюк — нервный: те же силы, но резче.
  const nerve = Math.min(STUNT.NERVE_MAX, 1 + s.timeS * STUNT.NERVE_PER_S);
  s.rise += ((push - weight) * nerve - tune.damping * s.rise) * dt;
  const next = up + s.rise * dt;
  s.pitch = (wheelie ? 1 : -1) * Math.max(0, next);

  const inZone = Math.abs(up - tune.balance) <= tune.zone;
  s.flow = clamp(s.flow + (inZone ? STUNT.FLOW_GAIN : -STUNT.FLOW_LOSS) * dt, 1, STUNT.FLOW_MAX);
  const moved = worldMeters(speed, dt);
  s.meters += moved;
  s.points += moved * tune.pointsPerM * s.flow * clamp(up / tune.balance, 0, 1);

  if (next >= tune.limit) return s.shakenS > 0 ? 'flip' : 'saved';
  if (next > 0) return null;
  if (s.rise < -STUNT.SLAM) return 'slam';
  return s.rise > -STUNT.SOFT ? 'soft' : 'clean';
}

/** Какая часть очков достаётся игроку. */
const SHARE: Record<StuntEnd['how'], number> = { soft: STUNT.SOFT_BONUS, clean: 1, slam: 0.5, saved: 0, flip: 0 };

function finish(s: StuntState, how: StuntEnd['how']): void {
  if (s.mode !== 'wheelie' && s.mode !== 'stoppie') return;
  const share = SHARE[how];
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
  const { dt, airborne } = input;
  const gesture = gestureOf(input);
  const ask = askOf(input);
  const upStep = stepPedal(state.upTap, ask.up, dt, gesture);
  const downStep = stepPedal(state.downTap, ask.down, dt, gesture);
  const s: StuntState = { ...state, upTap: upStep.tap, downTap: downStep.tap, end: null };
  if (ask.cancel) {
    s.upTap = { ...s.upTap, short: false };
    s.downTap = { ...s.downTap, short: false };
  }
  s.flip = flipAsked(state, input);
  s.shakenS = Math.max(0, s.shakenS - dt);

  if (s.mode === 'none') {
    // После прыжка или переворота наклон возвращается плавно.
    s.pitch = approach(s.pitch, 0, dt * 3.5);
    const gasTrigger = gesture.oneTap && !ask.fromStick ? ask.up && !state.upTap.down : upStep.double;
    s.mode = stuntToStart(gasTrigger, downStep.double, input);
    if (s.mode === 'none') return s;
    s.timeS = 0;
    s.meters = 0;
    s.points = 0;
    s.flow = 1;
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
export function balanceGauge(s: StuntState): { at: number; zoneFrom: number; zoneTo: number; danger: number } | null {
  if (s.mode !== 'wheelie' && s.mode !== 'stoppie') return null;
  const tune = s.mode === 'wheelie' ? WHEELIE : STOPPIE;
  return {
    at: clamp(Math.abs(s.pitch) / tune.limit, 0, 1),
    zoneFrom: (tune.balance - tune.zone) / tune.limit,
    zoneTo: (tune.balance + tune.zone) / tune.limit,
    danger: tune.danger / tune.limit,
  };
}

/** На сколько поднять байк, чтобы при наклоне опорное колесо осталось на дороге, м. */
export function stuntLift(pitch: number, wheelbaseM: number, axleY: number): number {
  const tilt = Math.abs(pitch);
  return Math.sin(tilt) * wheelbaseM * 0.5 + axleY * (1 - Math.cos(tilt));
}

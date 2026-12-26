/** Руль байка: отклик, круг сцепления, срыв и занос, снос, крен. Без Three.js и DOM. */

import { clamp, lerp } from '../math.ts';
import type { VehicleHandlingProfile } from './chassis.ts';

export interface SteerBody {
  laneOffset: number;
  lateralVelocity: number;
  steerVisual: number;
  slipDriftVel: number;
  wobbleTimer: number;
  /** Физический угол заклада мотоцикла в поворот (рад, >0 — наклон вправо). */
  leanAngle: number;
  /** Угол срыва заднего колеса (рад, >0 — хвост ушёл вправо, байк контррулит). */
  rearSlipAngle: number;
  /** Таймер активного проскальзывания (с): затухает при стабилизации. */
  slideTimer: number;
  /** Энергия маятниковой раскачки 4-колёсного кузова (0…1.5) для заноса перекладкой. */
  swayEnergy: number;
}

export interface SteerSpec {
  /** −1…1: клавиши, стик или наклон. */
  steer: number;
  brake: boolean;
  speed: number;
  airborne: boolean;
  curvature: number;
  /** Профиль шасси (2 колеса / 4 колеса / пеший). */
  profile: Readonly<VehicleHandlingProfile>;
  wideTires: boolean;
  upgradedBrakes: boolean;
  /** Множитель сцепления шин (кастомизация): 1 — сток, >1 — лучше держит. */
  tireGrip: number;
  /** Мокрый асфальт, 0…1: снижает боковое сцепление, усиливает занос. */
  wet: number;
  /** Продольное ускорение (км/ч в секунду): круг сцепления (торможение/разгон в дуге ест запас держака). */
  longAccel: number;
  /** Боковой ветер из WorldContact, м/с (>0 дует вправо). */
  crosswindMs: number;
  roadEdgeMin: number;
  roadEdgeMax: number;
}

export interface SteerStep extends SteerBody {
  scraped: boolean;
  /** Боковое ускорение (центробежное + перестроение), м/с². */
  latAccel: number;
  /** Доля срыва шин за предел сцепления, 0…1. */
  tireSlip: number;
  /** Загрузка круга сцепления (demand / mu): >1 — шины сорвало. */
  tractionRatio: number;
  /** True, если байк сейчас реально скользит за пределом сцепления. */
  sliding: boolean;
  /** Руль повёрнут в сторону заноса: игрок его ловит. */
  counterSteer: boolean;
}

export interface SteerTuning {
  /** Скорость нарастания наклона/руля на малой скорости (40 км/ч). */
  respSlow: number;
  /** Скорость нарастания наклона/руля на трассе (180 км/ч). */
  respFast: number;
  /** Максимальная боковая скорость перестроения на малой скорости, м/с. */
  latSpeedSlow: number;
  /** Максимальная боковая скорость перестроения на трассе, м/с. */
  latSpeedFast: number;
  /** Плавность (инерция) набора боковой скорости на малой скорости. */
  latInertiaSlow: number;
  /** Плавность (инерция) набора боковой скорости на трассе. */
  latInertiaFast: number;
  /** Нелинейность руля (>1 — мягкие микроправки в начале, уверенный заклад на удержании). */
  nonlinearExp: number;
  /** Глобальный множитель сцепления шин (для отладки в стенде). */
  gripScale: number;
  /** Порог загрузки круга сцепления, после которого начинается срыв заднего колеса. */
  slideThreshold: number;
}

/**
 * Аркадная помощь: байк сам подруливает по дуге, и руль лишь доворачивает.
 * Одна на любой дороге, на колёсах и в полёте. Это доля центробежного сноса, которую снимает игра.
 */
const ROAD_ASSIST = 0.5;
/** Какую долю поворота несут шины: остальное тоже снимает помощь. */
const CURVE_TIRE_LOAD = 0.25;

const AIR = {
  /** Без шин ветер сносит сильнее. */
  WIND: 1.6,
  /** Вывешенный байк кладётся набок рулём. */
  WHIP_RAD: 0.3,
} as const;

/** Боковой ветер: чем быстрее едешь, тем сильнее сносит. */
const WIND = {
  /** Снос на 120 км/ч, м/с на каждый м/с ветра. */
  PUSH: 0.055,
  /** Байк ложится на ветер, рад на м/с. */
  LEAN: 0.012,
} as const;

/** Диапазон и значение по умолчанию для коэффициента нелинейности руля (1.0 — линейный). */
export const STEER_NONLINEAR_MIN = 1.0;
export const STEER_NONLINEAR_MAX = 2.2;
export const STEER_NONLINEAR_DEFAULT = 1.0;

export const DEFAULT_STEER_TUNING: Readonly<SteerTuning> = Object.freeze({
  respSlow: 4.0,
  respFast: 4.2,
  latSpeedSlow: 5.0,
  latSpeedFast: 12.2,
  latInertiaSlow: 4.8,
  latInertiaFast: 5.4,
  nonlinearExp: STEER_NONLINEAR_DEFAULT,
  gripScale: 1.0,
  slideThreshold: 0.95,
});

/** Живые параметры управления и сцепления: читаются stepSteer() и крутятся в отладочном стенде. */
export const STEER_TUNING: SteerTuning = { ...DEFAULT_STEER_TUNING };

/** Диапазон руления: на малой скорости и на трассе. */
type Handling = Omit<SteerTuning, 'gripScale' | 'slideThreshold'>;

/** Мотоцикл берёт живые параметры (включая настройку нелинейности), 4-колёсные и пеший — профиль шасси. */
function handlingOf(profile: Readonly<VehicleHandlingProfile>): Readonly<Handling> {
  if (profile.kind === 'two_wheel') return STEER_TUNING;
  return {
    respSlow: profile.steerRespSlow,
    respFast: profile.steerRespFast,
    latSpeedSlow: profile.latSpeedSlow,
    latSpeedFast: profile.latSpeedFast,
    latInertiaSlow: profile.latInertiaSlow,
    latInertiaFast: profile.latInertiaFast,
    nonlinearExp: profile.nonlinearExp,
  };
}

/** Общее для всех частей шага руля. */
interface SteerFrame {
  body: Readonly<SteerBody>;
  spec: Readonly<SteerSpec>;
  dt: number;
  isTwoWheel: boolean;
  isFourWheel: boolean;
  /** Руль игрока, −1…1. */
  dir: number;
  /** Доля «трассы» в управлении: 0 на 40 км/ч, 1 на 180, и обратная к ней. */
  fast: number;
  slow: number;
}

interface TireGrip {
  tireGrip: number;
  /** Предел сцепления: больше этого шины не держат. */
  muEff: number;
  /** Во сколько раз байк сносит сильнее обычного. */
  drift: number;
}

function tireGripOf({ spec, isFourWheel }: SteerFrame): TireGrip {
  const tireGrip = clamp(spec.tireGrip * spec.profile.baseGrip * STEER_TUNING.gripScale, 0.4, 2.4);
  const wet = clamp(spec.wet, 0, 1);
  const wetSlip = 1 + wet * (isFourWheel ? 0.36 : 0.45);
  // Эффективный коэффициент сцепления шин (у 4-колёсных выше за счёт 4 пятен контакта).
  const muEff = clamp(tireGrip * (spec.wideTires ? 1.12 : 1.0) * (1 - (isFourWheel ? 0.28 : 0.34) * wet), 0.38, 2.1);
  // Круг сцепления (Kamm circle): торможение/разгон в дуге забирает часть бокового держака.
  const maxLong = spec.upgradedBrakes ? 115 : 85;
  const longLoad = clamp(Math.abs(spec.longAccel) / maxLong, 0, 0.9);
  const kammScale = Math.sqrt(Math.max(0.28, 1 - longLoad * longLoad * (isFourWheel ? 0.52 : 0.62)));
  return { tireGrip, muEff, drift: ((spec.wideTires ? 0.82 : 1) * wetSlip) / (tireGrip * kammScale) };
}

/**
 * Маятниковая раскачка (Scandinavian flick) для 4-колёсных автомобилей:
 * быстрая перекладка руля против текущего крена/боковой скорости перебрасывает вес,
 * разгружает заднюю ось и срывает даже обычный Qute в управляемый занос (без дрифт-старта с места).
 */
function stepSway({ body, spec, dt, dir, isFourWheel }: SteerFrame): number {
  if (!isFourWheel || spec.airborne) return 0;
  const swayEnergy = body.swayEnergy * Math.exp(-dt * (dir === 0 ? 2.4 : 1.25));
  if (!(spec.speed > 45) || dir === 0) return swayEnergy;
  const speedFactor = clamp((spec.speed - 45) / 65, 0, 1.3);
  const reversingSteer = body.steerVisual * dir < -0.08 ? Math.abs(body.steerVisual) * Math.abs(dir) : 0;
  const reversingLat =
    body.lateralVelocity * dir < -0.9 ? clamp(Math.abs(body.lateralVelocity) / 5.5, 0, 1.2) * Math.abs(dir) : 0;
  const flickInput = Math.max(reversingSteer, reversingLat * 0.85);
  return flickInput > 0 ? Math.min(1.5, swayEnergy + flickInput * dt * 8.2 * speedFactor) : swayEnergy;
}

/** Поперечные ускорения, м/с². */
interface LateralAccel {
  /** Центростремительное: дуга дороги. */
  curve: number;
  /** От перестроения. */
  steer: number;
}

/**
 * Загрузка круга сцепления.
 * У мотоцикла заклад на скорости ест почти весь держак, а торможение по прямой укладывается
 * в предел: срывает их сумма, дождь или поворот не по скорости.
 */
function tractionOf(frame: SteerFrame, steerVisual: number, accel: LateralAccel, muEff: number): number {
  const { spec, isTwoWheel, fast } = frame;
  if (spec.airborne || spec.speed < 35) return 0;
  const steerG = isTwoWheel ? steerVisual * (0.25 + 0.4 * fast) * 9.81 : steerVisual * (spec.speed > 50 ? 1.6 : 0.5);
  const latG = Math.abs(accel.curve * CURVE_TIRE_LOAD + accel.steer * 0.1 + steerG) / 9.81;
  const longG = isTwoWheel
    ? (Math.abs(spec.longAccel) / 3.6 / 9.81) * 0.27
    : (Math.abs(spec.longAccel) / 3.6 / 9.81) * 0.38 + (spec.brake && spec.speed > 40 ? 0.24 : 0);
  return Math.hypot(latG, longG) / muEff;
}

/** Куда скользит: по знаку ускорения, а без него — руля или прежнего заноса. */
function slipDirection({ body, isTwoWheel }: SteerFrame, steerVisual: number, accel: LateralAccel): number {
  // Уже сорвавшийся мотоцикл скользит в ту же сторону, куда бы ни повернули руль: иначе его не поймать.
  if (isTwoWheel && body.slideTimer > 0 && Math.abs(body.rearSlipAngle) > 0.04) return -Math.sign(body.rearSlipAngle);
  const total = accel.curve + accel.steer;
  if (Math.abs(total) > 0.4) return Math.sign(total);
  return Math.sign(Math.abs(steerVisual) > 0.05 ? steerVisual : body.rearSlipAngle);
}

/** Срыв шин: насколько превышен предел, куда несёт и ловит ли игрок занос. */
interface Slide {
  slideTimer: number;
  wobbleTimer: number;
  rearSlipAngle: number;
  slipDir: number;
  sliding: boolean;
  counterSteer: boolean;
}

/** Насколько превышен предел: одними шинами и вместе с раскачкой. */
interface Overload {
  tires: number;
  sway: number;
  worst: number;
}

/** Срыв сцепления: у 2-колёсных — срыв заднего колеса; у 4-колёсных — управляемый занос (от oversteer или раскачки). */
function stepSlide(frame: SteerFrame, slipDir: number, over: Overload, wobble: number): Slide {
  const { body, spec, dt, dir, isTwoWheel, isFourWheel } = frame;
  let slideTimer = Math.max(0, body.slideTimer - dt);
  let wobbleTimer = wobble;
  const oversteer = spec.profile.oversteerBias + over.sway * 0.44;
  const slideTrigger = isFourWheel ? 0.14 - oversteer * 0.2 : 0.16;
  const minSlideSpeed = over.sway > 0.12 ? 45 : 55;
  if (over.worst > Math.max(0.05, slideTrigger) && !spec.airborne && spec.speed > minSlideSpeed) {
    slideTimer = Math.min(isTwoWheel ? 1.1 : 1.4, slideTimer + dt * (1.2 + over.worst * 2.5));
    if (isTwoWheel && over.tires > 0.25) wobbleTimer = Math.max(wobbleTimer, 0.22);
  }
  const counterSteer = slipDir !== 0 && dir * slipDir < -0.15;
  if (isTwoWheel && counterSteer && !spec.brake) slideTimer = Math.max(0, slideTimer - dt * 2);
  const sliding = slideTimer > 0.08 && !spec.airborne && spec.speed > 35;

  // Контрруление (руль против заноса) и отпускание тормоза ускоряют выход из срыва.
  const recoverRate = (counterSteer ? 7.5 : 4.2) * (spec.brake ? 0.55 : 1.0);
  let target = 0;
  if (!spec.airborne && (over.worst > 0 || sliding)) {
    if (isTwoWheel) {
      target = clamp(-slipDir * (over.tires * 0.52 + (sliding ? 0.18 : 0)), -0.48, 0.48);
    } else if (isFourWheel && oversteer > 0) {
      // 4-колёсный занос: плавнее и контролируемее мотоциклетного (у обычного Qute — через раскачку).
      const driftScale = 0.25 + oversteer * 1.1;
      target = clamp(-slipDir * (over.worst * 0.42 + (sliding ? 0.15 : 0)) * driftScale, -0.36, 0.36);
    }
  }
  const rearSlipAngle =
    body.rearSlipAngle + (target - body.rearSlipAngle) * Math.min(1, dt * (over.worst > 0 ? 6.5 : recoverRate));
  return { slideTimer, wobbleTimer, rearSlipAngle, slipDir, sliding, counterSteer };
}

/** Боковой снос, м/с: центробежная сила в повороте, порыв ветра и скольжение. */
function outwardDrift(frame: SteerFrame, steerVisual: number, drift: number, slide: Slide, over: Overload): number {
  const { spec, dir, isFourWheel } = frame;
  const { profile } = spec;
  const speedCurve = spec.speed * (spec.speed * 0.5 + 45);
  const intoCurve = Math.sign(spec.curvature) * dir > 0 ? Math.min(1, Math.abs(dir) * 1.65) : 0;
  const centrifugal =
    -spec.curvature * speedCurve * profile.centrifugalCoeff * drift * (1 - 0.66 * intoCurve) * (1 - ROAD_ASSIST);
  const slip =
    spec.speed > 140 && Math.abs(dir - steerVisual) > 0.32
      ? dir * (spec.speed - 140) * (isFourWheel ? 0.015 + profile.oversteerBias * 0.03 : 0.018) * drift
      : 0;
  const windPush = spec.crosswindMs * WIND.PUSH * profile.windSensitivity * clamp(spec.speed / 120, 0.15, 2);
  if (spec.airborne) return centrifugal + windPush * AIR.WIND;
  const slideWash = slide.sliding
    ? -slide.slipDir *
      (isFourWheel ? 1.5 + over.tires * 4.2 : 2 + Math.min(1, over.tires) * 2.6) *
      (slide.counterSteer ? 0.45 : 1)
    : 0;
  return centrifugal + slip + windPush + slideWash;
}

/**
 * Крен шасси:
 *   - two_wheel ('inward'): заклад ВНУТРЬ поворота (>0 вправо) с гироскопической инерцией;
 *   - four_wheel ('outward'): автомобильный крен кузова НАРУЖУ поворота (<0 при повороте вправо) на пружинах;
 *   - walker ('none'): 0.
 */
function targetLean(frame: SteerFrame, progSteer: number, accel: LateralAccel, slide: Slide, sway: number): number {
  const { spec, fast } = frame;
  const { rollModel, maxRollRad } = spec.profile;
  if (rollModel === 'inward') {
    if (spec.airborne) return progSteer * AIR.WHIP_RAD + Math.atan2(accel.curve * 0.4, 9.81);
    const extraSlideLean = slide.sliding ? slide.slipDir * 0.14 : 0;
    const intoWind = spec.crosswindMs * WIND.LEAN * clamp(spec.speed / 120, 0, 1.5);
    const lean = Math.atan2(accel.curve * 0.85 + accel.steer * 0.14 + progSteer * (1.35 + fast * 2.1), 9.81) - intoWind;
    return clamp(lean + extraSlideLean, -maxRollRad, maxRollRad);
  }
  if (rollModel !== 'outward' || spec.airborne) return 0;
  const swayRollMul = 1 + sway * 0.25;
  const rollCap = maxRollRad * swayRollMul;
  const roll = -Math.atan2(accel.curve * 0.75 + accel.steer * 0.25 + progSteer * (0.9 + fast * 1.1), 9.81);
  return clamp(roll * 0.34 * swayRollMul, -rollCap, rollCap);
}

/** Байк упёрся в кромку: отскакивает внутрь, занос и раскачка гаснут. */
function bounceOffEdge(step: SteerStep, edge: number, side: 1 | -1): SteerStep {
  return {
    ...step,
    laneOffset: edge,
    lateralVelocity: -side * 4.5,
    slipDriftVel: 0,
    leanAngle: step.leanAngle * 0.5,
    tireSlip: 0,
    rearSlipAngle: 0,
    slideTimer: 0,
    swayEnergy: 0,
    sliding: false,
    counterSteer: false,
    scraped: true,
  };
}

/** Шаг руля: отклик → сцепление → срыв → снос → крен → кромка дороги. */
export function stepSteer(body: SteerBody, dt: number, now: number, spec: SteerSpec): SteerStep {
  const { profile } = spec;
  const fast = clamp((spec.speed - 40) / 140, 0, 1);
  const frame: SteerFrame = {
    body,
    spec,
    dt,
    isTwoWheel: profile.kind === 'two_wheel',
    isFourWheel: profile.kind === 'four_wheel',
    dir: clamp(spec.steer, -1, 1),
    fast,
    slow: 1 - fast,
  };
  const { isFourWheel, dir, slow } = frame;
  const wobbling = body.wobbleTimer > 0;
  const wobblePush = wobbling ? Math.sin(now * 0.045) * (isFourWheel ? 1.4 : 2.4) : 0;

  // Отклик: руль доворачивается за игроком, боковая скорость — за рулём.
  const handling = handlingOf(profile);
  const { tireGrip, muEff, drift } = tireGripOf(frame);
  const steerResp = (handling.respSlow * slow + handling.respFast * fast) * clamp(tireGrip, 0.75, 1.35);
  const steerVisual = body.steerVisual + (dir - body.steerVisual) * Math.min(1, dt * steerResp);
  const progSteer = Math.sign(steerVisual) * Math.abs(steerVisual) ** handling.nonlinearExp;
  const wantLat = progSteer * (handling.latSpeedSlow * slow + (handling.latSpeedFast + spec.speed * 0.022) * fast);
  const latBlend = Math.min(1, dt * (handling.latInertiaSlow * slow + handling.latInertiaFast * fast));
  const vMs = spec.speed / 3.6;
  let lateralVelocity = body.lateralVelocity + (wantLat - body.lateralVelocity) * latBlend;

  const accel: LateralAccel = {
    curve: vMs * vMs * spec.curvature,
    steer: dt > 1e-4 ? clamp((lateralVelocity - body.lateralVelocity) / dt, -14, 14) : 0,
  };

  // Сцепление: сколько держака занято и сколько не хватает.
  const swayEnergy = stepSway(frame);
  const tractionRatio = tractionOf(frame, steerVisual, accel, muEff);
  const tires = Math.max(0, tractionRatio - STEER_TUNING.slideThreshold);
  const sway = isFourWheel ? clamp((swayEnergy - 0.32) * 1.0, 0, 1.1) : 0;
  const over: Overload = { tires, sway, worst: Math.max(tires, sway) };

  // 4-колёсная особенность: недостаточная поворачиваемость (understeer) на пределе сцепления
  // мягко приглушает боковую тягу передней оси — машина распрямляет траекторию наружу.
  // При маятниковой раскачке вес срывает заднюю ось, поэтому understeer временно ослабевает.
  if (isFourWheel && tires > 0 && profile.understeerFactor > 0) {
    const activeUndersteer = profile.understeerFactor * Math.max(0.25, 1 - sway * 0.8);
    const understeerMul = 1 / (1 + tires * activeUndersteer * 2.2);
    lateralVelocity = body.lateralVelocity + (wantLat * understeerMul - body.lateralVelocity) * latBlend;
  }

  const slipDir = slipDirection(frame, steerVisual, accel);
  const slide = stepSlide(frame, slipDir, over, wobbling ? body.wobbleTimer - dt : body.wobbleTimer);
  const outward = outwardDrift(frame, steerVisual, drift, slide, over);
  const slipDriftVel = lerp(body.slipDriftVel, outward, dt * 4.5);
  const laneOffset = body.laneOffset + (lateralVelocity + slipDriftVel + wobblePush) * dt;

  const rollRate = profile.rollRateSlow * slow + profile.rollRateFast * fast;
  const lean = targetLean(frame, progSteer, accel, slide, sway);
  const slipShare = Math.max(
    (Math.abs(slipDriftVel) - 1.6) / 4.2,
    over.worst * 1.4,
    Math.abs(slide.rearSlipAngle) * 2.4
  );

  const step: SteerStep = {
    laneOffset,
    lateralVelocity,
    steerVisual,
    slipDriftVel,
    wobbleTimer: slide.wobbleTimer,
    leanAngle: body.leanAngle + (lean - body.leanAngle) * Math.min(1, dt * rollRate),
    latAccel: accel.curve + accel.steer * 0.45,
    tireSlip: spec.airborne || spec.speed < 40 ? 0 : clamp(slipShare, 0, 1),
    rearSlipAngle: slide.rearSlipAngle,
    tractionRatio,
    slideTimer: slide.slideTimer,
    swayEnergy,
    sliding: slide.sliding,
    counterSteer: slide.counterSteer,
    scraped: false,
  };
  if (laneOffset > spec.roadEdgeMax) return bounceOffEdge(step, spec.roadEdgeMax, 1);
  if (laneOffset < spec.roadEdgeMin) return bounceOffEdge(step, spec.roadEdgeMin, -1);
  return step;
}

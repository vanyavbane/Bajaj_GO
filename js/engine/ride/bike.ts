/** Байк: скорость, руль у кромок, трамплин и прыжок. Без Three.js и без DOM: кадр только применяет результат. */

import { clamp, lerp } from '../math.ts';
import type { VehicleHandlingProfile } from './chassis.ts';

/** Мировой метр чуть длиннее реального: и меню, и байк, и трафик едут одним масштабом. */
const WORLD_SPEED_SCALE = 1.45;

export function worldMeters(speedKmh: number, dt: number): number {
  return (speedKmh / 3.6) * dt * WORLD_SPEED_SCALE;
}

/**
 * Угол курса байка относительно касательной дороги по реальному вектору скорости
 * в мировых координатах (рад, +Y вправо-лево в системе Three.js: отрицательный — вправо).
 * Убирает «езду боком» при перестроениях и на уводе полосы торможения перед съездом.
 */
export function velocityYaw(
  dx: number,
  dz: number,
  fx: number,
  fz: number,
  rx: number,
  rz: number,
  maxAngle = 0.42
): number {
  const dFwd = dx * fx + dz * fz;
  if (!(dFwd > 0.02)) return 0;
  const dLat = dx * rx + dz * rz;
  return clamp(-Math.atan2(dLat, dFwd), -maxAngle, maxAngle);
}

export interface SpeedSpec {
  gas: boolean;
  brake: boolean;
  maxSpeed: number;
  accel: number;
  brakeDecel: number;
  /** Профиль шасси (2 колеса / 4 колеса / пеший): сопротивление воздуха и качения. */
  profile: Readonly<VehicleHandlingProfile>;
  /** Множитель тяги от коробки передач (по умолчанию 1). */
  torqueMult?: number;
  /** Торможение двигателем при сбросе газа, км/ч в секунду (по умолчанию 0). */
  engineBrake?: number;
  /** Слипстрим в воздушном мешке за трафиком, 0…1 (снижает сопротивление и даёт прибавку к скорости). */
  draft?: number;
  /** Множитель сопротивления качению покрытия из WorldContact (1 — сухой асфальт). */
  rollMul?: number;
}

export interface SpeedStep {
  speed: number;
  accelDelta: number;
}

export function stepSpeed(speed: number, dt: number, spec: SpeedSpec): SpeedStep {
  const { gas, brake, maxSpeed, accel, brakeDecel, profile } = spec;
  const torqueMult = clamp(
    typeof spec.torqueMult === 'number' && Number.isFinite(spec.torqueMult) ? spec.torqueMult : 1,
    0.5,
    1.5
  );
  const engineBrake = Math.max(
    0,
    typeof spec.engineBrake === 'number' && Number.isFinite(spec.engineBrake) ? spec.engineBrake : 0
  );
  const draft = clamp(typeof spec.draft === 'number' && Number.isFinite(spec.draft) ? spec.draft : 0, 0, 1);
  const rollMul = clamp(typeof spec.rollMul === 'number' && Number.isFinite(spec.rollMul) ? spec.rollMul : 1, 0.5, 4);
  // В воздушном мешке эффективная максималка чуть выше (+8%) и разгон бодрее (+18%).
  const effMax = maxSpeed * (1 + 0.08 * draft);
  let next = speed;
  if (gas && !brake) {
    const speedRatio = speed / Math.max(1, effMax);
    const accelCurve = accel * torqueMult * (1 + 0.18 * draft) * (1.05 - 0.65 * speedRatio * speedRatio);
    next = Math.min(effMax, speed + accelCurve * dt);
  } else {
    // Физическое сопротивление: качение покрытия + квадратичная аэродинамика (v²), снижаемая в слипстриме.
    const aeroDrag = profile.aeroDrag * speed * speed * (1 - 0.38 * draft);
    const rolling = profile.rollingDrag * rollMul;
    const dragDecel = rolling + aeroDrag + engineBrake;
    next = Math.max(0, speed - dragDecel * dt);
  }
  if (brake) next = Math.max(0, next - brakeDecel * dt);
  if (next > effMax) next = Math.max(effMax, next - 60 * dt);
  return {
    speed: next,
    accelDelta: (next - speed) / Math.max(dt, 0.001),
  };
}

export interface SteerBody {
  laneOffset: number;
  lateralVelocity: number;
  steerVisual: number;
  slipDriftVel: number;
  wobbleTimer: number;
  /** Физический угол заклада мотоцикла в поворот (рад, >0 — наклон вправо). */
  leanAngle?: number;
  /** Угол срыва заднего колеса (рад, >0 — хвост ушёл вправо, байк контррулит). */
  rearSlipAngle?: number;
  /** Таймер активного проскальзывания (с): затухает при стабилизации. */
  slideTimer?: number;
  /** Энергия маятниковой раскачки 4-колёсного кузова (0…1.5) для заноса перекладкой. */
  swayEnergy?: number;
}

export interface SteerSpec {
  left: boolean;
  right: boolean;
  steer?: number;
  gas?: boolean;
  brake: boolean;
  speed: number;
  airborne: boolean;
  curvature: number;
  /** Профиль шасси (2 колеса / 4 колеса / пеший). */
  profile: Readonly<VehicleHandlingProfile>;
  wideTires: boolean;
  upgradedBrakes: boolean;
  /** Множитель сцепления шин (кастомизация): 1 — сток, >1 — лучше держит. */
  tireGrip?: number;
  /** Мокрый асфальт, 0…1: снижает боковое сцепление, усиливает занос. */
  wet?: number;
  /** Продольное ускорение (км/ч в секунду): круг сцепления (торможение/разгон в дуге ест запас держака). */
  longAccel?: number;
  /** Боковой ветер из WorldContact, м/с (>0 дует вправо). */
  crosswindMs?: number;
  roadEdge: number;
  roadEdgeMin?: number;
  roadEdgeMax?: number;
}

export interface SteerStep extends SteerBody {
  scraped: boolean;
  /** Физический угол заклада мотоцикла, рад (>0 — вправо). */
  leanAngle: number;
  /** Боковое ускорение (центробежное + перестроение), м/с². */
  latAccel: number;
  /** Доля срыва шин за предел сцепления, 0…1. */
  tireSlip: number;
  /** Угол срыва заднего колеса, рад. */
  rearSlipAngle: number;
  /** Загрузка круга сцепления (demand / mu): >1 — шины сорвало. */
  tractionRatio: number;
  /** Таймер активного срыва, с. */
  slideTimer: number;
  /** Энергия маятниковой раскачки кузова (4w), 0…1.5. */
  swayEnergy: number;
  /** True, если байк сейчас реально скользит за пределом сцепления. */
  sliding: boolean;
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

export const DEFAULT_STEER_TUNING: Readonly<SteerTuning> = Object.freeze({
  respSlow: 4.0,
  respFast: 4.2,
  latSpeedSlow: 5.0,
  latSpeedFast: 12.2,
  latInertiaSlow: 4.8,
  latInertiaFast: 5.4,
  nonlinearExp: 1.68,
  gripScale: 1.0,
  slideThreshold: 0.95,
});

/** Живые параметры управления и сцепления: читаются stepSteer() и крутятся в отладочном стенде. */
export const STEER_TUNING: SteerTuning = { ...DEFAULT_STEER_TUNING };

export function stepSteer(body: SteerBody, dt: number, now: number, spec: SteerSpec): SteerStep {
  const { profile } = spec;
  const isTwoWheel = profile.kind === 'two_wheel';
  const isFourWheel = profile.kind === 'four_wheel';

  // В режиме наклона приходит готовое значение −1…1; кнопки и свайп дают
  // дискретные −1/0/1, поэтому старый расчёт остаётся запасным.
  const steer = spec.steer;
  const analog = typeof steer === 'number' && Number.isFinite(steer) ? clamp(steer, -1, 1) : null;
  const dir = analog !== null ? analog : (spec.right ? 1 : 0) - (spec.left ? 1 : 0);
  const air = spec.airborne ? 0.36 : 1;
  let wobbleTimer = body.wobbleTimer;
  const wobblePenalty = wobbleTimer > 0 ? Math.sin(now * 0.045) * (isFourWheel ? 1.4 : 2.4) : 0;
  if (wobbleTimer > 0) wobbleTimer -= dt;

  // Параметры руления: для мотоцикла живые из STEER_TUNING (крутятся в стенде),
  // для 4-колёсных и пешего — из профиля шасси.
  const respSlow = isTwoWheel ? STEER_TUNING.respSlow : profile.steerRespSlow;
  const respFast = isTwoWheel ? STEER_TUNING.respFast : profile.steerRespFast;
  const latSpeedSlow = isTwoWheel ? STEER_TUNING.latSpeedSlow : profile.latSpeedSlow;
  const latSpeedFast = isTwoWheel ? STEER_TUNING.latSpeedFast : profile.latSpeedFast;
  const latInertiaSlow = isTwoWheel ? STEER_TUNING.latInertiaSlow : profile.latInertiaSlow;
  const latInertiaFast = isTwoWheel ? STEER_TUNING.latInertiaFast : profile.latInertiaFast;
  const nonlinearExp = isTwoWheel ? STEER_TUNING.nonlinearExp : profile.nonlinearExp;

  const fast = clamp((spec.speed - 40) / 140, 0, 1);
  const slow = 1 - fast;
  const tireGrip = clamp((Number(spec.tireGrip) || 1) * profile.baseGrip * STEER_TUNING.gripScale, 0.4, 2.4);
  const steerResp = (respSlow * slow + respFast * fast) * clamp(tireGrip, 0.75, 1.35);
  const steerVisual = body.steerVisual + (dir - body.steerVisual) * Math.min(1, dt * steerResp);

  const wet = clamp(Number(spec.wet) || 0, 0, 1);
  const wetSlip = 1 + wet * (isFourWheel ? 0.36 : 0.45);
  // Эффективный коэффициент сцепления шин (у 4-колёсных выше за счёт 4 пятен контакта).
  const muEff = clamp(tireGrip * (spec.wideTires ? 1.12 : 1.0) * (1 - (isFourWheel ? 0.28 : 0.34) * wet), 0.38, 2.1);
  // Круг сцепления (Kamm circle): торможение/разгон в дуге забирает часть бокового держака.
  const longAcc = typeof spec.longAccel === 'number' && Number.isFinite(spec.longAccel) ? spec.longAccel : 0;
  const maxLong = spec.upgradedBrakes ? 115 : 85;
  const longLoad = clamp(Math.abs(longAcc) / maxLong, 0, 0.9);
  const kammScale = Math.sqrt(Math.max(0.28, 1 - longLoad * longLoad * (isFourWheel ? 0.52 : 0.62)));
  const grip = ((spec.wideTires ? 0.82 : 1) * wetSlip) / (tireGrip * kammScale);

  // Боковая скорость питается от сглаженного прогрессивного steerVisual.
  const progSteer = Math.sign(steerVisual) * Math.abs(steerVisual) ** nonlinearExp;
  const rawTargetLat = progSteer * (latSpeedSlow * slow + (latSpeedFast + spec.speed * 0.022) * fast) * air;
  const latInertia = latInertiaSlow * slow + latInertiaFast * fast;
  let lateralVelocity = body.lateralVelocity + (rawTargetLat - body.lateralVelocity) * Math.min(1, dt * latInertia);

  const vMs = spec.speed / 3.6;
  const aCentrip = vMs * vMs * spec.curvature;
  const aSteer = dt > 1e-4 ? clamp((lateralVelocity - body.lateralVelocity) / dt, -14, 14) : 0;
  const latAccel = aCentrip + aSteer * 0.45;
  const prevLean = typeof body.leanAngle === 'number' && Number.isFinite(body.leanAngle) ? body.leanAngle : 0;
  const prevRearSlip =
    typeof body.rearSlipAngle === 'number' && Number.isFinite(body.rearSlipAngle) ? body.rearSlipAngle : 0;
  const prevSway = typeof body.swayEnergy === 'number' && Number.isFinite(body.swayEnergy) ? body.swayEnergy : 0;
  let slideTimer =
    typeof body.slideTimer === 'number' && Number.isFinite(body.slideTimer) ? Math.max(0, body.slideTimer - dt) : 0;

  // Маятниковая раскачка (Scandinavian flick) для 4-колёсных автомобилей:
  // быстрая перекладка руля против текущего крена/боковой скорости перебрасывает вес,
  // разгружает заднюю ось и срывает даже обычный Qute в управляемый занос (без дрифт-старта с места).
  const swayDecay = dir === 0 ? 2.4 : 1.25;
  let swayEnergy = isFourWheel && !spec.airborne ? prevSway * Math.exp(-dt * swayDecay) : 0;
  if (isFourWheel && !spec.airborne && spec.speed > 45 && dir !== 0) {
    const speedFactor = clamp((spec.speed - 45) / 65, 0, 1.3);
    const reversingSteer = body.steerVisual * dir < -0.08 ? Math.abs(body.steerVisual) * Math.abs(dir) : 0;
    const reversingLat =
      body.lateralVelocity * dir < -0.9 ? clamp(Math.abs(body.lateralVelocity) / 5.5, 0, 1.2) * Math.abs(dir) : 0;
    const flickInput = Math.max(reversingSteer, reversingLat * 0.85);
    if (flickInput > 0) {
      swayEnergy = Math.min(1.5, swayEnergy + flickInput * dt * 8.2 * speedFactor);
    }
  }
  const swayOverload = isFourWheel ? clamp((swayEnergy - 0.32) * 1.0, 0, 1.1) : 0;

  // Загрузка круга сцепления.
  const latG = Math.abs(aCentrip * 0.32 + aSteer * 0.1 + steerVisual * (spec.speed > 50 ? 1.6 : 0.5)) / 9.81;
  const longG = (Math.abs(longAcc) / 3.6 / 9.81) * 0.38 + (spec.brake && spec.speed > 40 ? 0.24 : 0);
  const demandG = Math.hypot(latG, longG);
  const tractionRatio = spec.airborne || spec.speed < 35 ? 0 : demandG / muEff;
  const overLimit = Math.max(0, tractionRatio - STEER_TUNING.slideThreshold);
  const effectiveOverLimit = Math.max(overLimit, swayOverload);

  // 4-колёсная особенность: недостаточная поворачиваемость (understeer) на пределе сцепления
  // мягко приглушает боковую тягу передней оси — машина распрямляет траекторию наружу.
  // При маятниковой раскачке вес срывает заднюю ось, поэтому understeer временно ослабевает.
  if (isFourWheel && overLimit > 0 && profile.understeerFactor > 0) {
    const activeUndersteer = profile.understeerFactor * Math.max(0.25, 1 - swayOverload * 0.8);
    const understeerMul = 1 / (1 + overLimit * activeUndersteer * 2.2);
    lateralVelocity =
      body.lateralVelocity + (rawTargetLat * understeerMul - body.lateralVelocity) * Math.min(1, dt * latInertia);
  }

  // Срыв сцепления: у 2-колёсных — срыв заднего колеса; у 4-колёсных — управляемый занос (от oversteer или раскачки).
  const slipDir =
    Math.abs(aCentrip + aSteer) > 0.4
      ? Math.sign(aCentrip + aSteer)
      : Math.abs(steerVisual) > 0.05
        ? Math.sign(steerVisual)
        : Math.sign(prevRearSlip);
  const effectiveOversteer = profile.oversteerBias + swayOverload * 0.44;
  const slideTrigger = isFourWheel ? 0.14 - effectiveOversteer * 0.2 : 0.16;
  const minSlideSpeed = swayOverload > 0.12 ? 45 : 55;
  if (effectiveOverLimit > Math.max(0.05, slideTrigger) && !spec.airborne && spec.speed > minSlideSpeed) {
    slideTimer = Math.min(1.4, slideTimer + dt * (1.2 + effectiveOverLimit * 2.5));
    if (isTwoWheel && overLimit > 0.25) wobbleTimer = Math.max(wobbleTimer, 0.22);
  }
  const sliding = slideTimer > 0.08 && !spec.airborne && spec.speed > 35;

  // Контрруление (руль против заноса) и отпускание тормоза ускоряют выход из срыва.
  const counterSteer = slipDir !== 0 && dir * slipDir < -0.15;
  const recoverRate = (counterSteer ? 7.5 : 4.2) * (spec.brake ? 0.55 : 1.0);
  let targetRearSlip = 0;
  if (!spec.airborne && (effectiveOverLimit > 0 || sliding)) {
    if (isTwoWheel) {
      targetRearSlip = clamp(-slipDir * (overLimit * 0.52 + (sliding ? 0.18 : 0)), -0.48, 0.48);
    } else if (isFourWheel && effectiveOversteer > 0) {
      // 4-колёсный занос: плавнее и контролируемее мотоциклетного (у обычного Qute — через раскачку).
      const driftScale = 0.25 + effectiveOversteer * 1.1;
      targetRearSlip = clamp(-slipDir * (effectiveOverLimit * 0.42 + (sliding ? 0.15 : 0)) * driftScale, -0.36, 0.36);
    }
  }
  const rearSlipAngle =
    prevRearSlip + (targetRearSlip - prevRearSlip) * Math.min(1, dt * (effectiveOverLimit > 0 ? 6.5 : recoverRate));

  // Центробежная сила в повороте + боковой порыв ветра + снос при скольжении.
  const speedCurve = spec.speed * (spec.speed * 0.5 + 45);
  const intoCurve = Math.sign(spec.curvature) * dir > 0 ? Math.min(1, Math.abs(dir) * 1.65) : 0;
  const centrifugal = -spec.curvature * speedCurve * profile.centrifugalCoeff * grip * (1 - 0.66 * intoCurve);
  const slip =
    spec.speed > 140 && Math.abs(dir - steerVisual) > 0.32
      ? dir * (spec.speed - 140) * (isFourWheel ? 0.015 + profile.oversteerBias * 0.03 : 0.018) * grip
      : 0;
  const windMs = typeof spec.crosswindMs === 'number' && Number.isFinite(spec.crosswindMs) ? spec.crosswindMs : 0;
  const windPush = windMs * Math.abs(windMs) * 0.004 * profile.windSensitivity * clamp(spec.speed / 120, 0.15, 1.25);
  const slideWash = sliding ? -slipDir * ((isFourWheel ? 1.5 : 2.2) + overLimit * 4.2) * (counterSteer ? 0.45 : 1) : 0;
  const slipDriftVel = lerp(body.slipDriftVel, (centrifugal + slip + windPush + slideWash) * air, dt * 4.5);
  const laneOffset = body.laneOffset + (lateralVelocity + slipDriftVel + wobblePenalty) * dt;

  // Крен шасси:
  //   - two_wheel ('inward'): заклад ВНУТРЬ поворота (>0 вправо) с гироскопической инерцией;
  //   - four_wheel ('outward'): автомобильный крен кузова НАРУЖУ поворота (<0 при повороте вправо) на пружинах;
  //   - walker ('none'): 0.
  const rollRate = profile.rollRateSlow * slow + profile.rollRateFast * fast;
  let targetLean = 0;
  if (profile.rollModel === 'inward') {
    const extraSlideLean = sliding ? slipDir * 0.14 : 0;
    targetLean = spec.airborne
      ? progSteer * 0.14
      : clamp(
          Math.atan2(aCentrip * 0.85 + aSteer * 0.14 + progSteer * (1.35 + fast * 2.1), 9.81) + extraSlideLean,
          -profile.maxRollRad,
          profile.maxRollRad
        );
  } else if (profile.rollModel === 'outward') {
    const swayRollMul = 1 + swayOverload * 0.25;
    const rollCap = profile.maxRollRad * swayRollMul;
    targetLean = spec.airborne
      ? 0
      : clamp(
          -Math.atan2(aCentrip * 0.75 + aSteer * 0.25 + progSteer * (0.9 + fast * 1.1), 9.81) * 0.34 * swayRollMul,
          -rollCap,
          rollCap
        );
  }
  const leanAngle = prevLean + (targetLean - prevLean) * Math.min(1, dt * rollRate);

  const tireSlip =
    spec.airborne || spec.speed < 40
      ? 0
      : clamp(
          Math.max((Math.abs(slipDriftVel) - 1.6) / 4.2, effectiveOverLimit * 1.4, Math.abs(rearSlipAngle) * 2.4),
          0,
          1
        );

  const minGiven = spec.roadEdgeMin;
  const maxGiven = spec.roadEdgeMax;
  const minEdge = typeof minGiven === 'number' && Number.isFinite(minGiven) ? minGiven : -spec.roadEdge;
  const maxEdge = typeof maxGiven === 'number' && Number.isFinite(maxGiven) ? maxGiven : spec.roadEdge;
  if (laneOffset > maxEdge || laneOffset < minEdge) {
    const side = laneOffset > maxEdge ? 1 : -1;
    return {
      laneOffset: side > 0 ? maxEdge : minEdge,
      lateralVelocity: -side * 4.5,
      steerVisual,
      slipDriftVel: 0,
      wobbleTimer,
      leanAngle: leanAngle * 0.5,
      latAccel,
      tireSlip: 0,
      rearSlipAngle: 0,
      tractionRatio,
      slideTimer: 0,
      swayEnergy: 0,
      sliding: false,
      scraped: true,
    };
  }
  return {
    laneOffset,
    lateralVelocity,
    steerVisual,
    slipDriftVel,
    wobbleTimer,
    leanAngle,
    latAccel,
    tireSlip,
    rearSlipAngle,
    tractionRatio,
    slideTimer,
    swayEnergy,
    sliding,
    scraped: false,
  };
}

export interface RampDeck {
  s: number;
  length: number;
  width: number;
  height: number;
  lateralOffset: number;
}

export interface RampContact {
  progress: number;
  height: number;
  launch: boolean;
}

/** null, если байк не на трамплине. launch — нос дошёл до гребня или пересёк его за кадр. */
export function rampUnderBike(playerS: number, prevS: number, lane: number, ramp: RampDeck): RampContact | null {
  const halfL = ramp.length * 0.5;
  const dLat = Math.abs(lane - ramp.lateralOffset);
  if (dLat >= ramp.width * 0.5 + 0.35) return null;
  const from = Math.min(prevS, playerS);
  const to = Math.max(prevS, playerS);
  const start = ramp.s - halfL;
  const end = ramp.s + halfL;
  if (to < start || from > end) return null;
  const along = clamp(playerS - ramp.s, -halfL, halfL);
  const progress = (along + halfL) / ramp.length;
  const launchAt = start + ramp.length * 0.78;
  const onDeck = playerS >= start && playerS <= end;
  return {
    progress: onDeck ? progress : 1,
    height: (onDeck ? progress : 1) * ramp.height,
    launch: to >= launchAt && from <= end,
  };
}

export function jumpLaunchVy(speed: number, massFactor: number): number {
  const speedFactor = clamp((speed - 60) / 140, 0.22, 1.85);
  return (7.4 + speedFactor * 6.4) * (massFactor || 1);
}

export interface JumpMotion {
  vy: number;
  height: number;
  pitch: number;
}

export interface JumpStep extends JumpMotion {
  landed: boolean;
}

export function stepJump(jump: JumpMotion, dt: number, gas: boolean, brake: boolean): JumpStep {
  const vy = jump.vy - 20.5 * dt;
  const height = jump.height + vy * dt;
  const pitchInput = (gas ? 1 : 0) - (brake ? 1 : 0);
  const target = clamp(vy * 0.025 + pitchInput * 0.14, -0.42, 0.38);
  return { vy, height, pitch: lerp(jump.pitch, target, dt * 5.5), landed: height <= 0 };
}

export function stepGroundedPose(
  jump: JumpMotion,
  dt: number,
  surfaceHeight: number,
  accelPitch: number
): { height: number; pitch: number } {
  return {
    height: lerp(jump.height, surfaceHeight, dt * 18),
    pitch: lerp(jump.pitch, surfaceHeight > 0.05 ? 0.15 : accelPitch, dt * 10),
  };
}

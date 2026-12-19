/** Байк: скорость, руль у кромок, трамплин и прыжок. Без Three.js и без DOM: кадр только применяет результат. */

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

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
  maxAngle = 0.42,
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
  isQute: boolean;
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
  const { gas, brake, maxSpeed, accel, brakeDecel, isQute } = spec;
  const torqueMult = clamp(typeof spec.torqueMult === 'number' && Number.isFinite(spec.torqueMult) ? spec.torqueMult : 1, 0.5, 1.5);
  const engineBrake = Math.max(0, typeof spec.engineBrake === 'number' && Number.isFinite(spec.engineBrake) ? spec.engineBrake : 0);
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
    const aeroDrag = (isQute ? 0.0011 : 0.00095) * speed * speed * (1 - 0.38 * draft);
    const rolling = (isQute ? 5.4 : 6.2) * rollMul;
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
  isQute?: boolean;
  isYura: boolean;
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
  respSlow: 5.6,
  respFast: 5.0,
  latSpeedSlow: 5.8,
  latSpeedFast: 9.4,
  latInertiaSlow: 6.8,
  latInertiaFast: 6.6,
  nonlinearExp: 1.06,
  gripScale: 1.0,
  slideThreshold: 0.95,
});

/** Живые параметры управления и сцепления: читаются stepSteer() и крутятся в отладочном стенде. */
export const STEER_TUNING: SteerTuning = { ...DEFAULT_STEER_TUNING };

export function stepSteer(body: SteerBody, dt: number, now: number, spec: SteerSpec): SteerStep {
  // В режиме наклона приходит готовое значение −1…1; кнопки и свайп дают
  // дискретные −1/0/1, поэтому старый расчёт остаётся запасным.
  const steer = spec.steer;
  const analog = typeof steer === 'number' && Number.isFinite(steer) ? clamp(steer, -1, 1) : null;
  const dir = analog !== null ? analog : (spec.right ? 1 : 0) - (spec.left ? 1 : 0);
  const air = spec.airborne ? 0.36 : 1;
  let wobbleTimer = body.wobbleTimer;
  const wobblePenalty = wobbleTimer > 0 ? Math.sin(now * 0.045) * 2.4 : 0;
  if (wobbleTimer > 0) wobbleTimer -= dt;

  // Плавный прогрессивный отклик руля: короткое нажатие даёт деликатную правку,
  // а удержание уверенно закладывает байк в шпильку без рывка на первом кадре.
  const fast = clamp((spec.speed - 40) / 140, 0, 1);
  const slow = 1 - fast;
  const tireGrip = clamp((Number(spec.tireGrip) || 1) * STEER_TUNING.gripScale, 0.4, 2.2);
  const steerResp = (STEER_TUNING.respSlow * slow + STEER_TUNING.respFast * fast) * clamp(tireGrip, 0.75, 1.35);
  const steerVisual = body.steerVisual + (dir - body.steerVisual) * Math.min(1, dt * steerResp);

  // Боковая скорость питается от сглаженного прогрессивного steerVisual (а не скачком от бинарного dir).
  const progSteer = Math.sign(steerVisual) * Math.abs(steerVisual) ** STEER_TUNING.nonlinearExp;
  const targetLat = progSteer * (STEER_TUNING.latSpeedSlow * slow + (STEER_TUNING.latSpeedFast + spec.speed * 0.022) * fast) * air;
  const latInertia = STEER_TUNING.latInertiaSlow * slow + STEER_TUNING.latInertiaFast * fast;
  const lateralVelocity = body.lateralVelocity + (targetLat - body.lateralVelocity) * Math.min(1, dt * latInertia);

  const wet = clamp(Number(spec.wet) || 0, 0, 1);
  const wetSlip = 1 + wet * 0.45;
  // Эффективный коэффициент сцепления шин (сухой асфальт ≈ 1.05, дождь ≈ 0.72, гравийная обочина ≈ 0.65).
  const muEff = clamp(
    tireGrip * (spec.wideTires ? 1.12 : 1.0) * (1 - 0.34 * wet),
    0.38,
    1.85,
  );
  // Круг сцепления (Kamm circle): резкое торможение или ускорение в повороте
  // забирает часть доступного бокового сцепления шин; широкие шины и апгрейд тормозов расширяют круг.
  const longAcc = typeof spec.longAccel === 'number' && Number.isFinite(spec.longAccel) ? spec.longAccel : 0;
  const maxLong = spec.upgradedBrakes ? 115 : 85;
  const longLoad = clamp(Math.abs(longAcc) / maxLong, 0, 0.9);
  const kammScale = Math.sqrt(Math.max(0.28, 1 - longLoad * longLoad * 0.62));
  const grip = (spec.wideTires ? 0.82 : 1) * wetSlip / (tireGrip * kammScale);

  // Физический угол заклада мотоцикла: уравновешивает центробежное ускорение v²·κ
  // и боковое ускорение при перестроении (tan φ = a_y / g), с гироскопической инерцией крена.
  const vMs = spec.speed / 3.6;
  const aCentrip = vMs * vMs * spec.curvature;
  const aSteer = dt > 1e-4 ? clamp((lateralVelocity - body.lateralVelocity) / dt, -14, 14) : 0;
  const latAccel = aCentrip + aSteer * 0.45;
  const prevLean = typeof body.leanAngle === 'number' && Number.isFinite(body.leanAngle) ? body.leanAngle : 0;
  const prevRearSlip = typeof body.rearSlipAngle === 'number' && Number.isFinite(body.rearSlipAngle) ? body.rearSlipAngle : 0;
  let slideTimer = typeof body.slideTimer === 'number' && Number.isFinite(body.slideTimer) ? Math.max(0, body.slideTimer - dt) : 0;

  // Загрузка круга сцепления: сопоставляем суммарную боковую и продольную перегрузку с muEff.
  // На сухом асфальте без тормоза шпильку на 160 км/ч можно чисто заложить;
  // дождь, гравийная обочина или резкое торможение в дуге пробивают предел и срывают байк.
  const latG = Math.abs(aCentrip * 0.32 + aSteer * 0.1 + steerVisual * (spec.speed > 50 ? 1.6 : 0.5)) / 9.81;
  const longG = (Math.abs(longAcc) / 3.6) / 9.81 * 0.38 + (spec.brake && spec.speed > 40 ? 0.24 : 0);
  const demandG = Math.hypot(latG, longG);
  const tractionRatio = spec.airborne || spec.speed < 35 ? 0 : demandG / muEff;

  // Срыв сцепления (подскальзывание): возникает при переборе тормоза/заклада на мокром
  // асфальте, обочине или резком входе в поворот на высокой скорости.
  const overLimit = Math.max(0, tractionRatio - STEER_TUNING.slideThreshold);
  const slipDir = Math.abs(aCentrip + aSteer) > 0.4
    ? Math.sign(aCentrip + aSteer)
    : (Math.abs(steerVisual) > 0.05 ? Math.sign(steerVisual) : Math.sign(prevRearSlip));
  if (overLimit > 0.16 && !spec.airborne && spec.speed > 55) {
    slideTimer = Math.min(1.4, slideTimer + dt * (1.2 + overLimit * 2.5));
    if (overLimit > 0.25) wobbleTimer = Math.max(wobbleTimer, 0.22);
  }
  const sliding = slideTimer > 0.08 && !spec.airborne && spec.speed > 35;

  // Контрруление (руль против заноса) и отпускание тормоза ускоряют выход из срыва.
  const counterSteer = slipDir !== 0 && dir * slipDir < -0.15;
  const recoverRate = (counterSteer ? 7.5 : 4.2) * (spec.brake ? 0.55 : 1.0);
  const targetRearSlip = !spec.airborne && !spec.isQute && (overLimit > 0 || sliding)
    ? clamp(-slipDir * (overLimit * 0.52 + (sliding ? 0.18 : 0)), -0.48, 0.48)
    : 0;
  const rearSlipAngle = prevRearSlip + (targetRearSlip - prevRearSlip) * Math.min(1, dt * (overLimit > 0 ? 6.5 : recoverRate));

  // Центробежная сила в повороте + боковой порыв ветра + снос при подскальзывании.
  const speedCurve = spec.speed * (spec.speed * 0.5 + 45);
  const intoCurve = Math.sign(spec.curvature) * dir > 0 ? Math.abs(dir) : 0;
  const centrifugal = -spec.curvature * speedCurve * (spec.isYura ? 0.050 : 0.038)
    * grip * (1 - 0.66 * intoCurve);
  const slip = (spec.speed > 140 && Math.abs(dir - steerVisual) > 0.32)
    ? dir * (spec.speed - 140) * (spec.isYura ? 0.025 : 0.018) * grip
    : 0;
  const windMs = typeof spec.crosswindMs === 'number' && Number.isFinite(spec.crosswindMs) ? spec.crosswindMs : 0;
  const windPush = windMs * Math.abs(windMs) * 0.004 * clamp(spec.speed / 120, 0.15, 1.25);
  // При срыве заднего колеса байк мягко выносит наружу дуги (wash-out), пока не поймаешь контррулением.
  const slideWash = sliding ? -slipDir * (2.2 + overLimit * 4.5) * (counterSteer ? 0.45 : 1) : 0;
  const slipDriftVel = lerp(body.slipDriftVel, (centrifugal + slip + windPush + slideWash) * air, dt * 4.5);
  const laneOffset = body.laneOffset + (lateralVelocity + slipDriftVel + wobblePenalty) * dt;

  // Гироскопическая стабильность: на высокой скорости крен нарастает плавнее и глубже,
  // а при подскальзывании мотоцикл проседает в более глубокий заклад (ближе к лоусайду).
  const gyroRollRate = 12.5 * slow + 8.5 * fast;
  const extraSlideLean = sliding && !spec.isQute ? slipDir * 0.14 : 0;
  const targetLean = spec.airborne
    ? steerVisual * 0.18
    : clamp(
      Math.atan2(aCentrip * 0.85 + aSteer * 0.35 + steerVisual * (1.8 + fast * 2.6), 9.81) + extraSlideLean,
      -0.68,
      0.68,
    );
  const leanAngle = prevLean + (targetLean - prevLean) * Math.min(1, dt * gyroRollRate);
  // Срыв шины за предел сцепления: проявляется при сильном боковом сносе или активном подскальзывании.
  const tireSlip = spec.airborne || spec.speed < 40
    ? 0
    : clamp(Math.max((Math.abs(slipDriftVel) - 1.6) / 4.2, overLimit * 1.4, Math.abs(rearSlipAngle) * 2.4), 0, 1);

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

export function stepGroundedPose(jump: JumpMotion, dt: number, surfaceHeight: number, accelPitch: number): { height: number; pitch: number } {
  return {
    height: lerp(jump.height, surfaceHeight, dt * 18),
    pitch: lerp(jump.pitch, surfaceHeight > 0.05 ? 0.15 : accelPitch, dt * 10),
  };
}

export function playerHalfWidth(isQute: boolean): number {
  return isQute ? 0.66 : 0.38;
}

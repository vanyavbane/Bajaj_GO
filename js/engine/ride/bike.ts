/** Байк: скорость, руль у кромок, трамплин и прыжок. Без Three.js и без DOM: кадр только применяет результат. */

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Мировой метр чуть длиннее реального: и меню, и байк, и трафик едут одним масштабом. */
export const WORLD_SPEED_SCALE = 1.45;

export function worldMeters(speedKmh: number, dt: number): number {
  return (speedKmh / 3.6) * dt * WORLD_SPEED_SCALE;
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
  // В воздушном мешке эффективная максималка чуть выше (+8%) и разгон бодрее (+18%).
  const effMax = maxSpeed * (1 + 0.08 * draft);
  let next = speed;
  if (gas && !brake) {
    const speedRatio = speed / Math.max(1, effMax);
    const accelCurve = accel * torqueMult * (1 + 0.18 * draft) * (1.05 - 0.65 * speedRatio * speedRatio);
    next = Math.min(effMax, speed + accelCurve * dt);
  } else {
    const dragScale = 1 - 0.35 * draft;
    const dragDecel = ((isQute ? 7.2 : 8.5) + speed * 0.14) * dragScale + engineBrake;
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
}

export interface SteerSpec {
  left: boolean;
  right: boolean;
  steer?: number;
  brake: boolean;
  speed: number;
  airborne: boolean;
  curvature: number;
  isYura: boolean;
  wideTires: boolean;
  upgradedBrakes: boolean;
  /** Множитель сцепления шин (кастомизация): 1 — сток, >1 — лучше держит. */
  tireGrip?: number;
  /** Мокрый асфальт, 0…1: снижает боковое сцепление, усиливает занос. */
  wet?: number;
  roadEdge: number;
  roadEdgeMin?: number;
  roadEdgeMax?: number;
}

export interface SteerStep extends SteerBody {
  scraped: boolean;
}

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

  // Отклик руля не падает до «ватного» на скорости: кривая плавно переходит
  // от 9.2 на малой к 5.2 на высокой, без скачка на 90 км/ч. Боковая скорость
  // тоже растёт со скоростью, поэтому байк успевает заложить шпильку.
  const fast = clamp((spec.speed - 40) / 140, 0, 1);
  const slow = 1 - fast;
  const tireGrip = clamp(Number(spec.tireGrip) || 1, 0.5, 2);
  const steerResp = (9.2 * slow + 5.2 * fast) * tireGrip;
  const steerVisual = body.steerVisual + (dir - body.steerVisual) * Math.min(1, dt * steerResp);

  const targetLat = dir * (6.8 * slow + (9.4 + spec.speed * 0.024) * fast) * air;
  // Инерция руля снижается мягко: на скорости байк отзывается быстрее, но
  // остаётся предсказуемым и не дёргается от каждого кадра.
  const latInertia = 10.4 * slow + 7.4 * fast;
  const lateralVelocity = body.lateralVelocity + (targetLat - body.lateralVelocity) * Math.min(1, dt * latInertia);

  const wet = clamp(Number(spec.wet) || 0, 0, 1);
  const wetSlip = 1 + wet * 0.45;
  const grip = (spec.wideTires ? 0.82 : 1) * (spec.brake && spec.upgradedBrakes ? 0.65 : 1) * wetSlip / tireGrip;
  // Центробежная сила растёт медленнее квадрата скорости: на 120+ км/ч она
  // больше не пересиливает руль. Наклон в сторону поворота (|steer|) ещё и
  // гасит её — чем активнее вход в дугу, тем увереннее байк держит шпильку.
  const speedCurve = spec.speed * (spec.speed * 0.5 + 45);
  const intoCurve = Math.sign(spec.curvature) * dir > 0 ? Math.abs(dir) : 0;
  const centrifugal = -spec.curvature * speedCurve * (spec.isYura ? 0.050 : 0.038)
    * grip * (1 - 0.6 * intoCurve);
  const slip = (spec.speed > 140 && Math.abs(dir - steerVisual) > 0.32)
    ? dir * (spec.speed - 140) * (spec.isYura ? 0.025 : 0.018) * grip
    : 0;
  const slipDriftVel = lerp(body.slipDriftVel, (centrifugal + slip) * air, dt * 4.5);
  const laneOffset = body.laneOffset + (lateralVelocity + slipDriftVel + wobblePenalty) * dt;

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
      scraped: true,
    };
  }
  return { laneOffset, lateralVelocity, steerVisual, slipDriftVel, wobbleTimer, scraped: false };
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

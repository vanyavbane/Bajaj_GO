/** Байк: масштаб мира, разгон и торможение, курс. Руль — steer.ts, прыжок — jump.ts. Без Three.js и DOM. */

import { clamp } from '../math.ts';
import type { VehicleHandlingProfile } from './chassis.ts';
import { OVERDRIVE } from './overdrive.ts';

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

/** На земле под газом ветер скорость не отнимает, и полный его вес в полёте превратил бы прыжок в наказание. */
const FLIGHT_DRAG = 0.35;

/** Встречный ветер отнимает от максималки эту долю своей скорости, попутный столько же даёт. */
const WIND_TO_MAX = 0.45;
/** Но не больше этой доли максималки. */
const WIND_MAX_FRAC = 0.1;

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
  /** Распердоливание (перекрут выше лимита), 0…1 (до +30% максималки за счёт ресурса). */
  overdrive?: number;
  /** Моментальный пинок ускорения от качка/пихания мотика, 0…1 (работает и внатяг). */
  overdriveSurge?: number;
  /** Множитель сопротивления качению покрытия из WorldContact (1 — сухой асфальт). */
  rollMul?: number;
  /** Встречный ветер, м/с: плюс — в лицо, минус — в спину. */
  headwindMs?: number;
  /** Колёса в воздухе: ни тяги, ни тормоза, ни качения — только встречный ветер. */
  airborne?: boolean;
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
  const overdrive = clamp(
    typeof spec.overdrive === 'number' && Number.isFinite(spec.overdrive) ? spec.overdrive : 0,
    0,
    1
  );
  const overdriveSurge = clamp(
    typeof spec.overdriveSurge === 'number' && Number.isFinite(spec.overdriveSurge) ? spec.overdriveSurge : 0,
    0,
    1
  );
  const rollMul = clamp(typeof spec.rollMul === 'number' && Number.isFinite(spec.rollMul) ? spec.rollMul : 1, 0.5, 4);
  // В воздушном мешке (+8%) и на распердоле (до +25%) байк пробивает штатный лимит.
  // Встречный ветер тот же лимит опускает; за фурой его почти не слышно.
  const windKmh = (spec.headwindMs ?? 0) * 3.6 * (1 - 0.6 * draft);
  const windFrac = clamp((windKmh * WIND_TO_MAX) / Math.max(1, maxSpeed), -WIND_MAX_FRAC, WIND_MAX_FRAC);
  const effMax = maxSpeed * (1 - windFrac + 0.08 * draft + OVERDRIVE.MAX_BONUS_FRAC * overdrive);
  const airKmh = Math.max(0, speed + windKmh);
  if (spec.airborne) {
    const next = Math.max(0, speed - profile.aeroDrag * FLIGHT_DRAG * airKmh * airKmh * dt);
    return { speed: next, accelDelta: (next - speed) / Math.max(dt, 0.001) };
  }
  let next = speed;
  if (gas && !brake) {
    const speedRatio = speed / Math.max(1, effMax);
    const accelCurve =
      accel *
      torqueMult *
      (1 + 0.18 * draft + 0.35 * overdrive + 0.42 * overdriveSurge) *
      (1.05 - 0.65 * speedRatio * speedRatio);
    next = Math.min(effMax, speed + accelCurve * dt);
  } else {
    // Физическое сопротивление: качение покрытия + квадратичная аэродинамика (v²), снижаемая в слипстриме.
    const aeroDrag = profile.aeroDrag * airKmh * airKmh * (1 - 0.38 * draft);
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

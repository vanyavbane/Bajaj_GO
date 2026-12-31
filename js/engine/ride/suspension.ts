/**
 * Пружинно-демпферная подвеска байка без Three.js и DOM.
 * Считает ход шасси (heave), клевок/приседание (pitch) и сжатие передней
 * вилки / заднего амортизатора от ускорения, торможения, посадки и неровностей.
 */

import { clamp } from '../math.ts';
import type { VehicleHandlingProfile } from './chassis.ts';

export interface SuspensionState {
  /** Вертикальное смещение шасси, м (отрицательное — сжатие вниз). */
  heave: number;
  /** Вертикальная скорость шасси, м/с. */
  heaveVel: number;
  /** Клевок подвески, рад (отрицательный — клевок носом, положительный — приседание хвоста). */
  pitch: number;
  /** Угловая скорость клевка, рад/с. */
  pitchVel: number;
  /** Сжатие передней вилки, 0…1 (0.25 — статическая посадка, 1 — пробой). */
  frontComp: number;
  /** Сжатие заднего амортизатора, 0…1. */
  rearComp: number;
  /** Фаза микронеровностей асфальта. */
  bumpPhase: number;
}

export interface SuspensionSpec {
  /** Ускорение (км/ч в секунду): >0 газ, <0 тормоз. */
  accelDelta: number;
  /** Текущая скорость, км/ч. */
  speed: number;
  /** В воздухе (колёса вывешены, пружины разжаты). */
  airborne: boolean;
  /** Профиль шасси: жёсткость, демпфирование и клевок (мото мягче, авто жёстче). */
  profile: Readonly<VehicleHandlingProfile>;
  /** Реальный профиль неровности под передним и задним колесом из WorldContact, м. */
  frontBumpM?: number;
  rearBumpM?: number;
  /** Боковое ускорение в повороте, м/с² (поджимает подвеску в дуге). */
  latAccel?: number;
  /** Вес на колёсах (load.ts): на гребне подвеска разжимается, в ложбине садится. */
  load?: number;
}

export const STATIC_SAG = 0.22;
/** Быстрее этого шасси не ходит, м/с: дальше пробой. */
const MAX_HEAVE_VEL = 4;
/** Двойной вес сажает байк на столько, м. */
const LOAD_SQUAT_M = 0.07;

export function initialSuspensionState(): SuspensionState {
  return {
    heave: 0,
    heaveVel: 0,
    pitch: 0,
    pitchVel: 0,
    frontComp: STATIC_SAG,
    rearComp: STATIC_SAG,
    bumpPhase: 0,
  };
}

/**
 * Удар при приземлении: сжимает подвеску пропорционально вертикальной скорости.
 * `pitch` — наклон в момент касания: на нос — клюёт вилка, на заднее колесо — удар мягче.
 */
export function impulseLanding(
  prev: SuspensionState | null | undefined,
  impactVy: number,
  hard: boolean,
  pitch = 0
): SuspensionState {
  const s = prev ? { ...prev } : initialSuspensionState();
  const mag = clamp(Math.abs(impactVy) * (hard ? 0.3 : 0.24), 0.35, MAX_HEAVE_VEL);
  s.heaveVel -= mag;
  s.pitchVel -= mag * clamp(0.35 - pitch * 1.4, 0.1, 0.9);
  s.frontComp = clamp(s.frontComp + mag * 0.45, 0, 1);
  s.rearComp = clamp(s.rearComp + mag * 0.4, 0, 1);
  return s;
}

/**
 * Импульс «пихания / раскачки» мотика корпусом: вилка и шасси слегка приседают,
 * а байк делает живой клевок вперёд, возвращаясь на пружинах в такт качелей.
 */
export function impulsePump(prev: SuspensionState | null | undefined, strength: number): SuspensionState {
  const s = prev ? { ...prev } : initialSuspensionState();
  const k = clamp(strength, 0, 1.4);
  if (k <= 0.01) return s;
  s.heaveVel = clamp(s.heaveVel - 0.48 * k, -MAX_HEAVE_VEL, MAX_HEAVE_VEL);
  s.pitchVel = clamp(s.pitchVel - 0.62 * k, -3.5, 3.5);
  s.frontComp = clamp(s.frontComp + 0.11 * k, 0, 1);
  s.rearComp = clamp(s.rearComp + 0.07 * k, 0, 1);
  return s;
}

export function stepSuspension(
  prev: SuspensionState | null | undefined,
  dt: number,
  spec: SuspensionSpec
): SuspensionState {
  const s = prev ? { ...prev } : initialSuspensionState();
  const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
  if (step <= 0) return s;

  if (spec.airborne) {
    // В полёте колёса свободно вывешиваются, подвеска разжимается к нулю.
    const relax = Math.min(1, step * 8);
    s.heave += (0.04 - s.heave) * relax;
    s.heaveVel *= 1 - relax;
    s.pitch += (0 - s.pitch) * relax;
    s.pitchVel *= 1 - relax;
    s.frontComp += (0 - s.frontComp) * relax;
    s.rearComp += (0 - s.rearComp) * relax;
    return s;
  }

  // Реальный профиль неровностей под передним и задним колесом (стыки моста, обочина, асфальт).
  const speedFrac = clamp(spec.speed / 180, 0, 1.3);
  s.bumpPhase = (s.bumpPhase + step * (4.5 + spec.speed * 0.22)) % (Math.PI * 200);
  const front = spec.frontBumpM;
  const rear = spec.rearBumpM;
  const hasWorldBumps = typeof front === 'number' && typeof rear === 'number';
  const worldHeave =
    hasWorldBumps && spec.speed > 3
      ? (front + rear) * 0.5
      : spec.speed > 5
        ? (Math.sin(s.bumpPhase) * 0.65 + Math.sin(s.bumpPhase * 2.37) * 0.35) * 0.008 * speedFrac
        : 0;
  const worldPitch = hasWorldBumps && spec.speed > 3 ? clamp((front - rear) * 0.7, -0.05, 0.05) : 0;
  // Центробежная нагрузка в повороте слегка поджимает шасси к асфальту.
  const latG = typeof spec.latAccel === 'number' && Number.isFinite(spec.latAccel) ? spec.latAccel : 0;
  const cornerSquat = clamp(latG * latG * 0.00018, 0, 0.032);

  const { profile } = spec;
  // Вертикальная пружина + демпфер из профиля шасси (мото мягче, авто жёстче).
  const loadSquat = ((spec.load ?? 1) - 1) * LOAD_SQUAT_M;
  const heaveAcc =
    -profile.suspStiffness * (s.heave - (worldHeave - cornerSquat - loadSquat)) - profile.suspDamping * s.heaveVel;
  s.heaveVel = clamp(s.heaveVel + heaveAcc * step, -MAX_HEAVE_VEL, MAX_HEAVE_VEL);
  s.heave = clamp(s.heave + s.heaveVel * step, -0.14, 0.07);

  // Клевок при торможении, приседание при разгоне + возбуждение тангажа от стыков под колёсами.
  const targetPitch = clamp(spec.accelDelta * profile.pitchScale + worldPitch, -0.095, 0.075);
  const pitchAcc = -110 * (s.pitch - targetPitch) - 15 * s.pitchVel;
  s.pitchVel = clamp(s.pitchVel + pitchAcc * step, -3.5, 3.5);
  s.pitch = clamp(s.pitch + s.pitchVel * step, -0.13, 0.1);

  // Ход передней вилки и заднего амортизатора (0…1).
  s.frontComp = clamp(STATIC_SAG - s.heave * 5.2 - s.pitch * 4.5, 0, 1);
  s.rearComp = clamp(STATIC_SAG - s.heave * 5.2 + s.pitch * 4.2, 0, 1);
  return s;
}

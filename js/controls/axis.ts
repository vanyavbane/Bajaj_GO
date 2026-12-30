/* =========================================================================
 * УПРАВЛЕНИЕ: ОСЬ НАКЛОНА, КОНСТАНТЫ, ХРАНИЛИЩЕ
 * -------------------------------------------------------------------------
 * Чистые помощники без состояния: какая ось датчика рулит при этой
 * ориентации экрана, знак, нормализация угла, чтение и запись настроек.
 * ========================================================================= */

export { readStorage, writeStorage } from '../storage.js';

export type TiltAxis = 'beta' | 'gamma';
export type ControlMode = 'buttons' | 'stick' | 'tilt';
export type Handedness = 'right' | 'left';

export const MODE_KEY = 'bajajGO_controlMode';
export const HANDEDNESS_KEY = 'bajajGO_handedness';
export const AUTO_GAS_KEY = 'bajajGO_autoGas';
export const STEER_NONLINEAR_KEY = 'bajajGO_steerNonlinear';
export const CALIBRATION_KEY = 'bajajGO_tiltCalibration';
export const SENSITIVITY_KEY = 'bajajGO_tiltSensitivity';
export const INVERT_KEY = 'bajajGO_tiltInvert';

export const CALIBRATION_SAMPLES = 12;
export const CALIBRATION_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
export const SENSOR_TIMEOUT = 2200;
export const HINT_TIMEOUT = 4200;

// Полный поворот руля примерно на 25° наклона — прежнее ощущение управления.
export const TILT_FULL_ANGLE = 25;

/* Ось наклона зависит от того, как повёрнут экран:
 *   портрет  — gamma (наклон влево/вправо вокруг длинной оси);
 *   ландшафт — beta  (та же физическая ось после поворота телефона).
 * angle берём из Screen Orientation API, со старым window.orientation
 * как запасным вариантом для Safari. */
export function screenOrientationAngle(): number {
  const orientation = typeof screen !== 'undefined' ? screen.orientation : null;
  const legacyOrientation = (window as Window & { orientation?: number }).orientation;
  const angle =
    orientation && Number.isFinite(Number(orientation.angle))
      ? Number(orientation.angle)
      : Number.isFinite(Number(legacyOrientation))
        ? Number(legacyOrientation)
        : 0;
  return ((Math.round(angle) % 360) + 360) % 360;
}

export function tiltAxisForAngle(angle: number): TiltAxis {
  return angle === 90 || angle === 270 ? 'beta' : 'gamma';
}

// При повороте на 90° и 270° знак beta меняется: без этого руль крутился бы
// в противоположную сторону в одном из ландшафтных положений.
export function tiltAxisSign(angle: number): 1 | -1 {
  return angle === 270 || angle === 180 ? -1 : 1;
}

export function normalizeTiltDelta(value: number): number {
  let delta = value;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return delta;
}

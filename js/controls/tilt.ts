/* =========================================================================
 * УПРАВЛЕНИЕ: ДАТЧИК НАКЛОНА
 * -------------------------------------------------------------------------
 * Разрешение iOS 13+, подписка на deviceorientation, калибровка нуля
 * (среднее CALIBRATION_SAMPLES событий в покое), смена ориентации экрана.
 * ========================================================================= */
import { G } from '../state.js';
import {
  CALIBRATION_KEY,
  CALIBRATION_MAX_AGE,
  CALIBRATION_SAMPLES,
  SENSOR_TIMEOUT,
  screenOrientationAngle,
  tiltAxisForAngle,
  writeStorage,
} from './axis.js';
import { releaseKind } from './held.js';
import { tilt } from './state.js';
import { clearHintTimer, syncControlUi } from './ui.js';

type PermissionRequest = () => Promise<'granted' | 'denied'>;

/** iOS Safari: датчики ориентации включаются только по запросу разрешения. */
export function orientationPermissionRequest(): PermissionRequest | null {
  if (typeof DeviceOrientationEvent === 'undefined') return null;
  const api: object = DeviceOrientationEvent;
  if (!('requestPermission' in api) || typeof api.requestPermission !== 'function') return null;
  const request = api.requestPermission;
  return () => Promise.resolve(request.call(api)).then((r) => (r === 'granted' ? 'granted' : 'denied'));
}

function saveCalibration(): void {
  writeStorage(CALIBRATION_KEY, JSON.stringify(tilt.calibration));
}

export async function requestTiltPermission(): Promise<boolean> {
  if (typeof DeviceOrientationEvent === 'undefined') return false;
  const request = orientationPermissionRequest();
  if (request) {
    try {
      const result = await request();
      return result === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}

/** Ожидающий результата калибровки: true — показания собраны, false — датчики молчат. */
let calibrationDone: ((ok: boolean) => void) | null = null;
let calibrationTimer: ReturnType<typeof setTimeout> | null = null;

function settleCalibration(ok: boolean): void {
  if (calibrationTimer) {
    clearTimeout(calibrationTimer);
    calibrationTimer = null;
  }
  const done = calibrationDone;
  calibrationDone = null;
  done?.(ok);
}

function finishCalibration(): void {
  const samples = tilt.calibrationSamples;
  if (!tilt.calibrating || samples.length < CALIBRATION_SAMPLES) return;
  const beta = samples.reduce((sum, s) => sum + s.beta, 0) / samples.length;
  const gamma = samples.reduce((sum, s) => sum + s.gamma, 0) / samples.length;
  tilt.calibration = {
    beta,
    gamma,
    calibratedAt: Date.now(),
    axis: tilt.axis,
    angle: tilt.orientationAngle,
  };
  tilt.calibrating = false;
  tilt.calibrationSamples = [];
  saveCalibration();
  if (tilt.calibrationAutoStop && !(G.started && !G.ended)) stopTilt();
  settleCalibration(true);
}

function beginCalibration(): void {
  tilt.calibration = null;
  tilt.calibrationSamples = [];
  tilt.calibrating = true;
}

/* Возвращает true, если ориентация экрана изменилась. При смене портрет ↔
 * ландшафт активная калибровка начинается заново: у новой оси своё
 * нейтральное положение, иначе руль сразу ушёл бы в сторону. */
export function updateTiltOrientation(): boolean {
  const angle = screenOrientationAngle();
  const axis = tiltAxisForAngle(angle);
  const changed = angle !== tilt.orientationAngle || axis !== tilt.axis;
  tilt.orientationAngle = angle;
  tilt.axis = axis;
  if (changed && tilt.active) {
    tilt.smoothed = 0;
    beginCalibration();
  }
  return changed;
}

function tiltHandler(e: DeviceOrientationEvent): void {
  if (e.beta == null && e.gamma == null) return;
  const beta = typeof e.beta === 'number' && Number.isFinite(e.beta) ? e.beta : 0;
  const gamma = typeof e.gamma === 'number' && Number.isFinite(e.gamma) ? e.gamma : 0;
  tilt.raw.beta = beta;
  tilt.raw.gamma = gamma;
  tilt.raw.alpha = typeof e.alpha === 'number' && Number.isFinite(e.alpha) ? e.alpha : 0;
  tilt.gotEvent = true;
  tilt.eventCount += 1;
  tilt.lastEventAt = performance.now();
  if (tilt.calibrating) {
    tilt.calibrationSamples.push({ beta, gamma });
    if (tilt.calibrationSamples.length >= CALIBRATION_SAMPLES) finishCalibration();
  }
}

/** Подписан ли tiltHandler на deviceorientation. */
let listening = false;

export function startTilt(): boolean {
  if (!tilt.available || listening) return tilt.active;
  updateTiltOrientation();
  listening = true;
  window.addEventListener('deviceorientation', tiltHandler, { passive: true });
  tilt.active = true;
  tilt.gotEvent = false;
  tilt.eventCount = 0;
  tilt.lastEventAt = 0;
  tilt.startedAt = performance.now();
  tilt.smoothed = 0;
  const calibrationFresh =
    tilt.calibration !== null &&
    tilt.calibration.axis === tilt.axis &&
    tilt.calibration.angle === tilt.orientationAngle &&
    Date.now() - tilt.calibration.calibratedAt < CALIBRATION_MAX_AGE;
  if (!calibrationFresh) {
    tilt.calibrationAutoStop = false;
    beginCalibration();
  }
  return true;
}

export function stopTilt(): void {
  if (listening) {
    window.removeEventListener('deviceorientation', tiltHandler);
    listening = false;
  }
  tilt.active = false;
  tilt.calibrating = false;
  tilt.calibrationSamples = [];
  tilt.smoothed = 0;
  settleCalibration(false);
  clearHintTimer();
  releaseKind('zone:');
  syncControlUi();
}

/**
 * Калибрует наклон от текущего положения. Промис — когда показания собраны
 * (true) или датчики молчали дольше timeoutMs (false). null — наклона нет.
 */
export function calibrateTilt(timeoutMs = 1600): Promise<boolean> | null {
  if (!tilt.available) return null;
  updateTiltOrientation();
  const wasActive = tilt.active;
  if (!wasActive) startTilt();
  tilt.calibrationAutoStop = !wasActive;
  settleCalibration(false);
  beginCalibration();
  return new Promise<boolean>((resolve) => {
    calibrationDone = resolve;
    calibrationTimer = setTimeout(() => {
      if (calibrationDone === resolve) settleCalibration(false);
    }, timeoutMs);
  });
}

export function probeTiltSensors(timeout = SENSOR_TIMEOUT): Promise<boolean> {
  if (!tilt.available) return Promise.resolve(false);
  if (!tilt.active) startTilt();
  const startedAt = performance.now();
  const hadEvents = tilt.eventCount > 0;
  return new Promise((resolve) => {
    const timer = window.setInterval(() => {
      const sawEvent = hadEvents || tilt.lastEventAt >= startedAt;
      const elapsed = performance.now() - startedAt;
      // Даём автокалибровке добрать первые события, чтобы при выходе
      // из настроек уже было сохранённое нейтральное положение.
      if (sawEvent && !tilt.calibrating) {
        window.clearInterval(timer);
        resolve(true);
      } else if (elapsed >= timeout) {
        window.clearInterval(timer);
        resolve(sawEvent);
      }
    }, 100);
  });
}

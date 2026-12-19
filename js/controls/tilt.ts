/* =========================================================================
 * УПРАВЛЕНИЕ: ДАТЧИК НАКЛОНА
 * -------------------------------------------------------------------------
 * Разрешение iOS 13+, подписка на deviceorientation, калибровка нуля
 * (среднее CALIBRATION_SAMPLES событий в покое), смена ориентации экрана.
 * ========================================================================= */
import { G } from '../state.js';
import {
  CALIBRATION_KEY, CALIBRATION_MAX_AGE, CALIBRATION_SAMPLES, SENSOR_TIMEOUT,
  screenOrientationAngle, tiltAxisForAngle, writeStorage
} from './axis.js';
import { clearHintTimer, syncControlUi } from './ui.js';
import { clearPointers } from './zones.js';

interface DeviceOrientationWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

function saveCalibration(): void {
  writeStorage(CALIBRATION_KEY, JSON.stringify(G.tiltCalibration));
}

export async function requestTiltPermission(): Promise<boolean> {
  const API = (window as unknown as { DeviceOrientationEvent?: DeviceOrientationWithPermission }).DeviceOrientationEvent;
  if (typeof API === 'undefined') return false;
  if (typeof API.requestPermission === 'function') {
    try {
      const result = await API.requestPermission();
      return result === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}

function finishCalibration(): void {
  const samples = G.tiltCalibrationSamples;
  if (!G.tiltCalibrationActive || samples.length < CALIBRATION_SAMPLES) return;
  const beta = samples.reduce((sum, s) => sum + s.beta, 0) / samples.length;
  const gamma = samples.reduce((sum, s) => sum + s.gamma, 0) / samples.length;
  G.tiltCalibration = {
    beta,
    gamma,
    calibratedAt: Date.now(),
    axis: G.tiltAxis,
    angle: G.tiltOrientationAngle
  };
  G.tiltCalibrationActive = false;
  G.tiltCalibrationSamples = [];
  saveCalibration();
  if (G.tiltCalibrationAutoStop && !(G.started && !G.ended)) stopTilt();
}

function beginCalibration(): void {
  G.tiltCalibration = {
    beta: 0,
    gamma: 0,
    calibratedAt: 0,
    axis: G.tiltAxis,
    angle: G.tiltOrientationAngle
  };
  G.tiltCalibrationSamples = [];
  G.tiltCalibrationActive = true;
}

/* Возвращает true, если ориентация экрана изменилась. При смене портрет ↔
 * ландшафт активная калибровка начинается заново: у новой оси своё
 * нейтральное положение, иначе руль сразу ушёл бы в сторону. */
export function updateTiltOrientation(): boolean {
  const angle = screenOrientationAngle();
  const axis = tiltAxisForAngle(angle);
  const changed = angle !== G.tiltOrientationAngle || axis !== G.tiltAxis;
  G.tiltOrientationAngle = angle;
  G.tiltAxis = axis;
  if (changed && G.tiltActive) {
    G.tiltSmoothed = 0;
    beginCalibration();
  }
  return changed;
}

export function tiltHandler(e: DeviceOrientationEvent): void {
  if (e.beta == null && e.gamma == null) return;
  const beta = typeof e.beta === 'number' && Number.isFinite(e.beta) ? e.beta : 0;
  const gamma = typeof e.gamma === 'number' && Number.isFinite(e.gamma) ? e.gamma : 0;
  G.tiltRaw.beta = beta;
  G.tiltRaw.gamma = gamma;
  G.tiltRaw.alpha = typeof e.alpha === 'number' && Number.isFinite(e.alpha) ? e.alpha : 0;
  G.tiltGotEvent = true;
  G.tiltEventCount += 1;
  G.tiltLastEventAt = performance.now();
  if (G.tiltCalibrationActive) {
    G.tiltCalibrationSamples.push({ beta, gamma });
    if (G.tiltCalibrationSamples.length >= CALIBRATION_SAMPLES) finishCalibration();
  }
}

export function startTilt(): boolean {
  if (!G.tiltAvailable || G.tiltHandler) return !!G.tiltActive;
  updateTiltOrientation();
  G.tiltHandler = tiltHandler;
  window.addEventListener('deviceorientation', G.tiltHandler, { passive: true });
  G.tiltActive = true;
  G.tiltGotEvent = false;
  G.tiltEventCount = 0;
  G.tiltLastEventAt = 0;
  G.tiltStartedAt = performance.now();
  G.tiltSmoothed = 0;
  const calibrationFresh = G.tiltCalibration.calibratedAt > 0
    && G.tiltCalibration.axis === G.tiltAxis
    && G.tiltCalibration.angle === G.tiltOrientationAngle
    && Date.now() - G.tiltCalibration.calibratedAt < CALIBRATION_MAX_AGE;
  if (!calibrationFresh) {
    G.tiltCalibrationAutoStop = false;
    beginCalibration();
  }
  return true;
}

export function stopTilt(): void {
  if (G.tiltHandler) {
    window.removeEventListener('deviceorientation', G.tiltHandler);
    G.tiltHandler = null;
  }
  G.tiltActive = false;
  G.tiltCalibrationActive = false;
  G.tiltCalibrationSamples = [];
  G.tiltSmoothed = 0;
  clearHintTimer();
  clearPointers();
  syncControlUi();
}

export function calibrateTilt(): boolean {
  if (!G.tiltAvailable) return false;
  updateTiltOrientation();
  const wasActive = G.tiltActive;
  if (!wasActive) startTilt();
  G.tiltCalibrationAutoStop = !wasActive;
  beginCalibration();
  return true;
}

export function probeTiltSensors(timeout = SENSOR_TIMEOUT): Promise<boolean> {
  if (!G.tiltAvailable) return Promise.resolve(false);
  if (!G.tiltActive) startTilt();
  const startedAt = performance.now();
  const hadEvents = G.tiltEventCount > 0;
  return new Promise(resolve => {
    const timer = window.setInterval(() => {
      const sawEvent = hadEvents || G.tiltLastEventAt >= startedAt;
      const elapsed = performance.now() - startedAt;
      // Даём автокалибровке добрать первые события, чтобы при выходе
      // из настроек уже было сохранённое нейтральное положение.
      if (sawEvent && !G.tiltCalibrationActive) {
        window.clearInterval(timer);
        resolve(true);
      } else if (elapsed >= timeout) {
        window.clearInterval(timer);
        resolve(sawEvent);
      }
    }, 100);
  });
}

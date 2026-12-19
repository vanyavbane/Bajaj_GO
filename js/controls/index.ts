/* =========================================================================
 * 15b. РЕЖИМ УПРАВЛЕНИЯ: КНОПКИ / АКСЕЛЕРОМЕТР
 *
 * Оба режима пишут в одни и те же G.keys.* — физика не меняется.
 * «Кнопки» — прежние .ctrl[data-key], свайп на #view и #btn-flash.
 * «Акселерометр» — наклон рулит, правая половина экрана — газ,
 * левая — тормоз, сигнал — отдельная кнопка #btn-flash-tilt.
 *
 *   axis.ts  — ось наклона, константы, хранилище
 *   dom.ts   — элементы экрана
 *   ui.ts    — видимость и подсказки
 *   zones.ts — тач-зоны газа и тормоза, кнопка сигнала
 *   tilt.ts  — датчик, калибровка, разрешение
 *   mode.ts  — смена режима, чувствительность, инверсия
 *   frame.ts — кадр
 * ========================================================================= */
import { G } from '../state.js';
import {
  CALIBRATION_KEY, INVERT_KEY, MODE_KEY, SENSITIVITY_KEY,
  readStorage, screenOrientationAngle, tiltAxisForAngle, writeStorage
} from './axis.js';
import { dom } from './dom.js';
import { updateTilt } from './frame.js';
import { setControlMode, setTiltInvert, setTiltSensitivity, startTiltSession } from './mode.js';
import { calibrateTilt, probeTiltSensors, stopTilt, updateTiltOrientation } from './tilt.js';
import { syncControlUi } from './ui.js';
import { bindZones } from './zones.js';

interface DeviceOrientationWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export function initControls(): void {
  const $ = G.$;
  dom.overlay = $('tilt-overlay');
  dom.zoneGas = $('tilt-zone-gas');
  dom.zoneBrake = $('tilt-zone-brake');
  dom.flashBtn = $('btn-flash-tilt');
  dom.controls = $('controls');
  dom.stick = document.getElementById('stick');

  /* ---------- Состояние и загрузка настроек ---------- */
  G.controlMode = 'buttons';
  G.stickSteer = 0;
  G.stickGas = false;
  G.stickBrake = false;
  G.stickHeld = false;
  G.tiltSensitivity = 1;
  G.tiltInvert = false;
  G.tiltCalibration = { beta: 0, gamma: 0, calibratedAt: 0, axis: '', angle: 0 };
  G.tiltRaw = { beta: 0, gamma: 0, alpha: 0 };
  G.tiltSmoothed = 0;
  G.tiltGotEvent = false;
  G.tiltEventCount = 0;
  G.tiltLastEventAt = 0;
  G.tiltActive = false;
  G.tiltStartedAt = 0;
  G.tiltCalibrationSamples = [];
  G.tiltCalibrationActive = false;
  G.tiltCalibrationAutoStop = false;
  G.tiltHandler = null;
  G.controlModeNotice = '';
  G.swipeActive = false;
  G.tiltOrientationAngle = screenOrientationAngle();
  G.tiltAxis = tiltAxisForAngle(G.tiltOrientationAngle);

  const DeviceOrientation = (window as unknown as { DeviceOrientationEvent?: DeviceOrientationWithPermission }).DeviceOrientationEvent;
  // На десктопе без тач-экрана датчиков ориентации обычно нет: карточка
  // акселерометра сразу недоступна, без запроса разрешения и ожидания событий.
  const touchCapable = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  G.tiltAvailable = touchCapable
    && typeof DeviceOrientation !== 'undefined'
    && ('ondeviceorientation' in window
      || typeof DeviceOrientation.requestPermission === 'function');

  const storedMode = readStorage(MODE_KEY);
  if (storedMode === 'tilt') {
    if (G.tiltAvailable) G.controlMode = 'tilt';
    else writeStorage(MODE_KEY, 'buttons');
  } else if (storedMode === 'stick') {
    G.controlMode = 'stick';
  } else if (!storedMode && touchCapable) {
    G.controlMode = 'stick';
  }

  const storedSensitivity = Number(readStorage(SENSITIVITY_KEY));
  if (Number.isFinite(storedSensitivity) && storedSensitivity > 0) {
    G.tiltSensitivity = G.clamp(storedSensitivity, 0.5, 2);
  }
  G.tiltInvert = readStorage(INVERT_KEY) === '1';

  const storedCalibration = readStorage(CALIBRATION_KEY);
  if (storedCalibration) {
    try {
      const parsed = JSON.parse(storedCalibration) as Record<string, unknown> | null;
      if (parsed && Number.isFinite(Number(parsed.gamma))) {
        G.tiltCalibration = {
          beta: Number(parsed.beta) || 0,
          gamma: Number(parsed.gamma) || 0,
          calibratedAt: Number(parsed.calibratedAt) || 0,
          // У старых сохранений axis нет: такую калибровку пересчитаем
          // автоматически при первом запуске наклона.
          axis: parsed.axis === 'beta' || parsed.axis === 'gamma' ? parsed.axis : '',
          angle: Number.isFinite(Number(parsed.angle)) ? Number(parsed.angle) : 0
        };
      }
    } catch {
      G.tiltCalibration = { beta: 0, gamma: 0, calibratedAt: 0, axis: '', angle: 0 };
    }
  }

  bindZones();
  // Смена портрет ↔ ландшафт: ось и калибровка пересчитываются на лету.
  const orientationHandler = () => { updateTiltOrientation(); };
  if (typeof screen !== 'undefined' && screen.orientation
    && typeof screen.orientation.addEventListener === 'function') {
    screen.orientation.addEventListener('change', orientationHandler);
  }
  window.addEventListener('orientationchange', orientationHandler);

  G.tiltHandler = null;
  G.stopTilt = stopTilt;
  G.startTiltSession = startTiltSession;
  G.setControlMode = setControlMode;
  G.probeTiltSensors = probeTiltSensors;
  G.calibrateTilt = calibrateTilt;
  G.setTiltSensitivity = setTiltSensitivity;
  G.setTiltInvert = setTiltInvert;
  G.updateTilt = updateTilt;
  G.syncControlUi = syncControlUi;

  syncControlUi();
}

/* =========================================================================
 * 15b. РЕЖИМ УПРАВЛЕНИЯ: КНОПКИ / АКСЕЛЕРОМЕТР
 *
 * Все режимы пишут в одни и те же G.keys.* через held.ts — физика не меняется.
 * «Кнопки» — прежние .ctrl[data-key], свайп на #view и #btn-flash.
 * «Акселерометр» — наклон рулит, правая половина экрана — газ,
 * левая — тормоз, сигнал — отдельная кнопка #btn-flash-tilt.
 *
 *   held.ts  — кто держит газ, тормоз и руль
 *   keyboard.ts — клавиатура
 *   touch.ts — экранные кнопки, стик, свайп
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
  CALIBRATION_KEY,
  INVERT_KEY,
  MODE_KEY,
  SENSITIVITY_KEY,
  readStorage,
  screenOrientationAngle,
  tiltAxisForAngle,
  writeStorage,
} from './axis.js';
import { orientationPermissionRequest, updateTiltOrientation } from './tilt.js';
import { syncControlUi } from './ui.js';
import { bindKeyboard } from './keyboard.js';
import { bindTouch } from './touch.js';
import { bindZones } from './zones.js';
import { clamp } from '../engine/math.js';
import { tilt } from './state.js';

export function initControls(): void {
  /* ---------- Состояние и загрузка настроек ---------- */
  G.controlMode = 'buttons';
  tilt.orientationAngle = screenOrientationAngle();
  tilt.axis = tiltAxisForAngle(tilt.orientationAngle);

  // На десктопе без тач-экрана датчиков ориентации обычно нет: карточка
  // акселерометра сразу недоступна, без запроса разрешения и ожидания событий.
  const touchCapable = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  tilt.available =
    touchCapable &&
    typeof DeviceOrientationEvent !== 'undefined' &&
    ('ondeviceorientation' in window || orientationPermissionRequest() != null);

  const storedMode = readStorage(MODE_KEY);
  if (storedMode === 'tilt') {
    if (tilt.available) G.controlMode = 'tilt';
    else writeStorage(MODE_KEY, 'buttons');
  } else if (storedMode === 'stick') {
    G.controlMode = 'stick';
  } else if (!storedMode && touchCapable) {
    G.controlMode = 'stick';
  }

  const storedSensitivity = Number(readStorage(SENSITIVITY_KEY));
  if (Number.isFinite(storedSensitivity) && storedSensitivity > 0) {
    tilt.sensitivity = clamp(storedSensitivity, 0.5, 2);
  }
  tilt.invert = readStorage(INVERT_KEY) === '1';

  const storedCalibration = readStorage(CALIBRATION_KEY);
  if (storedCalibration) {
    try {
      const parsed = JSON.parse(storedCalibration) as Record<string, unknown> | null;
      if (parsed && Number.isFinite(Number(parsed.gamma))) {
        tilt.calibration = {
          beta: Number(parsed.beta) || 0,
          gamma: Number(parsed.gamma) || 0,
          calibratedAt: Number(parsed.calibratedAt) || 0,
          // У старых сохранений axis нет: такую калибровку пересчитаем
          // автоматически при первом запуске наклона.
          axis: parsed.axis === 'beta' || parsed.axis === 'gamma' ? parsed.axis : '',
          angle: Number.isFinite(Number(parsed.angle)) ? Number(parsed.angle) : 0,
        };
      }
    } catch {
      tilt.calibration = { beta: 0, gamma: 0, calibratedAt: 0, axis: '', angle: 0 };
    }
  }

  bindKeyboard();
  bindTouch();
  bindZones();
  // Смена портрет ↔ ландшафт: ось и калибровка пересчитываются на лету.
  const orientationHandler = () => {
    updateTiltOrientation();
  };
  if (
    typeof screen !== 'undefined' &&
    screen.orientation &&
    typeof screen.orientation.addEventListener === 'function'
  ) {
    screen.orientation.addEventListener('change', orientationHandler);
  }
  window.addEventListener('orientationchange', orientationHandler);

  syncControlUi();
}

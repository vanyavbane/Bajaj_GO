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
 *   touch.ts — экранные кнопки, свайп
 *   stick.ts — джойстик (stickView.ts — его рисунок)
 *   wish.ts  — что в итоге хочет игрок: руль, газ, тормоз, автогаз
 *   help.ts  — подсказки под способ управления
 *   axis.ts  — ось наклона, константы, хранилище
 *   dom.ts   — элементы экрана
 *   ui.ts    — видимость и подсказки
 *   zones.ts — тач-зоны газа и тормоза, кнопка сигнала
 *   tilt.ts  — датчик, калибровка, разрешение
 *   mode.ts  — смена режима, чувствительность, инверсия
 *   frame.ts — кадр
 * ========================================================================= */

import { clamp } from '../engine/math.js';
import {
  STEER_NONLINEAR_DEFAULT,
  STEER_NONLINEAR_MAX,
  STEER_NONLINEAR_MIN,
  STEER_TUNING,
} from '../engine/ride/steer.js';
import { Calibration } from '../engine/save/schemas.js';
import { G } from '../state.js';
import { readSave } from '../storage.js';
import {
  AUTO_GAS_KEY,
  CALIBRATION_KEY,
  INVERT_KEY,
  MODE_KEY,
  readStorage,
  SENSITIVITY_KEY,
  STEER_NONLINEAR_KEY,
  screenOrientationAngle,
  tiltAxisForAngle,
  writeStorage,
} from './axis.js';
import { bindKeyboard } from './keyboard.js';
import { initHandedness } from './handedness.js';
import { assist, tilt } from './state.js';
import { orientationPermissionRequest, updateTiltOrientation } from './tilt.js';
import { bindTouch } from './touch.js';
import { syncControlUi } from './ui.js';
import { bindZones } from './zones.js';

export function initControls(): void {
  /* ---------- Состояние и загрузка настроек ---------- */
  initHandedness();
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

  const storedAutoGas = readStorage(AUTO_GAS_KEY);
  assist.autoGas = storedAutoGas === null ? touchCapable : storedAutoGas === '1';

  const storedNonlinear = Number(readStorage(STEER_NONLINEAR_KEY));
  const nonlinear =
    Number.isFinite(storedNonlinear) && storedNonlinear >= STEER_NONLINEAR_MIN
      ? Math.round(clamp(storedNonlinear, STEER_NONLINEAR_MIN, STEER_NONLINEAR_MAX) * 100) / 100
      : STEER_NONLINEAR_DEFAULT;
  assist.steerNonlinear = nonlinear;
  STEER_TUNING.nonlinearExp = nonlinear;

  const storedSensitivity = Number(readStorage(SENSITIVITY_KEY));
  if (Number.isFinite(storedSensitivity) && storedSensitivity > 0) {
    tilt.sensitivity = clamp(storedSensitivity, 0.5, 2);
  }
  tilt.invert = readStorage(INVERT_KEY) === '1';

  tilt.calibration = readSave(CALIBRATION_KEY, Calibration, null);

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

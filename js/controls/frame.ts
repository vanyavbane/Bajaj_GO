/* =========================================================================
 * УПРАВЛЕНИЕ: КАДР
 * -------------------------------------------------------------------------
 * Наклон → G.tiltSmoothed, сглаживание не зависит от частоты кадров.
 * Подсветка тач-зон, страховка смены ориентации, возврат на кнопки,
 * если датчики не ответили за SENSOR_TIMEOUT.
 * ========================================================================= */
import { G } from '../state.js';
import { SENSOR_TIMEOUT, TILT_FULL_ANGLE, normalizeTiltDelta, tiltAxisSign } from './axis.js';
import { dom } from './dom.js';
import { fallbackToButtons } from './mode.js';
import { updateTiltOrientation } from './tilt.js';
import { syncControlUi } from './ui.js';

let tiltLastNow = 0;

function updateZone(zone: HTMLElement, active: boolean): void {
  if (zone.classList.contains('active') !== active) zone.classList.toggle('active', active);
}

export function updateTilt(now: number): void {
  syncControlUi();
  if (G.controlMode !== 'tilt') {
    tiltLastNow = 0;
    return;
  }
  // Страховка, если браузер не прислал orientationchange.
  updateTiltOrientation();

  // Сглаживание не зависит от частоты кадров: на 60 и 120 Гц руль
  // доезжает до целевого угла за одинаковое время.
  const rawDt = tiltLastNow ? (now - tiltLastNow) / 1000 : 1 / 60;
  tiltLastNow = now;
  const dt = G.clamp(rawDt, 0, 0.05);
  const smooth = 1 - Math.exp(-dt * 12);

  const running = !!(G.started && !G.ended && !G.paused && !G.uiModal);
  if (!running) {
    G.tiltSmoothed = G.lerp(G.tiltSmoothed, 0, smooth);
    return;
  }

  if (!G.tiltActive) return;

  if (!G.tiltGotEvent) {
    if (now - G.tiltStartedAt > SENSOR_TIMEOUT) {
      fallbackToButtons('Датчики не отвечают. Переключено на кнопки.');
    }
    return;
  }

  if (G.tiltCalibrationActive && G.tiltCalibration.calibratedAt === 0) {
    G.tiltSmoothed = G.lerp(G.tiltSmoothed, 0, smooth);
  } else {
    const invert = G.tiltInvert ? -1 : 1;
    const axis = G.tiltAxis === 'beta' ? 'beta' : 'gamma';
    const rawAngle = axis === 'beta' ? G.tiltRaw.beta : G.tiltRaw.gamma;
    const zero = Number(G.tiltCalibration[axis]) || 0;
    // Без мёртвой зоны: даже небольшой наклон сразу даёт малый поворот.
    const delta = normalizeTiltDelta((rawAngle - zero) * tiltAxisSign(G.tiltOrientationAngle));
    const target = G.clamp(
      (delta / TILT_FULL_ANGLE) * G.tiltSensitivity * invert,
      -1,
      1
    );
    G.tiltSmoothed = G.lerp(G.tiltSmoothed, target, smooth);
  }

  // В наклоне руление идёт аналоговым G.tiltSmoothed; клавиши не трогаем,
  // пока активен свайп, и гасим остатки после него.
  if (!G.swipeActive) {
    G.keys.left = false;
    G.keys.right = false;
  }

  updateZone(dom.zoneGas, !!G.keys.gas);
  updateZone(dom.zoneBrake, !!G.keys.brake);
}

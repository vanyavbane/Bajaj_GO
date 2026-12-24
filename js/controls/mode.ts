/* =========================================================================
 * УПРАВЛЕНИЕ: РЕЖИМ
 * -------------------------------------------------------------------------
 * Кнопки, стик или наклон. Наклон включается только с датчиками и
 * разрешением; если датчики молчат — возврат на кнопки с сообщением.
 * ========================================================================= */
import { G } from '../state.js';
import { AUTO_GAS_KEY, type ControlMode, INVERT_KEY, MODE_KEY, SENSITIVITY_KEY, writeStorage } from './axis.js';
import { requestTiltPermission, startTilt, stopTilt } from './tilt.js';
import { resetTiltHints, syncControlUi } from './ui.js';
import { clearTiltKeys } from './zones.js';
import { refreshScreen } from '../ui/screen.js';
import { showEcoToast } from '../economy/overlay.js';
import { clamp } from '../engine/math.js';
import { releaseStick } from './held.js';
import { assist, setControlNotice, tilt } from './state.js';

export interface ControlModeResult {
  ok: boolean;
  message?: string;
}

function persistMode(): void {
  writeStorage(MODE_KEY, G.controlMode);
}

export function fallbackToButtons(message: string): void {
  G.controlMode = 'buttons';
  persistMode();
  stopTilt();
  clearTiltKeys();
  setControlNotice(message);
  showEcoToast(message, true);
  syncControlUi();
  refreshScreen();
}

function leaveTilt(next: ControlMode): ControlModeResult {
  G.controlMode = next;
  persistMode();
  stopTilt();
  clearTiltKeys();
  releaseStick();
  setControlNotice('');
  syncControlUi();
  return { ok: true };
}

export async function setControlMode(mode: string): Promise<ControlModeResult> {
  if (mode === 'stick') return leaveTilt('stick');
  if (mode !== 'tilt') return leaveTilt('buttons');

  if (!tilt.available) {
    return { ok: false, message: 'Акселерометр недоступен на этом устройстве. Используйте кнопки.' };
  }

  const granted = await requestTiltPermission();
  if (!granted) {
    return { ok: false, message: 'Доступ к датчикам отклонён. Остаёмся на кнопках.' };
  }

  releaseStick();
  G.controlMode = 'tilt';
  setControlNotice('');
  persistMode();
  startTilt();
  resetTiltHints();
  syncControlUi();
  return { ok: true };
}

export function startTiltSession(): void {
  if (G.controlMode !== 'tilt') return;
  if (tilt.active) {
    resetTiltHints();
    return;
  }
  requestTiltPermission().then((granted) => {
    if (!granted) {
      fallbackToButtons('Доступ к датчикам отклонён. Остаёмся на кнопках.');
      return;
    }
    if (G.controlMode !== 'tilt') return;
    startTilt();
    resetTiltHints();
  });
}

export function setTiltSensitivity(value: number | string): void {
  tilt.sensitivity = clamp(Number(value) || 1, 0.5, 2);
  writeStorage(SENSITIVITY_KEY, String(tilt.sensitivity));
}

export function setTiltInvert(value: boolean): void {
  tilt.invert = !!value;
  writeStorage(INVERT_KEY, tilt.invert ? '1' : '0');
}

export function setAutoGas(value: boolean): void {
  assist.autoGas = !!value;
  writeStorage(AUTO_GAS_KEY, assist.autoGas ? '1' : '0');
  syncControlUi();
}

/* =========================================================================
 * УПРАВЛЕНИЕ: РЕЖИМ
 * -------------------------------------------------------------------------
 * Кнопки, стик или наклон. Наклон включается только с датчиками и
 * разрешением; если датчики молчат — возврат на кнопки с сообщением.
 * ========================================================================= */
import { G } from '../state.js';
import { type ControlMode, INVERT_KEY, MODE_KEY, SENSITIVITY_KEY, writeStorage } from './axis.js';
import { requestTiltPermission, startTilt, stopTilt } from './tilt.js';
import { resetTiltHints, syncControlUi } from './ui.js';
import { clearTiltKeys } from './zones.js';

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
  G.controlModeNotice = message;
  if (G.showEcoToast) G.showEcoToast(message, true);
  syncControlUi();
  if (G.currentScreen === 'settings' && G.renderSettings) {
    G.renderSettings('controls', G.paused ? 'pause' : 'menu');
  }
}

function leaveTilt(next: ControlMode): ControlModeResult {
  G.controlMode = next;
  persistMode();
  stopTilt();
  clearTiltKeys();
  if (G.releaseStick) G.releaseStick();
  G.controlModeNotice = '';
  syncControlUi();
  return { ok: true };
}

export async function setControlMode(mode: string): Promise<ControlModeResult> {
  if (mode === 'stick') return leaveTilt('stick');
  if (mode !== 'tilt') return leaveTilt('buttons');

  if (!G.tiltAvailable) {
    return { ok: false, message: 'Акселерометр недоступен на этом устройстве. Используйте кнопки.' };
  }

  const granted = await requestTiltPermission();
  if (!granted) {
    return { ok: false, message: 'Доступ к датчикам отклонён. Остаёмся на кнопках.' };
  }

  if (G.releaseStick) G.releaseStick();
  G.controlMode = 'tilt';
  G.controlModeNotice = '';
  persistMode();
  startTilt();
  resetTiltHints();
  syncControlUi();
  return { ok: true };
}

export function startTiltSession(): void {
  if (G.controlMode !== 'tilt') return;
  if (G.tiltActive) {
    resetTiltHints();
    return;
  }
  requestTiltPermission().then(granted => {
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
  G.tiltSensitivity = G.clamp(Number(value) || 1, 0.5, 2);
  writeStorage(SENSITIVITY_KEY, String(G.tiltSensitivity));
}

export function setTiltInvert(value: boolean): void {
  G.tiltInvert = !!value;
  writeStorage(INVERT_KEY, G.tiltInvert ? '1' : '0');
}

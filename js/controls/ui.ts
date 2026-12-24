/* =========================================================================
 * УПРАВЛЕНИЕ: ВИДИМОСТЬ И ПОДСКАЗКИ
 * -------------------------------------------------------------------------
 * Что видно на экране в каком режиме: оверлей наклона, кнопки, стик,
 * кнопка сигнала. Подсказки на тач-зонах гаснут через HINT_TIMEOUT.
 * ========================================================================= */
import { G } from '../state.js';
import { HINT_TIMEOUT } from './axis.js';
import { dom } from './dom.js';
import { releaseStick } from './held.js';
import { assist, stick } from './state.js';

let hintTimer = 0;
let lastOverlayVisible: boolean | null = null;

/** Гасит таймер подсказок: режим наклона выключен. */
export function clearHintTimer(): void {
  if (hintTimer) {
    window.clearTimeout(hintTimer);
    hintTimer = 0;
  }
}

export function resetTiltHints(): void {
  dom.zoneGas.classList.remove('hint-hidden');
  dom.zoneBrake.classList.remove('hint-hidden');
  if (hintTimer) window.clearTimeout(hintTimer);
  hintTimer = window.setTimeout(hideTiltHints, HINT_TIMEOUT);
}

export function hideTiltHints(): void {
  dom.zoneGas.classList.add('hint-hidden');
  dom.zoneBrake.classList.add('hint-hidden');
  if (hintTimer) {
    window.clearTimeout(hintTimer);
    hintTimer = 0;
  }
}

export function syncControlUi(): void {
  const inRun = !!(G.started && !G.ended && !G.paused && !G.uiModal);
  const tiltVisible = G.controlMode === 'tilt' && inRun;
  const stickVisible = G.controlMode === 'stick' && inRun;
  if (dom.overlay.hidden !== !tiltVisible) dom.overlay.hidden = !tiltVisible;
  if (dom.stick.hidden === stickVisible) dom.stick.hidden = !stickVisible;
  dom.stick.classList.toggle('auto-gas', assist.autoGas);
  dom.controls.classList.toggle('stick-mode', G.controlMode === 'stick');
  dom.controls.classList.toggle('auto-gas', assist.autoGas);
  if (!stickVisible && stick.held) releaseStick();
  if (G.controlMode === 'tilt') {
    if (!dom.controls.hidden) dom.controls.hidden = true;
    dom.flashBtn.hidden = !tiltVisible;
  } else {
    dom.flashBtn.hidden = true;
    if (inRun) dom.controls.hidden = false;
  }
  if (tiltVisible) {
    if (lastOverlayVisible !== true) resetTiltHints();
    lastOverlayVisible = true;
  } else {
    lastOverlayVisible = false;
  }
}

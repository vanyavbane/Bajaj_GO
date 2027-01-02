/* =========================================================================
 * УПРАВЛЕНИЕ: ВИДИМОСТЬ И ПОДСКАЗКИ
 * -------------------------------------------------------------------------
 * Что видно на экране в каком режиме: оверлей наклона, кнопки, стик,
 * кнопка сигнала. Подсказки на тач-зонах гаснут через HINT_TIMEOUT.
 * ========================================================================= */
import { selectedBike } from '../catalog.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { isRiding } from '../riding.js';
import { G } from '../state.js';
import { HINT_TIMEOUT } from './axis.js';
import { dom } from './dom.js';
import { releaseStick } from './held.js';
import { startHelp } from './help.js';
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

/** Подсказка старта под нынешний способ управления. */
export function showStartHelp(): void {
  G.$('hint-sub').textContent = startHelp();
}

export function syncControlUi(): void {
  const inRun = isRiding();
  const tiltVisible = G.controlMode === 'tilt' && inRun;
  const stickVisible = G.controlMode === 'stick' && inRun;
  if (dom.overlay.hidden !== !tiltVisible) dom.overlay.hidden = !tiltVisible;
  if (dom.stick.hidden === stickVisible) dom.stick.hidden = !stickVisible;
  for (const el of [dom.stick, dom.controls, dom.overlay]) el.classList.toggle('auto-gas', assist.autoGas);
  dom.controls.classList.toggle('stick-mode', G.controlMode === 'stick');
  if (!stickVisible && stick.held) releaseStick();
  const walker = isWalkerBike(selectedBike());
  const controlsVisible = inRun && !tiltVisible;
  if (dom.controls.hidden === controlsVisible) dom.controls.hidden = !controlsVisible;
  dom.controlsFlashBtn.hidden = walker;
  dom.flashBtn.hidden = !tiltVisible || walker;
  for (const el of document.querySelectorAll<HTMLElement>('[data-walker-hide]')) {
    if (el.hidden !== walker) el.hidden = walker;
  }
  if (tiltVisible) {
    if (lastOverlayVisible !== true) resetTiltHints();
    lastOverlayVisible = true;
  } else {
    lastOverlayVisible = false;
  }
}

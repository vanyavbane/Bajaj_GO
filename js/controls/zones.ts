/* =========================================================================
 * УПРАВЛЕНИЕ: ТАЧ-ЗОНЫ И СИГНАЛ
 * -------------------------------------------------------------------------
 * В режиме наклона правая половина экрана — газ, левая — тормоз.
 * Несколько пальцев: зона отпускается, когда её не держит ни один.
 * ========================================================================= */

import { triggerHighBeam } from '../highbeam.js';
import { isRiding } from '../riding.js';
import { G } from '../state.js';
import { dom } from './dom.js';
import { getHandedness } from './handedness.js';
import { hold, release, releaseAll } from './held.js';
import { hideTiltHints } from './ui.js';

/** Наклон выключен: отпустить всё и погасить подсветку зон. */
export function clearTiltKeys(): void {
  releaseAll();
  dom.zoneGas.classList.remove('active');
  dom.zoneBrake.classList.remove('active');
}

function canTiltDrive(): boolean {
  return G.controlMode === 'tilt' && isRiding();
}

function interactiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return !!target.closest('#btn-flash-tilt, #btn-camera-tilt, #btn-pause, #btn-camera, .ds-button, .ds-icon-button');
}

function pointerDown(e: PointerEvent): void {
  if (!canTiltDrive()) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (interactiveTarget(e.target)) return;
  const isRightHalf = e.clientX > window.innerWidth / 2;
  const gasOnRight = getHandedness() === 'right';
  hold(`zone:${e.pointerId}`, isRightHalf === gasOnRight ? 'gas' : 'brake');
  hideTiltHints();
}

function pointerEnd(e: PointerEvent): void {
  release(`zone:${e.pointerId}`);
}

/** Слушатели касаний и кнопки сигнала. */
export function bindZones(): void {
  window.addEventListener('pointerdown', pointerDown, { passive: true });
  window.addEventListener('pointerup', pointerEnd, { passive: true });
  window.addEventListener('pointercancel', pointerEnd, { passive: true });

  dom.flashBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    triggerHighBeam();
    dom.flashBtn.classList.add('on');
    window.setTimeout(() => dom.flashBtn.classList.remove('on'), 140);
  });
}

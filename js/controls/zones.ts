/* =========================================================================
 * УПРАВЛЕНИЕ: ТАЧ-ЗОНЫ И СИГНАЛ
 * -------------------------------------------------------------------------
 * В режиме наклона правая половина экрана — газ, левая — тормоз.
 * Несколько пальцев: зона отпускается, когда её не держит ни один.
 * ========================================================================= */
import { G } from '../state.js';
import { dom } from './dom.js';
import { hideTiltHints } from './ui.js';
import { triggerHighBeam } from '../highbeam.js';

type TiltZone = 'gas' | 'brake';

/** Палец → зона ('gas' | 'brake'). */
const activePointers = new Map<number, TiltZone>();

/** Отпустить все пальцы: режим наклона выключен. */
export function clearPointers(): void {
  activePointers.clear();
}

export function clearTiltKeys(): void {
  G.keys.gas = false;
  G.keys.brake = false;
  G.keys.left = false;
  G.keys.right = false;
  activePointers.clear();
  dom.zoneGas.classList.remove('active');
  dom.zoneBrake.classList.remove('active');
}

function canTiltDrive(): boolean {
  return G.controlMode === 'tilt' && G.started && !G.ended && !G.paused && !G.uiModal;
}

function interactiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return !!target.closest('#btn-flash-tilt, #btn-camera-tilt, #btn-pause, #btn-camera, .ds-button, .ds-icon-button');
}

function releasePointer(e: PointerEvent): void {
  const zone = activePointers.get(e.pointerId);
  if (!zone) return;
  activePointers.delete(e.pointerId);
  let stillHeld = false;
  for (const held of activePointers.values()) {
    if (held === zone) {
      stillHeld = true;
      break;
    }
  }
  if (!stillHeld) G.keys[zone] = false;
}

function pointerDown(e: PointerEvent): void {
  if (!canTiltDrive()) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (interactiveTarget(e.target)) return;
  const zone: TiltZone = e.clientX > window.innerWidth / 2 ? 'gas' : 'brake';
  activePointers.set(e.pointerId, zone);
  G.keys[zone] = true;
  hideTiltHints();
}

function pointerEnd(e: PointerEvent): void {
  releasePointer(e);
}

/** Слушатели касаний и кнопки сигнала. */
export function bindZones(): void {
  window.addEventListener('pointerdown', pointerDown, { passive: true });
  window.addEventListener('pointerup', pointerEnd, { passive: true });
  window.addEventListener('pointercancel', pointerEnd, { passive: true });
  window.addEventListener('blur', () => {
    activePointers.clear();
    if (G.controlMode === 'tilt') {
      G.keys.gas = false;
      G.keys.brake = false;
    }
  });

  dom.flashBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    triggerHighBeam();
    dom.flashBtn.classList.add('on');
    window.setTimeout(() => dom.flashBtn.classList.remove('on'), 140);
  });
}

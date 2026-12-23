/* =========================================================================
 * УПРАВЛЕНИЕ: ЭКРАННЫЕ КНОПКИ, СТИК И СВАЙП
 * -------------------------------------------------------------------------
 * Кнопки .ctrl держат газ, тормоз и руль, пока на них палец. Стик рулит
 * плавно. Свайп по экрану (кроме режима стика) — руль влево или вправо.
 * ========================================================================= */
import { toggleCameraMode } from '../camera/follow.js';
import { togglePause } from '../economy/pause.js';
import { mapStickInput, STICK_ORIGIN_Y } from '../engine/ride/stick.js';
import { triggerHighBeam } from '../highbeam.js';
import type { DriveKey } from '../shortcuts.js';
import { G } from '../state.js';
import { hold, release, releaseAll, releaseStick } from './held.js';
import { placeStickKnob, stick } from './state.js';

/** Сдвиг пальца, с которого свайп рулит, пиксели. */
const SWIPE_FROM_PX = 36;

const $ = G.$;

function isDriveKey(value: string | undefined): value is DriveKey {
  return value === 'left' || value === 'right' || value === 'gas' || value === 'brake';
}

function canDrive(): boolean {
  return G.started && !G.ended && !G.paused && !G.uiModal;
}

/** Палец остаётся за элементом, даже если съехал с него. */
function capture(el: Element, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    /* жест уже закончился */
  }
}

function bindDriveButtons(): void {
  for (const btn of document.querySelectorAll<HTMLElement>('.ctrl[data-key]')) {
    const { key } = btn.dataset;
    if (!isDriveKey(key)) continue;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      capture(btn, e.pointerId);
      hold(`btn:${e.pointerId}`, key);
      btn.classList.add('on');
    });
    const up = (e: PointerEvent): void => {
      e.preventDefault();
      release(`btn:${e.pointerId}`);
      btn.classList.remove('on');
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
  }
}

function bindActionButtons(): void {
  $('btn-pause').addEventListener('click', (e) => {
    e.preventDefault();
    if (!G.uiModal) togglePause();
  });
  const onPress = (id: string, action: () => void): void =>
    $(id).addEventListener('pointerdown', (e) => {
      e.preventDefault();
      action();
    });
  onPress('btn-flash', triggerHighBeam);
  onPress('btn-camera', toggleCameraMode);
  onPress('btn-camera-tilt', toggleCameraMode);
}

function moveStick(base: HTMLElement, e: PointerEvent): void {
  const rect = base.getBoundingClientRect();
  const dx = e.clientX - (rect.left + rect.width * 0.5);
  const dy = e.clientY - (rect.top + rect.height * STICK_ORIGIN_Y);
  const mapped = mapStickInput(dx, dy);
  placeStickKnob(mapped.knobX, mapped.knobY);
  stick.steer = mapped.steer;
  stick.throttle = mapped.throttle;
  if (mapped.drive === 'gas') hold('stick', 'gas');
  else release('stick');
}

function bindStick(): void {
  const base = $('stick-base');
  base.addEventListener('pointerdown', (e) => {
    if (G.controlMode !== 'stick' || !canDrive()) return;
    e.preventDefault();
    stick.pointerId = e.pointerId;
    stick.held = true;
    capture(base, e.pointerId);
    moveStick(base, e);
  });
  base.addEventListener('pointermove', (e) => {
    if (e.pointerId === stick.pointerId) moveStick(base, e);
  });
  const end = (e: PointerEvent): void => {
    if (e.pointerId === stick.pointerId) releaseStick();
  };
  base.addEventListener('pointerup', end);
  base.addEventListener('pointercancel', end);
}

let swipeId: number | null = null;
let swipeX = 0;

function steerSwipe(dir: 'left' | 'right' | null): void {
  if (dir) hold('swipe', dir);
  else release('swipe');
  stick.swipeActive = dir !== null;
}

function endSwipe(): void {
  swipeId = null;
  steerSwipe(null);
}

function bindSwipe(): void {
  const view = $('view');
  view.addEventListener('pointerdown', (e) => {
    if (G.controlMode === 'stick' || !canDrive()) return;
    if (e.target instanceof Element && e.target.closest('#controls, #btn-pause')) return;
    swipeId = e.pointerId;
    swipeX = e.clientX;
    capture(view, e.pointerId);
  });
  view.addEventListener('pointermove', (e) => {
    if (e.pointerId !== swipeId) return;
    const dx = e.clientX - swipeX;
    steerSwipe(dx > SWIPE_FROM_PX ? 'right' : dx < -SWIPE_FROM_PX ? 'left' : null);
  });
  const end = (e: PointerEvent): void => {
    if (e.pointerId === swipeId) endSwipe();
  };
  view.addEventListener('pointerup', end);
  view.addEventListener('pointercancel', end);
}

/** Окно потеряло фокус: события отпускания могут не прийти. */
function dropAll(): void {
  endSwipe();
  releaseAll();
  for (const btn of document.querySelectorAll('.ctrl.on')) btn.classList.remove('on');
}

export function bindTouch(): void {
  bindDriveButtons();
  bindActionButtons();
  bindStick();
  bindSwipe();
  addEventListener('blur', dropAll);
}

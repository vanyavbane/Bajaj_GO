/* =========================================================================
 * УПРАВЛЕНИЕ: ЭКРАННЫЕ КНОПКИ И СВАЙП
 * -------------------------------------------------------------------------
 * Кнопки .ctrl держат газ, тормоз и руль, пока на них палец. Свайп по дороге
 * рулит в режимах без джойстика. Джойстик — stick.ts.
 * ========================================================================= */
import { toggleCameraMode } from '../camera/follow.js';
import { togglePause } from '../economy/pause.js';
import { buzz } from '../haptics.js';
import { triggerHighBeam } from '../highbeam.js';
import { isRiding } from '../riding.js';
import type { DriveKey } from '../shortcuts.js';
import { G } from '../state.js';
import { hold, release, releaseAll } from './held.js';
import { capture } from './pointer.js';
import { stick } from './state.js';
import { bindStick } from './stick.js';

/** Сдвиг пальца, с которого свайп рулит, пиксели. */
const SWIPE_FROM_PX = 36;

const $ = G.$;

function isDriveKey(value: string | undefined): value is DriveKey {
  return value === 'left' || value === 'right' || value === 'gas' || value === 'brake';
}

const driveBtnPointers: Set<number>[] = [];

function bindDriveButtons(): void {
  for (const btn of document.querySelectorAll<HTMLElement>('.ctrl[data-key]')) {
    const { key } = btn.dataset;
    if (!isDriveKey(key)) continue;
    const activePointers = new Set<number>();
    driveBtnPointers.push(activePointers);
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      capture(btn, e.pointerId);
      activePointers.add(e.pointerId);
      hold(`btn:${e.pointerId}`, key);
      btn.classList.add('on');
      if (key === 'brake') buzz(8);
    });
    const up = (e: PointerEvent): void => {
      e.preventDefault();
      activePointers.delete(e.pointerId);
      release(`btn:${e.pointerId}`);
      if (activePointers.size === 0) btn.classList.remove('on');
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
  const onPress = (id: string, action: () => void, buzzMs = 0): void =>
    $(id).addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (G.uiModal) return;
      if (buzzMs > 0) buzz(buzzMs);
      action();
    });
  onPress('btn-flash', triggerHighBeam, 12);
  onPress('btn-camera', toggleCameraMode);
  onPress('btn-camera-tilt', toggleCameraMode);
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
    if (G.controlMode === 'stick' || !isRiding()) return;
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
  for (const set of driveBtnPointers) set.clear();
  for (const btn of document.querySelectorAll('.ctrl.on')) btn.classList.remove('on');
}

export function bindTouch(): void {
  bindDriveButtons();
  bindActionButtons();
  bindStick();
  bindSwipe();
  addEventListener('blur', dropAll);
}

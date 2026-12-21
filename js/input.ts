import { G } from './state.js';
import { DRIVE_KEYS, isCameraKey, isCameraLetter, isHighBeamKey, isPauseKey } from './shortcuts.js';
import type { DriveKey } from './shortcuts.js';
import { leaveBikeCustomization } from './ui/customizeBike.js';
import { leaveSettings } from './ui/settings/chrome.js';
import { closeOverlayToGame } from './economy/overlay.js';
import { togglePause } from './economy/pause.js';
import { renderMainMenu } from './ui/mainMenu.js';
import { startGame } from './ui/run.js';
import { triggerHighBeam } from './highbeam.js';
import { toggleCameraMode } from './camera/follow.js';
import { leaveCameraSettings } from './camera/settings.js';
import { stick } from './controls/state.js';

function isDriveKey(value: string | undefined): value is DriveKey {
  return value === 'left' || value === 'right' || value === 'gas' || value === 'brake';
}

const STICK_RADIUS = 46;
/** Палец на джойстике; null — джойстик отпущен. */
let stickPointer: number | null = null;

function placeKnob(x: number, y: number): void {
  G.$('stick-knob').style.transform = `translate(${x}px, ${y}px)`;
}

/** Отпустить джойстик: руль в центр, газ и тормоз сняты. */
export function releaseStick(): void {
  stickPointer = null;
  stick.steer = 0;
  stick.gas = false;
  stick.brake = false;
  stick.held = false;
  placeKnob(0, 0);
}

export function initInput(): void {
  const $ = G.$;

  /* =========================================================================
   * 15. ОБРАБОТКА ВВОДА (КЛАВИАТУРА И ЭКРАННЫЕ КНОПКИ)
   * ========================================================================= */
  function handleKey(e: KeyboardEvent, isDown: boolean): void {
    const k = e.key.toLowerCase();

    if (isDown) {
      if (G.currentScreen === 'camsettings') {
        if (e.key === 'Escape') {
          e.preventDefault();
          leaveCameraSettings();
          return;
        }
        if (isCameraLetter(e)) {
          e.preventDefault();
          return;
        }
      }

      if (G.currentScreen === 'settings') {
        if (e.key === 'Escape') {
          e.preventDefault();
          leaveSettings();
          return;
        }
      }

      if (isPauseKey(e)) {
        if (G.uiModal) {
          if (G.modalKind === 'exit') {
            e.preventDefault();
            closeOverlayToGame();
          }
          return;
        }
        if (G.started && !G.ended) {
          e.preventDefault();
          togglePause();
          return;
        }
      }

      if (G.currentScreen === 'crash') {
        if (e.key === 'Enter') {
          e.preventDefault();
          startGame();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          renderMainMenu();
          return;
        }
      } else if (G.currentScreen === 'shop') {
        if (e.key === 'Escape') {
          e.preventDefault();
          renderMainMenu();
          return;
        }
      } else if (G.currentScreen === 'customize') {
        if (e.key === 'Escape') {
          e.preventDefault();
          leaveBikeCustomization();
          return;
        }
      } else if (G.currentScreen === 'seasonPass') {
        if (e.key === 'Escape') {
          e.preventDefault();
          renderMainMenu();
          return;
        }
      }

      const driving = G.started && !G.ended && !G.paused && !G.uiModal;
      if (driving && isHighBeamKey(e)) {
        triggerHighBeam();
        e.preventDefault();
        return;
      }
      const cameraOpen =
        !G.paused &&
        !G.uiModal &&
        !G.ended &&
        G.currentScreen !== 'shop' &&
        G.currentScreen !== 'customize' &&
        G.currentScreen !== 'camsettings' &&
        G.currentScreen !== 'settings';
      if (cameraOpen && isCameraKey(e)) {
        toggleCameraMode();
        e.preventDefault();
        return;
      }
    }

    const mapped = DRIVE_KEYS[k];
    if (mapped) {
      const driving = G.started && !G.ended && !G.paused && !G.uiModal;
      if (isDown && !driving) {
        e.preventDefault();
        return;
      }
      G.keys[mapped] = isDown;
      e.preventDefault();
    }
  }
  addEventListener('keydown', (e) => handleKey(e, true));
  addEventListener('keyup', (e) => handleKey(e, false));
  addEventListener('blur', () => {
    G.keys.left = false;
    G.keys.right = false;
    G.keys.gas = false;
    G.keys.brake = false;
  });

  document.querySelectorAll('.ctrl[data-key]').forEach((btn) => {
    if (!(btn instanceof HTMLElement)) return;
    const k = btn.dataset.key;
    if (!isDriveKey(k)) return;
    const down = (e: PointerEvent) => {
      e.preventDefault();
      try {
        if (e.pointerId != null) btn.setPointerCapture(e.pointerId);
      } catch {
        /* указатель уже отпущен */
      }
      G.keys[k] = true;
      btn.classList.add('on');
    };
    const up = (e: PointerEvent) => {
      e.preventDefault();
      G.keys[k] = false;
      btn.classList.remove('on');
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
  });
  $('btn-flash').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    triggerHighBeam();
  });
  $('btn-camera').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    toggleCameraMode();
  });
  $('btn-camera-tilt').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    toggleCameraMode();
  });

  const stickBase = $('stick-base');
  stick.steer = 0;
  stick.gas = false;
  stick.brake = false;
  stick.held = false;
  function applyStick(e: PointerEvent): void {
    const rect = stickBase.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width * 0.5);
    const dy = e.clientY - (rect.top + rect.height * 0.5);
    const mag = Math.hypot(dx, dy) || 1;
    const scale = Math.min(1, STICK_RADIUS / mag);
    const kx = dx * scale;
    const ky = dy * scale;
    placeKnob(kx, ky);
    const nx = kx / STICK_RADIUS;
    const ny = ky / STICK_RADIUS;
    stick.steer = Math.abs(nx) < 0.12 ? 0 : Math.max(-1, Math.min(1, nx));
    stick.gas = ny < -0.42;
    stick.brake = ny > 0.42;
  }
  if (stickBase instanceof HTMLElement) {
    stickBase.addEventListener('pointerdown', (e) => {
      if (G.controlMode !== 'stick') return;
      if (!G.started || G.ended || G.paused || G.uiModal) return;
      e.preventDefault();
      stickPointer = e.pointerId;
      stick.held = true;
      try {
        stickBase.setPointerCapture(e.pointerId);
      } catch {
        /* жест уже закончился */
      }
      applyStick(e);
    });
    stickBase.addEventListener('pointermove', (e) => {
      if (e.pointerId !== stickPointer) return;
      applyStick(e);
    });
    const endStick = (e: PointerEvent) => {
      if (e.pointerId === stickPointer) releaseStick();
    };
    stickBase.addEventListener('pointerup', endStick);
    stickBase.addEventListener('pointercancel', endStick);
  }

  const view = $('view');
  let swipeId: number | null = null;
  let swipeX = 0;
  let swipeSteer: 'left' | 'right' | null = null;
  function clearSwipe(): void {
    if (swipeSteer === 'left' || swipeSteer === 'right') {
      const held = document.querySelector(`.ctrl[data-key="${swipeSteer}"]`);
      if (!(held instanceof HTMLElement) || !held.classList.contains('on')) G.keys[swipeSteer] = false;
    }
    swipeSteer = null;
    swipeId = null;
    stick.swipeActive = false;
  }
  view.addEventListener('pointerdown', (e) => {
    if (G.controlMode === 'stick') return;
    if (!G.started || G.ended || G.paused || G.uiModal) return;
    if (e.target instanceof Element && e.target.closest('#controls, #btn-pause')) return;
    swipeId = e.pointerId;
    swipeX = e.clientX;
    try {
      view.setPointerCapture(e.pointerId);
    } catch {
      /* жест уже закончился */
    }
  });
  view.addEventListener('pointermove', (e) => {
    if (e.pointerId !== swipeId) return;
    const dx = e.clientX - swipeX;
    const next: 'left' | 'right' | null = dx > 36 ? 'right' : dx < -36 ? 'left' : null;
    if (next === swipeSteer) return;
    if (swipeSteer) {
      const held = document.querySelector(`.ctrl[data-key="${swipeSteer}"]`);
      if (!(held instanceof HTMLElement) || !held.classList.contains('on')) G.keys[swipeSteer] = false;
    }
    swipeSteer = next;
    stick.swipeActive = next !== null;
    if (next) G.keys[next] = true;
  });
  view.addEventListener('pointerup', (e) => {
    if (e.pointerId === swipeId) clearSwipe();
  });
  view.addEventListener('pointercancel', (e) => {
    if (e.pointerId === swipeId) clearSwipe();
  });
}

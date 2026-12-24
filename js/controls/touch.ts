/* =========================================================================
 * УПРАВЛЕНИЕ: ЭКРАННЫЕ КНОПКИ, УМНЫЙ ПЛАВАЮЩИЙ СТИК И СВАЙП
 * -------------------------------------------------------------------------
 * Кнопки .ctrl держат газ, тормоз и руль, пока на них палец.
 * Стик ловит палец и в самом круге, и в нижней зоне экрана (плавающий захват),
 * использует мягкую нелинейную кривую руля и не обрывает газ на обгоне.
 * ========================================================================= */
import { toggleCameraMode } from '../camera/follow.js';
import { togglePause } from '../economy/pause.js';
import { clamp } from '../engine/math.js';
import { triggerHighBeam } from '../highbeam.js';
import type { DriveKey } from '../shortcuts.js';
import { G } from '../state.js';
import { hold, release, releaseAll, releaseStick } from './held.js';
import { assist, placeStickBase, placeStickKnob, setStickVisual, stick } from './state.js';

const STICK_RADIUS = 50;
/** Небольшая мёртвая зона руля — точность по прямой без дрожи. */
const STICK_STEER_DEAD = 0.06;
/** Без автогаза: широкий верхний сектор газа, чтобы руление не обрывало разгон. */
const STICK_GAS_FROM = 0.18;
const STICK_BRAKE_FROM = 0.34;
/** С автогазом: вниз — тормоз, вверх — ручной газ/вилли/сальто. */
const STICK_AUTO_BRAKE_FROM = 0.28;
const STICK_AUTO_WHEELIE_FROM = 0.4;
/** Сдвиг пальца, с которого свайп рулит, пиксели. */
const SWIPE_FROM_PX = 36;

const $ = G.$;

function haptic(ms: number): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* браузер без виброотклика */
  }
}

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

/** Нелинейная кривая руля: мягкая точность в центре, резкий уворот у края. */
function shapeSteer(raw: number): number {
  const abs = Math.abs(raw);
  if (abs < STICK_STEER_DEAD) return 0;
  const t = clamp((abs - STICK_STEER_DEAD) / (1 - STICK_STEER_DEAD), 0, 1);
  return Math.sign(raw) * (0.45 * t + 0.55 * t * t);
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
      if (key === 'brake') haptic(8);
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
  const onPress = (id: string, action: () => void, buzz = 0): void =>
    $(id).addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (buzz > 0) haptic(buzz);
      action();
    });
  onPress('btn-flash', triggerHighBeam, 12);
  onPress('btn-camera', toggleCameraMode);
  onPress('btn-camera-tilt', toggleCameraMode);
}

let stickOriginX = 0;
let stickOriginY = 0;
let lastStickDrive: 'idle' | 'gas' | 'brake' = 'idle';

function startStick(captureEl: Element, e: PointerEvent, floating: boolean): void {
  const wrap = $('stick');
  const rect = wrap.getBoundingClientRect();
  const restX = rect.left + rect.width * 0.5;
  const restY = rect.top + rect.height * 0.5;

  if (floating) {
    // Плавающий захват: база мягко подтягивается под палец в пределах нижней зоны,
    // чтобы промах мимо кружка никогда не оставлял байк без руля.
    const margin = Math.max(76, rect.width * 0.52);
    const targetX = clamp(e.clientX, margin, window.innerWidth - margin);
    const targetY = clamp(e.clientY, window.innerHeight * 0.42, window.innerHeight - margin);
    stickOriginX = targetX;
    stickOriginY = targetY;
    placeStickBase(targetX - restX, targetY - restY);
  } else {
    stickOriginX = restX;
    stickOriginY = restY;
    placeStickBase(0, 0);
  }

  stick.pointerId = e.pointerId;
  stick.held = true;
  lastStickDrive = 'idle';
  capture(captureEl, e.pointerId);
  moveStick(e);
}

function moveStick(e: PointerEvent): void {
  const dx = e.clientX - stickOriginX;
  const dy = e.clientY - stickOriginY;
  const scale = Math.min(1, STICK_RADIUS / (Math.hypot(dx, dy) || 1));
  placeStickKnob(dx * scale, dy * scale);
  const nx = (dx * scale) / STICK_RADIUS;
  const ny = (dy * scale) / STICK_RADIUS;
  stick.steer = shapeSteer(nx);

  let drive: 'idle' | 'gas' | 'brake' = 'idle';
  if (assist.autoGas) {
    if (ny > STICK_AUTO_BRAKE_FROM) drive = 'brake';
    else if (ny < -STICK_AUTO_WHEELIE_FROM) drive = 'gas';
  } else {
    if (ny < -STICK_GAS_FROM) drive = 'gas';
    else if (ny > STICK_BRAKE_FROM) drive = 'brake';
  }

  if (drive === 'gas') hold('stick', 'gas');
  else if (drive === 'brake') hold('stick', 'brake');
  else release('stick');

  if (drive !== lastStickDrive) {
    if (drive === 'brake' || (drive === 'gas' && assist.autoGas)) haptic(10);
    lastStickDrive = drive;
  }
  setStickVisual(true, drive);
}

function bindStick(): void {
  const base = $('stick-base');
  const view = $('view');

  base.addEventListener('pointerdown', (e) => {
    if (G.controlMode !== 'stick' || !canDrive()) return;
    e.preventDefault();
    startStick(base, e, false);
  });

  // Расширенная зона захвата: касание по дороге ниже верхней шапки сразу цепляет стик под палец.
  view.addEventListener('pointerdown', (e) => {
    if (G.controlMode !== 'stick' || !canDrive() || stick.pointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.clientY < 72) return;
    if (e.target instanceof Element && e.target.closest('#controls, #btn-pause, #btn-camera, #stick')) return;
    e.preventDefault();
    startStick(view, e, true);
  });

  const onMove = (e: PointerEvent): void => {
    if (e.pointerId === stick.pointerId) moveStick(e);
  };
  const onEnd = (e: PointerEvent): void => {
    if (e.pointerId === stick.pointerId) {
      lastStickDrive = 'idle';
      releaseStick();
    }
  };
  for (const target of [base, view]) {
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onEnd);
    target.addEventListener('pointercancel', onEnd);
  }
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
    if (e.target instanceof Element && e.target.closest('#controls, #btn-pause, #btn-camera')) return;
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
  lastStickDrive = 'idle';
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

/* =========================================================================
 * REPLAY: ВВОД FPV-ДРОНА (КЛАВИАТУРА, МЫШЬ И ВИРТУАЛЬНЫЕ СТИКИ)
 * -------------------------------------------------------------------------
 * Изолирует DOM-слушатели клавиатуры/мыши от логики камер в cameras.ts:
 * перехватывает клавиши управления дроном (чтобы Space/стрелки не нажимали
 * кнопки меню), игнорирует перетаскивание UI и собирает единый FpvCubeInput.
 * ========================================================================= */
import type { FpvCubeInput } from '../engine/replay/fpvCube.js';

const DRONE_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'KeyR',
  'KeyF',
  'KeyC',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'ShiftLeft',
  'ShiftRight',
]);

const keys = new Set<string>();
const stickInput: FpvCubeInput = {
  moveX: 0,
  moveZ: 0,
  lift: 0,
  turnX: 0,
  lookY: 0,
  mouseDX: 0,
  mouseDY: 0,
};
const combinedOut: FpvCubeInput = {
  moveX: 0,
  moveZ: 0,
  lift: 0,
  turnX: 0,
  lookY: 0,
  mouseDX: 0,
  mouseDY: 0,
};

let bound = false;
let pointerDownInUi = false;

function isUiTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('#overlay, .replay-restore-btn') !== null;
}

function onKeyDown(e: KeyboardEvent): void {
  if (!DRONE_KEYS.has(e.code)) return;
  // Не даём Space/стрелкам нажимать сфокусированные кнопки и ползунки меню.
  e.preventDefault();
  keys.add(e.code);
}

function onKeyUp(e: KeyboardEvent): void {
  keys.delete(e.code);
}

function onBlur(): void {
  keys.clear();
  pointerDownInUi = false;
}

function onPointerDown(e: PointerEvent): void {
  pointerDownInUi = isUiTarget(e.target);
}

function onPointerUp(): void {
  pointerDownInUi = false;
}

function onMouseMove(e: MouseEvent): void {
  if (document.pointerLockElement) {
    stickInput.mouseDX += e.movementX;
    stickInput.mouseDY += e.movementY;
    return;
  }
  if ((e.buttons & 1) !== 0 && !pointerDownInUi) {
    stickInput.mouseDX += e.movementX;
    stickInput.mouseDY += e.movementY;
  }
}

export function bindFpvInput(): void {
  if (bound || typeof window === 'undefined') return;
  bound = true;
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointerup', onPointerUp, true);
  window.addEventListener('pointercancel', onPointerUp, true);
  window.addEventListener('mousemove', onMouseMove);
}

export function unbindFpvInput(): void {
  if (!bound || typeof window === 'undefined') return;
  bound = false;
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  window.removeEventListener('blur', onBlur);
  window.removeEventListener('pointerdown', onPointerDown, true);
  window.removeEventListener('pointerup', onPointerUp, true);
  window.removeEventListener('pointercancel', onPointerUp, true);
  window.removeEventListener('mousemove', onMouseMove);
  keys.clear();
  pointerDownInUi = false;
}

export function setFpvStickInputs(stick: {
  moveX?: number;
  moveZ?: number;
  lift?: number;
  turnX?: number;
  lookY?: number;
}): void {
  const c = (v: number | undefined) => (v === undefined ? 0 : Math.max(-1, Math.min(1, v)));
  stickInput.moveX = c(stick.moveX);
  stickInput.moveZ = c(stick.moveZ);
  stickInput.lift = c(stick.lift);
  stickInput.turnX = c(stick.turnX);
  stickInput.lookY = c(stick.lookY);
}

export function resetFpvInput(): void {
  unbindFpvInput();
  stickInput.moveX = 0;
  stickInput.moveZ = 0;
  stickInput.lift = 0;
  stickInput.turnX = 0;
  stickInput.lookY = 0;
  stickInput.mouseDX = 0;
  stickInput.mouseDY = 0;
}

/** Суммирует ввод стиков, клавиатуры и накопленной дельты мыши (0 аллокаций) и обнуляет дельту мыши. */
export function consumeFpvInput(): Readonly<FpvCubeInput> {
  const up = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
  const down = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
  const left = keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0;
  const right = keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0;
  const keyLift =
    (keys.has('Space') ? 1 : 0) - (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyC') ? 1 : 0);
  const keyTurn = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
  const keyPitch = (keys.has('KeyR') ? 1 : 0) - (keys.has('KeyF') ? 1 : 0);

  combinedOut.moveX = stickInput.moveX + right - left;
  combinedOut.moveZ = stickInput.moveZ + up - down;
  combinedOut.lift = stickInput.lift + keyLift;
  combinedOut.turnX = stickInput.turnX + keyTurn;
  combinedOut.lookY = stickInput.lookY + keyPitch;
  combinedOut.mouseDX = stickInput.mouseDX;
  combinedOut.mouseDY = stickInput.mouseDY;
  stickInput.mouseDX = 0;
  stickInput.mouseDY = 0;
  return combinedOut;
}

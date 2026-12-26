/* =========================================================================
 * REPLAY: КАМЕРЫ ВОСПРОИЗВЕДЕНИЯ И СВОБОДНЫЙ ДРОН В КУБЕ
 * -------------------------------------------------------------------------
 * Единственный владелец камер, FOV и FPV-ввода во время реплея.
 * Шесть режимов: cockpit, third, rearSide, front, fpv (куб вокруг райдера),
 * orbit. Все камеры следуют за единым центром рендера getRenderFocus() —
 * в ДТП летят за отцепленным райдером, а не остаются у байка.
 * ========================================================================= */
import {
  createFpvCubeState,
  type FpvCameraPose,
  type FpvCubeInput,
  type FpvFocusAnchor,
  stepFpvCube,
} from '../engine/replay/fpvCube.js';
import { getRenderFocus } from '../render/focus.js';
import { G } from '../state.js';

export type ReplayCameraMode = 'cockpit' | 'third' | 'rearSide' | 'front' | 'fpv' | 'orbit';

export interface ReplayCameraProfile {
  fov?: number;
  height?: number;
  distance?: number;
}

const WHEELBASE = 1.38;
const MIN_DIST = 2;
const MAX_DIST = 20;
const DEFAULT_DISTANCE = 8;
const DEFAULT_FOV = 100;
const ORBIT_SPEED = 0.5;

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

let mode: ReplayCameraMode = 'third';
let distance = DEFAULT_DISTANCE;
let distanceTouched = false;
let replayFov = DEFAULT_FOV;
let fovTouched = false;

const thirdPos = { x: 0, y: 0, z: 0, init: false };
let orbitAngle = 0.6;

const fpvState = createFpvCubeState();
const fpvInput: FpvCubeInput = {
  moveX: 0,
  moveZ: 0,
  lift: 0,
  turnX: 0,
  lookY: 0,
  mouseDX: 0,
  mouseDY: 0,
};
const fpvAnchor: FpvFocusAnchor = { x: 0, y: 0, z: 0, fx: 0, fz: -1, groundY: 0, roof: 0 };
const fpvPose: FpvCameraPose = { x: 0, y: 0, z: 0, lookX: 0, lookY: 0, lookZ: 0, roll: 0 };

const keys = new Set<string>();
let inputBound = false;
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
    fpvInput.mouseDX += e.movementX;
    fpvInput.mouseDY += e.movementY;
    return;
  }
  if ((e.buttons & 1) !== 0 && !pointerDownInUi) {
    fpvInput.mouseDX += e.movementX;
    fpvInput.mouseDY += e.movementY;
  }
}

function bindFpvInput(): void {
  if (inputBound || typeof window === 'undefined') return;
  inputBound = true;
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointerup', onPointerUp, true);
  window.addEventListener('pointercancel', onPointerUp, true);
  window.addEventListener('mousemove', onMouseMove);
}

function unbindFpvInput(): void {
  if (!inputBound || typeof window === 'undefined') return;
  inputBound = false;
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

function applyFov(modeDefault: number, profile: ReplayCameraProfile): void {
  const target = fovTouched ? replayFov : (profile.fov ?? modeDefault);
  const cam = G.camera;
  if (Math.abs(cam.fov - target) <= 0.01) return;
  cam.fov = target;
  cam.updateProjectionMatrix();
}

function smooth(current: number, target: number, dt: number, rate: number): number {
  return current + (target - current) * Math.min(1, dt * rate);
}

function clampDist(d: number): number {
  return Math.max(MIN_DIST, Math.min(MAX_DIST, d));
}

function updateCockpit(profile: ReplayCameraProfile): void {
  const focus = getRenderFocus();
  const cam = G.camera;
  const eye = focus.isRiderDetached ? 0.35 : (profile.height ?? 1.25);
  cam.position.set(
    focus.x + focus.fx * 0.55,
    focus.y + eye + (focus.isRiderDetached ? 0 : G.accelPitchOffset * 0.3),
    focus.z + focus.fz * 0.55
  );
  cam.lookAt(focus.x + focus.fx * 9, focus.y + eye * 0.5, focus.z + focus.fz * 9);
  applyFov(95, profile);
}

function updateThird(profile: ReplayCameraProfile, dt: number): void {
  const focus = getRenderFocus();
  const cam = G.camera;
  const d = distance;
  const tx = focus.x - focus.fx * d;
  const ty = focus.y + (focus.isRiderDetached ? 2.1 : 2.6) + d * 0.15;
  const tz = focus.z - focus.fz * d;
  if (!thirdPos.init) {
    thirdPos.x = tx;
    thirdPos.y = ty;
    thirdPos.z = tz;
    thirdPos.init = true;
  }
  thirdPos.x = smooth(thirdPos.x, tx, dt, 7);
  thirdPos.y = smooth(thirdPos.y, ty, dt, 7);
  thirdPos.z = smooth(thirdPos.z, tz, dt, 7);
  cam.position.set(thirdPos.x, thirdPos.y, thirdPos.z);
  cam.lookAt(focus.x, focus.y + (focus.isRiderDetached ? 0.3 : 1.1), focus.z);
  applyFov(72, profile);
}

function updateRearSide(profile: ReplayCameraProfile): void {
  const focus = getRenderFocus();
  const cam = G.camera;
  const side = Math.max(2.2, distance * 0.55);
  const rx = -focus.fz;
  const rz = focus.fx;
  cam.position.set(
    focus.x - focus.fx * WHEELBASE + rx * side,
    focus.y + 1.6,
    focus.z - focus.fz * WHEELBASE + rz * side
  );
  cam.lookAt(focus.x + focus.fx * 7, focus.y + 0.8, focus.z + focus.fz * 7);
  applyFov(72, profile);
}

function updateFront(profile: ReplayCameraProfile): void {
  const focus = getRenderFocus();
  const cam = G.camera;
  const ahead = WHEELBASE * 0.5 + 0.5;
  cam.position.set(focus.x + focus.fx * ahead, focus.y + 0.75, focus.z + focus.fz * ahead);
  cam.lookAt(focus.x + focus.fx * 14, focus.y + 0.9, focus.z + focus.fz * 14);
  applyFov(76, profile);
}

function updateFpv(profile: ReplayCameraProfile, dt: number): void {
  const focus = getRenderFocus();
  const cam = G.camera;
  const here = G.roads.embed(focus.s, 0);
  // Проекция позиции дрона вдоль дороги для точной высоты пола и тоннеля под камерой.
  const droneAlong = fpvState.init ? fpvState.ox * focus.fx + fpvState.oz * focus.fz : 0;
  const droneS = focus.s + droneAlong;
  const droneGround = G.roads.y(droneS);
  const groundY = Number.isFinite(droneGround) ? droneGround : Number.isFinite(here.y) ? here.y : focus.y;

  fpvAnchor.x = focus.x;
  fpvAnchor.y = focus.y;
  fpvAnchor.z = focus.z;
  fpvAnchor.fx = focus.fx;
  fpvAnchor.fz = focus.fz;
  fpvAnchor.groundY = groundY;
  fpvAnchor.roof = G.roads.roof(droneS);

  const up = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
  const down = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
  const left = keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0;
  const right = keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0;
  const keyLift =
    (keys.has('Space') ? 1 : 0) - (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyC') ? 1 : 0);
  const keyTurn = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
  const keyPitch = (keys.has('KeyR') ? 1 : 0) - (keys.has('KeyF') ? 1 : 0);

  const combinedInput: FpvCubeInput = {
    moveX: fpvInput.moveX + right - left,
    moveZ: fpvInput.moveZ + up - down,
    lift: fpvInput.lift + keyLift,
    turnX: fpvInput.turnX + keyTurn,
    lookY: fpvInput.lookY + keyPitch,
    mouseDX: fpvInput.mouseDX,
    mouseDY: fpvInput.mouseDY,
  };
  fpvInput.mouseDX = 0;
  fpvInput.mouseDY = 0;

  stepFpvCube(fpvState, fpvAnchor, combinedInput, dt, fpvPose);
  cam.position.set(fpvPose.x, fpvPose.y, fpvPose.z);
  cam.lookAt(fpvPose.lookX, fpvPose.lookY, fpvPose.lookZ);
  cam.rotateZ(fpvPose.roll);
  applyFov(DEFAULT_FOV, profile);
}

function updateOrbit(profile: ReplayCameraProfile, dt: number): void {
  const focus = getRenderFocus();
  const cam = G.camera;
  const d = distance;
  orbitAngle += dt * ORBIT_SPEED;
  if (orbitAngle > Math.PI * 2) orbitAngle -= Math.PI * 2;
  cam.position.set(focus.x + Math.cos(orbitAngle) * d, focus.y + d * 0.45, focus.z + Math.sin(orbitAngle) * d);
  cam.lookAt(focus.x, focus.y + (focus.isRiderDetached ? 0.3 : 0.8), focus.z);
  applyFov(72, profile);
}

export function updateReplayCamera(dt: number, profile: ReplayCameraProfile = {}): void {
  if (!(dt > 0)) return;
  const step = Math.min(dt, 0.1);
  if (profile.distance !== undefined && !distanceTouched) {
    distance = clampDist(profile.distance);
  }
  switch (mode) {
    case 'cockpit':
      updateCockpit(profile);
      break;
    case 'third':
      updateThird(profile, step);
      break;
    case 'rearSide':
      updateRearSide(profile);
      break;
    case 'front':
      updateFront(profile);
      break;
    case 'fpv':
      bindFpvInput();
      updateFpv(profile, step);
      break;
    case 'orbit':
      updateOrbit(profile, step);
      break;
  }
}

export function getReplayCameraMode(): ReplayCameraMode {
  return mode;
}

export function setReplayCameraMode(next: ReplayCameraMode): void {
  if (mode === 'fpv' && next !== 'fpv') unbindFpvInput();
  mode = next;
  if (next === 'fpv') {
    bindFpvInput();
    fpvState.init = false;
  }
  if (next === 'third') thirdPos.init = false;
}

export function getReplayCameraDistance(): number {
  return distance;
}

export function setReplayCameraDistance(d: number): void {
  distance = clampDist(d);
  distanceTouched = true;
}

export function setReplayFov(fov: number): void {
  replayFov = Math.max(40, Math.min(160, fov));
  fovTouched = true;
}

export function setFpvStickInputs(stick: {
  moveX?: number;
  moveZ?: number;
  lift?: number;
  turnX?: number;
  lookY?: number;
}): void {
  const c = (v: number | undefined) => (v === undefined ? 0 : Math.max(-1, Math.min(1, v)));
  fpvInput.moveX = c(stick.moveX);
  fpvInput.moveZ = c(stick.moveZ);
  fpvInput.lift = c(stick.lift);
  fpvInput.turnX = c(stick.turnX);
  fpvInput.lookY = c(stick.lookY);
}

/** Полный сброс камер и снятие всех слушателей FPV при выходе из реплея. */
export function resetReplayCameras(): void {
  unbindFpvInput();
  mode = 'third';
  distance = DEFAULT_DISTANCE;
  distanceTouched = false;
  replayFov = DEFAULT_FOV;
  fovTouched = false;
  thirdPos.init = false;
  orbitAngle = 0.6;
  fpvState.init = false;
  fpvState.vx = 0;
  fpvState.vy = 0;
  fpvState.vz = 0;
  fpvState.roll = 0;
  fpvInput.mouseDX = 0;
  fpvInput.mouseDY = 0;
  fpvInput.moveX = 0;
  fpvInput.moveZ = 0;
  fpvInput.lift = 0;
  fpvInput.turnX = 0;
  fpvInput.lookY = 0;
}

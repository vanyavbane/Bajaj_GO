/* =========================================================================
 * REPLAY: КАМЕРЫ ВОСПРОИЗВЕДЕНИЯ
 * -------------------------------------------------------------------------
 * Единственный владелец камер, FOV и FPV-ввода во время реплея.
 * Шесть режимов: cockpit, third, rearSide, front, fpv, orbit.
 * Слушатели клавиатуры/мыши FPV вешаются только при входе в FPV и снимаются
 * при переключении режима или выходе из реплея (без утечки листенеров).
 * ========================================================================= */
import { G } from '../state.js';

export type ReplayCameraMode = 'cockpit' | 'third' | 'rearSide' | 'front' | 'fpv' | 'orbit';

export interface ReplayCameraProfile {
  fov?: number;
  height?: number;
  distance?: number;
}

interface RoadFrame {
  bx: number;
  by: number;
  bz: number;
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  groundY: number;
}

const WHEELBASE = 1.38;
const MIN_DIST = 2;
const MAX_DIST = 20;
const DEFAULT_DISTANCE = 8;
const DEFAULT_FOV = 100;
const ORBIT_SPEED = 0.5;
const FPV_MIN_CLEARANCE = 0.6;
const FPV_MAX_OFFSET = 90;
const FPV_MAX_ALT = 70;
const FPV_SPEED = 14;
const FPV_YAW_RATE = 1.8;

let mode: ReplayCameraMode = 'third';
let distance = DEFAULT_DISTANCE;
let distanceTouched = false;
let replayFov = DEFAULT_FOV;

const thirdPos = { x: 0, y: 0, z: 0, init: false };
let orbitAngle = 0.6;

const fpv = {
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  yaw: 0,
  roll: 0,
  init: false,
};

const fpvInput = {
  moveX: 0,
  moveZ: 0,
  lift: 0,
  turnX: 0,
  bankY: 0,
  mouseDX: 0,
};

const keys = new Set<string>();
let inputBound = false;

const scratchFrame: RoadFrame = { bx: 0, by: 0, bz: 0, fx: 0, fz: 1, rx: 1, rz: 0, groundY: 0 };
const scratchRoadPt = { x: 0, y: 0, z: 0, fx: 0, fz: 1, rx: 1, rz: 0 };

function onKeyDown(e: KeyboardEvent): void {
  keys.add(e.code);
}

function onKeyUp(e: KeyboardEvent): void {
  keys.delete(e.code);
}

function onBlur(): void {
  keys.clear();
}

function onMouseMove(e: MouseEvent): void {
  if (document.pointerLockElement || (e.buttons & 1) !== 0) {
    fpvInput.mouseDX += e.movementX;
  }
}

function bindFpvInput(): void {
  if (inputBound || typeof window === 'undefined') return;
  inputBound = true;
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('mousemove', onMouseMove);
}

function unbindFpvInput(): void {
  if (!inputBound || typeof window === 'undefined') return;
  inputBound = false;
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  window.removeEventListener('blur', onBlur);
  window.removeEventListener('mousemove', onMouseMove);
  keys.clear();
}

function applyFov(fov: number): void {
  const cam = G.camera;
  if (Math.abs(cam.fov - fov) <= 0.01) return;
  cam.fov = fov;
  cam.updateProjectionMatrix();
}

function fillFrame(): RoadFrame {
  const here = G.roads.embed(G.playerS, G.laneOffset);
  const fwdLen = Math.hypot(here.fx, here.fz) || 1;
  const pos = G.bikeRoot.position;
  scratchFrame.bx = pos.x;
  scratchFrame.by = pos.y;
  scratchFrame.bz = pos.z;
  scratchFrame.fx = here.fx / fwdLen;
  scratchFrame.fz = here.fz / fwdLen;
  scratchFrame.rx = here.rx / fwdLen;
  scratchFrame.rz = here.rz / fwdLen;
  scratchFrame.groundY = Number.isFinite(here.y) ? here.y : pos.y;
  return scratchFrame;
}

function fillRoadPointAt(ds: number): typeof scratchRoadPt {
  const p = G.roads.embed(G.playerS + ds, G.laneOffset);
  const len = Math.hypot(p.fx, p.fz) || 1;
  scratchRoadPt.x = p.x;
  scratchRoadPt.y = Number.isFinite(p.y) ? p.y : G.bikeRoot.position.y;
  scratchRoadPt.z = p.z;
  scratchRoadPt.fx = p.fx / len;
  scratchRoadPt.fz = p.fz / len;
  scratchRoadPt.rx = p.rx / len;
  scratchRoadPt.rz = p.rz / len;
  return scratchRoadPt;
}

function smooth(current: number, target: number, dt: number, rate: number): number {
  return current + (target - current) * Math.min(1, dt * rate);
}

function clampDist(d: number): number {
  return Math.max(MIN_DIST, Math.min(MAX_DIST, d));
}

function updateCockpit(f: RoadFrame, profile: ReplayCameraProfile): void {
  const cam = G.camera;
  const eye = profile.height ?? 1.0;
  cam.position.set(f.bx + f.fx * 0.55, f.by + eye + G.accelPitchOffset * 0.3, f.bz + f.fz * 0.55);
  cam.lookAt(f.bx + f.fx * 9, f.by + eye * 0.5, f.bz + f.fz * 9);
  applyFov(profile.fov ?? 95);
}

function updateThird(f: RoadFrame, profile: ReplayCameraProfile, dt: number): void {
  const cam = G.camera;
  const d = distance;
  const tx = f.bx - f.fx * d;
  const ty = f.by + 2.6 + d * 0.15;
  const tz = f.bz - f.fz * d;
  if (!thirdPos.init) {
    thirdPos.x = tx;
    thirdPos.y = ty;
    thirdPos.z = tz;
    thirdPos.init = true;
  }
  thirdPos.x = smooth(thirdPos.x, tx, dt, 6);
  thirdPos.y = smooth(thirdPos.y, ty, dt, 6);
  thirdPos.z = smooth(thirdPos.z, tz, dt, 6);
  cam.position.set(thirdPos.x, thirdPos.y, thirdPos.z);
  cam.lookAt(f.bx, f.by + 1.1, f.bz);
  applyFov(profile.fov ?? 70);
}

function updateRearSide(f: RoadFrame, profile: ReplayCameraProfile): void {
  const cam = G.camera;
  const rear = fillRoadPointAt(-WHEELBASE);
  const side = Math.max(2.2, distance * 0.55);
  cam.position.set(rear.x + rear.rx * side, rear.y + 1.6, rear.z + rear.rz * side);
  cam.lookAt(f.bx + f.fx * 7, f.by + 0.8, f.bz + f.fz * 7);
  applyFov(profile.fov ?? 70);
}

function updateFront(profile: ReplayCameraProfile): void {
  const cam = G.camera;
  const front = fillRoadPointAt(WHEELBASE * 0.5);
  cam.position.set(front.x + front.fx * 0.5, front.y + 0.65, front.z + front.fz * 0.5);
  cam.lookAt(front.x + front.fx * 12, front.y + 0.9, front.z + front.fz * 12);
  applyFov(profile.fov ?? 75);
}

function initFpv(f: RoadFrame): void {
  fpv.x = f.bx;
  fpv.y = f.by + 2.5;
  fpv.z = f.bz;
  fpv.vx = 0;
  fpv.vy = 0;
  fpv.vz = 0;
  fpv.yaw = Math.atan2(f.fx, f.fz);
  fpv.roll = 0;
  fpv.init = true;
}

function updateFpv(f: RoadFrame, profile: ReplayCameraProfile, dt: number): void {
  const cam = G.camera;
  if (!fpv.init) initFpv(f);

  const up = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
  const down = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
  const left = keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0;
  const right = keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0;
  const moveX = Math.max(-1, Math.min(1, fpvInput.moveX + right - left));
  const moveZ = Math.max(-1, Math.min(1, fpvInput.moveZ + up - down));
  const lift = Math.max(
    -1,
    Math.min(
      1,
      fpvInput.lift +
        (keys.has('Space') ? 1 : 0) -
        (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyC') ? 1 : 0)
    )
  );
  const turnX = Math.max(-1, Math.min(1, fpvInput.turnX + (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0)));
  const bankY = Math.max(-1, Math.min(1, fpvInput.bankY));

  fpv.yaw += (turnX * FPV_YAW_RATE + fpvInput.mouseDX * 0.0022) * dt;
  fpvInput.mouseDX = 0;
  fpv.roll = smooth(fpv.roll, -bankY * 0.55, dt, 4);

  const sy = Math.sin(fpv.yaw);
  const cy = Math.cos(fpv.yaw);
  const rightX = cy;
  const rightZ = -sy;

  const bankDrift = Math.sin(fpv.roll) * FPV_SPEED * 0.25;
  const ax = (sy * moveZ + rightX * moveX) * FPV_SPEED + rightX * bankDrift;
  const az = (cy * moveZ + rightZ * moveX) * FPV_SPEED + rightZ * bankDrift;
  const ay = lift * FPV_SPEED * 0.7;

  fpv.vx = smooth(fpv.vx, ax, dt, 5);
  fpv.vy = smooth(fpv.vy, ay, dt, 5);
  fpv.vz = smooth(fpv.vz, az, dt, 5);
  fpv.x += fpv.vx * dt;
  fpv.y += fpv.vy * dt;
  fpv.z += fpv.vz * dt;

  const minY = f.groundY + FPV_MIN_CLEARANCE;
  if (fpv.y < minY) {
    fpv.y = minY;
    if (fpv.vy < 0) fpv.vy = 0;
  }
  const ox = fpv.x - f.bx;
  const oz = fpv.z - f.bz;
  const off = Math.hypot(ox, oz);
  if (off > FPV_MAX_OFFSET) {
    const pull = FPV_MAX_OFFSET / off;
    fpv.x = f.bx + ox * pull;
    fpv.z = f.bz + oz * pull;
    fpv.vx *= 0.5;
    fpv.vz *= 0.5;
  }
  const maxY = f.groundY + FPV_MAX_ALT;
  if (fpv.y > maxY) {
    fpv.y = maxY;
    if (fpv.vy > 0) fpv.vy = 0;
  }

  cam.position.set(fpv.x, fpv.y, fpv.z);
  cam.lookAt(fpv.x + sy * 6, fpv.y + 0.2, fpv.z + cy * 6);
  cam.rotation.z += fpv.roll;
  applyFov(profile.fov ?? DEFAULT_FOV);
}

function updateOrbit(f: RoadFrame, profile: ReplayCameraProfile, dt: number): void {
  const cam = G.camera;
  const d = distance;
  orbitAngle += dt * ORBIT_SPEED;
  if (orbitAngle > Math.PI * 2) orbitAngle -= Math.PI * 2;
  cam.position.set(f.bx + Math.cos(orbitAngle) * d, f.by + d * 0.45, f.bz + Math.sin(orbitAngle) * d);
  cam.lookAt(f.bx, f.by + 0.8, f.bz);
  applyFov(profile.fov ?? 70);
}

export function updateReplayCamera(dt: number, profile: ReplayCameraProfile = {}): void {
  if (!(dt > 0)) return;
  const step = Math.min(dt, 0.1);
  if (profile.distance !== undefined && !distanceTouched) {
    distance = clampDist(profile.distance);
  }
  const f = fillFrame();
  switch (mode) {
    case 'cockpit':
      updateCockpit(f, profile);
      break;
    case 'third':
      updateThird(f, profile, step);
      break;
    case 'rearSide':
      updateRearSide(f, profile);
      break;
    case 'front':
      updateFront(profile);
      break;
    case 'fpv':
      bindFpvInput();
      updateFpv(f, profile, step);
      break;
    case 'orbit':
      updateOrbit(f, profile, step);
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
    fpv.init = false;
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

export function getReplayFov(): number {
  return replayFov;
}

export function setReplayFov(fov: number): void {
  replayFov = Math.max(40, Math.min(160, fov));
}

export function setFpvStickInputs(stick: {
  moveX?: number;
  moveZ?: number;
  lift?: number;
  turnX?: number;
  bankY?: number;
}): void {
  const c = (v: number | undefined) => (v === undefined ? 0 : Math.max(-1, Math.min(1, v)));
  fpvInput.moveX = c(stick.moveX);
  fpvInput.moveZ = c(stick.moveZ);
  fpvInput.lift = c(stick.lift);
  fpvInput.turnX = c(stick.turnX);
  fpvInput.bankY = c(stick.bankY);
}

/** Полный сброс камер и снятие всех слушателей FPV при выходе из реплея. */
export function resetReplayCameras(): void {
  unbindFpvInput();
  mode = 'third';
  distance = DEFAULT_DISTANCE;
  distanceTouched = false;
  replayFov = DEFAULT_FOV;
  thirdPos.init = false;
  orbitAngle = 0.6;
  fpv.init = false;
  fpv.vx = 0;
  fpv.vy = 0;
  fpv.vz = 0;
  fpv.roll = 0;
  fpvInput.mouseDX = 0;
  fpvInput.moveX = 0;
  fpvInput.moveZ = 0;
  fpvInput.lift = 0;
  fpvInput.turnX = 0;
  fpvInput.bankY = 0;
}

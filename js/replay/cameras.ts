/* =========================================================================
 * REPLAY: КАМЕРЫ ВОСПРОИЗВЕДЕНИЯ И СВОБОДНЫЙ ДРОН В КУБЕ
 * -------------------------------------------------------------------------
 * Единственный владелец камер и FOV во время реплея (ввод FPV — fpvInput.ts).
 * Шесть режимов: cockpit, third, rearSide, front, fpv (куб вокруг райдера),
 * orbit. Все камеры следуют за единым центром рендера getRenderFocus() —
 * в ДТП летят за отцепленным райдером, а не остаются у байка.
 * ========================================================================= */
import { createFpvCubeState, type FpvCameraPose, type FpvFocusAnchor, stepFpvCube } from '../engine/replay/fpvCube.js';
import { bikeCockpitGroup } from '../models/cockpit/bikes.js';
import { quteCockpitGroup } from '../models/cockpit/qute.js';
import { selectedBike } from '../catalog.js';
import { riderSeat } from '../models/motorcycle/index.js';
import { getRenderFocus } from '../render/focus.js';
import { G } from '../state.js';
import { bindFpvInput, consumeFpvInput, resetFpvInput, setFpvStickInputs, unbindFpvInput } from './fpvInput.js';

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

let mode: ReplayCameraMode = 'third';
let distance = DEFAULT_DISTANCE;
let distanceTouched = false;
let replayFov = DEFAULT_FOV;
let fovTouched = false;
let cockpitHidRider: boolean | null = null;

const thirdPos = { x: 0, y: 0, z: 0, init: false };
let orbitAngle = 0.6;

const fpvState = createFpvCubeState();
const fpvAnchor: FpvFocusAnchor = { x: 0, y: 0, z: 0, fx: 0, fz: -1, groundY: 0, roof: 0 };
const fpvPose: FpvCameraPose = { x: 0, y: 0, z: 0, lookX: 0, lookY: 0, lookZ: 0, roll: 0 };

function setCockpitRiderHidden(hide: boolean): void {
  if (!riderSeat) return;
  if (hide) {
    if (cockpitHidRider === null) cockpitHidRider = riderSeat.visible;
    riderSeat.visible = false;
  } else if (cockpitHidRider !== null) {
    riderSeat.visible = cockpitHidRider;
    cockpitHidRider = null;
  }
}

/** В реплее кокпит не включается общей синхронизацией вида: там принудительно ставится внешний вид.
 * Поэтому управляем его видимостью отдельно, не меняя состояние обычного заезда.
 */
function setReplayCockpitVisible(visible: boolean): void {
  const isQute = selectedBike().id.startsWith('qute');
  bikeCockpitGroup.visible = visible && !isQute;
  quteCockpitGroup.visible = visible && isQute;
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
  // Когда райдер сидит на байке, прячем его меш в кокпите, чтобы шлем не перекрывал обзор.
  setCockpitRiderHidden(!focus.isRiderDetached);
  const eye = focus.isRiderDetached ? 0.35 : (profile.height ?? 1.25);
  const fwd = focus.isRiderDetached ? 0.35 : 0.65;
  cam.position.set(
    focus.x + focus.fx * fwd,
    focus.y + eye + (focus.isRiderDetached ? 0 : G.accelPitchOffset * 0.3),
    focus.z + focus.fz * fwd
  );
  cam.lookAt(focus.x + focus.fx * 11, focus.y + eye * 0.72, focus.z + focus.fz * 11);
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

  stepFpvCube(fpvState, fpvAnchor, consumeFpvInput(), dt, fpvPose);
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
  if (mode !== 'cockpit') {
    setCockpitRiderHidden(false);
    setReplayCockpitVisible(false);
  } else {
    setReplayCockpitVisible(true);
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
  if (mode === 'cockpit' && next !== 'cockpit') {
    setCockpitRiderHidden(false);
    setReplayCockpitVisible(false);
  }
  mode = next;
  setReplayCockpitVisible(next === 'cockpit');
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

export { setFpvStickInputs };

/** Полный сброс камер и снятие всех слушателей FPV при выходе из реплея. */
export function resetReplayCameras(): void {
  resetFpvInput();
  setCockpitRiderHidden(false);
  setReplayCockpitVisible(false);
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
}

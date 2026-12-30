import { clamp } from '../engine/math.js';
import { resolveVehicleProfile } from '../engine/ride/chassis.js';
import { type CamProfileData, CamProfiles } from '../engine/save/schemas.js';
import type { BikeStats } from '../game-state.d.ts';
import { riderPivot } from '../models/cockpit/index.js';
import { G } from '../state.js';
import { readSave, writeJsonStorage } from '../storage.js';
import {
  CAM_FOV_DEFAULT,
  CAM_FOV_MAX,
  CAM_FOV_MIN,
  CAM_HEIGHT_DEFAULT,
  CAM_HEIGHT_MAX,
  CAM_HEIGHT_MIN,
} from './limits.js';

export interface CamProfile {
  fov: number;
  height: number;
}

/** Профиль кокпита хранится отдельно на каждый мотоцикл. */
const CAM_PROFILE_KEY = 'bajajGO_camprofiles';
const CAM_HEIGHT_QUTE = -0.02;

/** Профили кокпита по id мотоцикла; заполняет loadCamProfiles при запуске. */
export const camProfiles: Record<string, CamProfileData> = {};

export function loadCamProfiles(): void {
  Object.assign(camProfiles, readSave(CAM_PROFILE_KEY, CamProfiles, {}));
}

export function saveCamProfiles(): void {
  writeJsonStorage(CAM_PROFILE_KEY, camProfiles);
}

/** Высота Qute ниже общей: иначе глаз почти под крышей и пол выпадает из кадра. */
export function getCamProfile(bikeId = G.selectedBikeId): CamProfile {
  const { fov, height } = camProfiles[bikeId] ?? {};
  const defaultHeight = bikeId.startsWith('qute') ? CAM_HEIGHT_QUTE : CAM_HEIGHT_DEFAULT;
  return {
    fov: clamp(fov ?? CAM_FOV_DEFAULT, CAM_FOV_MIN, CAM_FOV_MAX),
    height: clamp(height ?? defaultHeight, CAM_HEIGHT_MIN, CAM_HEIGHT_MAX),
  };
}

/** Ставит FOV и высоту только в кокпите. Пивот мотоцикла не двигается. */
export function applyCamProfileToCamera(bike: BikeStats): void {
  if (!G.started || G.ended || G.cameraMode !== 'cockpit') return;
  const profile = getCamProfile(bike.id);
  const seat = resolveVehicleProfile(bike);
  riderPivot.position.set(0, seat.seatHeightM, seat.seatForwardM);
  const seatX = bike.id.startsWith('qute') ? -0.42 : 0;
  G.camera.position.set(seatX, profile.height + G.accelPitchOffset * 0.35, 0);
  G.camera.fov = profile.fov;
  G.camera.aspect = innerWidth / innerHeight;
  G.camera.updateProjectionMatrix();
}

/** Угол обзора: проекция пересчитывается, только когда он правда сменился. */
export function setFov(fov: number): void {
  if (Math.abs(G.camera.fov - fov) <= 0.01) return;
  G.camera.fov = fov;
  G.camera.aspect = innerWidth / innerHeight;
  G.camera.updateProjectionMatrix();
}

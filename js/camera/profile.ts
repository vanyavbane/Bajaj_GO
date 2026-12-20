import { resolveVehicleProfile } from '../engine/ride/chassis.js';
import type { BikeStats } from '../game-state.d.ts';
import { G } from '../state.js';
import { readJsonStorage, writeJsonStorage } from '../storage.js';
import { clamp } from '../engine/math.js';
import { riderPivot } from '../models/cockpit.js';

export interface CamProfile {
  fov: number;
  height: number;
}

export type CamProfilesMap = Record<string, Partial<CamProfile>>;

/** Профиль кокпита хранится отдельно на каждый мотоцикл. */
const CAM_PROFILE_KEY = 'bajajGO_camprofiles';
export const CAM_FOV_DEFAULT = 100;
export const CAM_FOV_MIN = 60;
export const CAM_FOV_MAX = 160;
export const CAM_HEIGHT_DEFAULT = 0.35;
const CAM_HEIGHT_QUTE = -0.02;
export const CAM_HEIGHT_MIN = -1.5;
export const CAM_HEIGHT_MAX = 1.5;

/** Профили кокпита по id мотоцикла; заполняет loadCamProfiles при запуске. */
export const camProfiles: CamProfilesMap = {};

export function loadCamProfiles(): void {
  const parsed = readJsonStorage<unknown>(CAM_PROFILE_KEY, {});
  if (parsed && typeof parsed === 'object') Object.assign(camProfiles, parsed as CamProfilesMap);
}

export function saveCamProfiles(): void {
  writeJsonStorage(CAM_PROFILE_KEY, camProfiles);
}

/** Высота Qute ниже общей: иначе глаз почти под крышей и пол выпадает из кадра. */
export function getCamProfile(bikeId = G.selectedBikeId): CamProfile {
  const p = camProfiles[bikeId] || {};
  const fov = Number(p.fov);
  const height = Number(p.height);
  const qute = typeof bikeId === 'string' && bikeId.toLowerCase().startsWith('qute');
  const defaultHeight = qute ? CAM_HEIGHT_QUTE : CAM_HEIGHT_DEFAULT;
  return {
    fov: clamp(Number.isFinite(fov) ? fov : CAM_FOV_DEFAULT, CAM_FOV_MIN, CAM_FOV_MAX),
    height: clamp(Number.isFinite(height) ? height : defaultHeight, CAM_HEIGHT_MIN, CAM_HEIGHT_MAX)
  };
}

/** Ставит FOV и высоту только в кокпите. Пивот мотоцикла не двигается. */
export function applyCamProfileToCamera(bike: BikeStats): void {
  if (!G.started || G.ended || G.cameraMode !== 'cockpit') return;
  const profile = getCamProfile(bike.id);
  const seat = resolveVehicleProfile(bike);
  riderPivot.position.set(0, seat.seatHeightM, seat.seatForwardM);
  G.camera.position.set(0, profile.height + G.accelPitchOffset * 0.35, 0);
  G.camera.fov = profile.fov;
  G.camera.aspect = innerWidth / innerHeight;
  G.camera.updateProjectionMatrix();
}

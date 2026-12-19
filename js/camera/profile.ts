import { isQuteBody } from '../engine/ride/vehicle.js';
import type { BikeStats } from '../game-state.d.ts';
import { G } from '../state.js';
import { readJsonStorage, writeJsonStorage } from '../storage.js';

export interface CamProfile {
  fov: number;
  height: number;
}

export type CamProfilesMap = Record<string, Partial<CamProfile>>;

/** Профиль кокпита хранится отдельно на каждый мотоцикл. */
export const CAM_PROFILE_KEY = 'bajajGO_camprofiles';
export const CAM_FOV_DEFAULT = 100;
export const CAM_FOV_MIN = 60;
export const CAM_FOV_MAX = 160;
export const CAM_HEIGHT_DEFAULT = 0.35;
export const CAM_HEIGHT_QUTE = -0.02;
export const CAM_HEIGHT_MIN = -1.5;
export const CAM_HEIGHT_MAX = 1.5;

export function loadCamProfiles(): CamProfilesMap {
  const parsed = readJsonStorage<unknown>(CAM_PROFILE_KEY, {});
  return parsed && typeof parsed === 'object' ? (parsed as CamProfilesMap) : {};
}

export function saveCamProfiles(camProfiles: CamProfilesMap): void {
  writeJsonStorage(CAM_PROFILE_KEY, camProfiles);
}

/** Высота Qute ниже общей: иначе глаз почти под крышей и пол выпадает из кадра. */
export function getCamProfile(camProfiles: CamProfilesMap, bikeId = G.selectedBikeId): CamProfile {
  const clamp = G.clamp;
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
export function applyCamProfileToCamera(camProfiles: CamProfilesMap, bike: BikeStats): void {
  if (!G.started || G.ended || G.cameraMode !== 'cockpit') return;
  const profile = getCamProfile(camProfiles, bike.id);
  const isQute = isQuteBody(bike.vType);
  G.riderPivot.position.set(0, isQute ? 1.33 : 1.56, isQute ? -0.14 : 0.35);
  G.camera.position.set(0, profile.height + G.accelPitchOffset * 0.35, 0);
  G.camera.fov = profile.fov;
  G.camera.aspect = innerWidth / innerHeight;
  G.camera.updateProjectionMatrix();
}

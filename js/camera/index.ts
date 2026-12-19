import * as THREE from 'three';
import type { BikeStats } from '../game-state.d.ts';
import { G } from '../state.js';
import { createDashboard } from './dashboard.js';
import { createFollow } from './follow.js';
import {
  applyCamProfileToCamera,
  getCamProfile,
  loadCamProfiles,
  saveCamProfiles
} from './profile.js';
import { createCameraSettings } from './settings.js';

/** Камера: профиль, следование, приборка и экран настроек — четыре файла, одна точка входа. */
export function initCamera(): void {
  G.camPosSmooth = new THREE.Vector3(0, 3.1, 6.4);
  G.camLookSmooth = new THREE.Vector3(0, 1.2, -32);
  G.runIntro = 0;

  const camProfiles = loadCamProfiles();
  const readProfile = (bikeId?: string) => getCamProfile(camProfiles, bikeId);
  const writeProfiles = () => saveCamProfiles(camProfiles);
  const applyProfile = (bike: BikeStats) => applyCamProfileToCamera(camProfiles, bike);

  const follow = createFollow(readProfile);
  G.syncVehicleAndCameraVisibility = follow.syncVehicleAndCameraVisibility;
  G.toggleCameraMode = follow.toggleCameraMode;
  G.updateFollowCamera = follow.updateFollowCamera;

  G.updateCockpitDashboard = createDashboard();

  const settings = createCameraSettings({
    camProfiles,
    getCamProfile: readProfile,
    saveCamProfiles: writeProfiles,
    applyCamProfileToCamera: applyProfile
  });
  G.renderCameraPreview = settings.renderCameraPreview;
  G.leaveCameraSettings = settings.leaveCameraSettings;
  G.renderCameraSettings = settings.renderCameraSettings;
}

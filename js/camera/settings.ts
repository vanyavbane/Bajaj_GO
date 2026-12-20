import { button, page, slider } from '@bajajgo/design';
import * as THREE from 'three';
import { resolveVehicleProfile } from '../engine/ride/chassis.js';
import { isQuteBody } from '../engine/ride/vehicle.js';
import type { BikeStats } from '../game-state.d.ts';
import { G } from '../state.js';
import { showScreen } from '../ui/screen.js';
import {
  CAM_FOV_DEFAULT, CAM_FOV_MAX, CAM_FOV_MIN,
  CAM_HEIGHT_DEFAULT, CAM_HEIGHT_MAX, CAM_HEIGHT_MIN,
  type CamProfile, type CamProfilesMap
} from './profile.js';

export interface CameraSettingsDeps {
  camProfiles: CamProfilesMap;
  getCamProfile: (bikeId?: string) => CamProfile;
  saveCamProfiles: () => void;
  applyCamProfileToCamera: (bike: BikeStats) => void;
}

export interface CameraSettingsApi {
  renderCameraPreview: (now: number) => void;
  leaveCameraSettings: () => void;
  renderCameraSettings: (returnFn?: () => void) => void;
}

/**
 * Экран «Камера · первое лицо» и маленький живой предпросмотр.
 * Профиль читает и пишет переданный объект, камеру в заезде не ведёт.
 */
export function createCameraSettings({
  camProfiles,
  getCamProfile,
  saveCamProfiles,
  applyCamProfileToCamera
}: CameraSettingsDeps): CameraSettingsApi {
  const $ = G.$;
  const clamp = G.clamp;

  let camPreviewRenderer: THREE.WebGLRenderer | null = null;
  let camPreviewReturn: (() => void) | null = null;
  let camPreviewLastFrame = 0;
  let camPreviewW = 0;
  let camPreviewH = 0;
  let draftCamFov = CAM_FOV_DEFAULT;
  let draftCamHeight = CAM_HEIGHT_DEFAULT;
  G.camPreviewActive = false;

  const prevPos = new THREE.Vector3();
  const prevRot = new THREE.Euler();
  const prevPivot = new THREE.Vector3();

  function ensureCamPreviewRenderer(): THREE.WebGLRenderer | null {
    if (camPreviewRenderer) return camPreviewRenderer;
    try {
      camPreviewRenderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
      camPreviewRenderer.setPixelRatio(1);
      camPreviewRenderer.outputColorSpace = THREE.SRGBColorSpace;
      camPreviewRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      camPreviewRenderer.shadowMap.enabled = false;
    } catch {
      camPreviewRenderer = null;
    }
    return camPreviewRenderer;
  }

  // Лёгкий предпросмотр: та же сцена и модели, но рендер в маленький canvas
  // с ограничением ~30 fps. Камера временно ставится в кокпит выбранной техники.
  function renderCameraPreview(now: number): void {
    if (now - camPreviewLastFrame < 33) return;
    const container = document.getElementById('cam-preview');
    if (!container) return;
    const w = Math.floor(container.clientWidth);
    const h = Math.floor(container.clientHeight);
    if (w < 8 || h < 8) return;
    const pr = ensureCamPreviewRenderer();
    if (!pr) return;

    camPreviewLastFrame = now;
    if (pr.domElement.parentElement !== container) container.appendChild(pr.domElement);
    if (camPreviewW !== w || camPreviewH !== h) {
      camPreviewW = w;
      camPreviewH = h;
      pr.setSize(w, h, false);
    }

    const bike = G.selectedBike();
    const isQute = isQuteBody(bike.vType);
    const seat = resolveVehicleProfile(bike);

    const prevParent = G.camera.parent;
    prevPos.copy(G.camera.position);
    prevRot.copy(G.camera.rotation);
    const prevFov = G.camera.fov;
    const prevAspect = G.camera.aspect;
    prevPivot.copy(G.riderPivot.position);
    const previewHadLayer1 = G.camera.layers.isEnabled(1);
    // Кокпит живёт на слое 1 — для предпросмотра включаем его вручную.
    G.camera.layers.enable(1);

    if (G.camera.parent !== G.riderPivot) G.riderPivot.add(G.camera);
    G.riderPivot.position.set(0, seat.seatHeightM, seat.seatForwardM);
    G.camera.position.set(0, draftCamHeight, 0);
    G.camera.rotation.set(0, 0, 0);
    G.camera.fov = draftCamFov;
    G.camera.aspect = w / h;
    G.camera.updateProjectionMatrix();

    // Показываем кокпит нужной техники и убираем кузов игрока из кадра.
    const visBikeCockpit = G.bikeCockpitGroup.visible;
    const visQuteCockpit = G.quteCockpitGroup.visible;
    const visThirdBody = G.bikeThirdPersonBody.visible;
    const visQuteExterior = G.quteExteriorGroup.visible;
    G.bikeCockpitGroup.visible = !isQute;
    G.quteCockpitGroup.visible = isQute;
    G.bikeThirdPersonBody.visible = false;
    G.quteExteriorGroup.visible = false;

    pr.render(G.scene, G.camera);

    G.bikeCockpitGroup.visible = visBikeCockpit;
    G.quteCockpitGroup.visible = visQuteCockpit;
    G.bikeThirdPersonBody.visible = visThirdBody;
    G.quteExteriorGroup.visible = visQuteExterior;

    G.riderPivot.position.copy(prevPivot);
    if (prevParent) prevParent.add(G.camera);
    G.camera.position.copy(prevPos);
    G.camera.rotation.copy(prevRot);
    G.camera.fov = prevFov;
    G.camera.aspect = prevAspect;
    if (!previewHadLayer1) G.camera.layers.disable(1);
    G.camera.updateProjectionMatrix();
    G.camera.updateMatrixWorld(true);
  }

  function leaveCameraSettings(): void {
    G.camPreviewActive = false;
    if (camPreviewRenderer && camPreviewRenderer.domElement.parentElement) {
      camPreviewRenderer.domElement.parentElement.removeChild(camPreviewRenderer.domElement);
    }
    // Возвращаем экран в корректное состояние, чтобы Esc снова работал
    // как пауза/возврат, а не как повторный выход из настроек.
    G.currentScreen = (G.started && !G.ended) ? 'playing' : 'main';
    const fn = camPreviewReturn;
    camPreviewReturn = null;
    if (fn) fn();
  }

  function renderCameraSettings(returnFn?: () => void): void {
    G.currentScreen = 'camsettings';
    camPreviewReturn = returnFn || G.renderMainMenu;
    G.camPreviewActive = true;
    camPreviewLastFrame = 0;

    const b = G.selectedBike();
    const profile = getCamProfile(b.id);
    draftCamFov = profile.fov;
    draftCamHeight = profile.height;

    showScreen('page', page({
      title: 'Камера · первое лицо',
      crumb: 'Меню',
      backId: 'cam-back',
      note: `Профиль: <b>${b.name}</b> · только для кокпита`,
      actions: button({ id: 'cam-reset', icon: 'arrow-counterclockwise', label: 'По умолчанию' })
        + button({ id: 'cam-apply', variant: 'primary', icon: 'check-lg', label: 'Применить' }),
      body: `
        <div class="cam-settings-body">
          <div class="cam-settings-col">
            ${slider({
              id: 'cam-fov',
              valueId: 'cam-fov-val',
              label: 'Угол обзора (FOV)',
              min: CAM_FOV_MIN,
              max: CAM_FOV_MAX,
              step: 1,
              value: Math.round(draftCamFov),
              suffix: '°',
              hint: `${CAM_FOV_MIN}° — узкий кадр · ${CAM_FOV_MAX}° — широкий обзор`
            })}
            ${slider({
              id: 'cam-height',
              valueId: 'cam-height-val',
              label: 'Высота камеры',
              min: CAM_HEIGHT_MIN,
              max: CAM_HEIGHT_MAX,
              step: 0.05,
              value: draftCamHeight.toFixed(2),
              suffix: ' м',
              hint: `${CAM_HEIGHT_MIN.toFixed(2)} м — ниже · +${CAM_HEIGHT_MAX.toFixed(2)} м — выше`
            })}
            <div class="cam-status" id="cam-status"></div>
          </div>
          <div class="cam-settings-col cam-preview-col">
            <div class="cam-preview-wrap">
              <wa-badge class="cam-preview-tag" variant="brand" appearance="outlined">LIVE · КОКПИТ</wa-badge>
              <div id="cam-preview"></div>
            </div>
          </div>
        </div>`
    }));

    const fovEl = $('cam-fov') as HTMLInputElement;
    const heightEl = $('cam-height') as HTMLInputElement;
    const statusEl = $('cam-status');

    fovEl.addEventListener('input', () => {
      draftCamFov = clamp(Number(fovEl.value), CAM_FOV_MIN, CAM_FOV_MAX);
      $('cam-fov-val').textContent = String(Math.round(draftCamFov));
      statusEl.textContent = '';
      statusEl.className = 'cam-status';
    });

    heightEl.addEventListener('input', () => {
      draftCamHeight = clamp(Number(heightEl.value), CAM_HEIGHT_MIN, CAM_HEIGHT_MAX);
      $('cam-height-val').textContent = draftCamHeight.toFixed(2);
      statusEl.textContent = '';
      statusEl.className = 'cam-status';
    });

    $('cam-apply').addEventListener('click', () => {
      camProfiles[b.id] = { fov: draftCamFov, height: draftCamHeight };
      saveCamProfiles();
      applyCamProfileToCamera(b);
      statusEl.textContent = `Сохранено для ${b.name}`;
      statusEl.className = 'cam-status';
    });

    $('cam-reset').addEventListener('click', () => {
      delete camProfiles[b.id];
      const defaults = getCamProfile(b.id);
      draftCamFov = defaults.fov;
      draftCamHeight = defaults.height;
      fovEl.value = String(Math.round(draftCamFov));
      heightEl.value = draftCamHeight.toFixed(2);
      $('cam-fov-val').textContent = String(Math.round(draftCamFov));
      $('cam-height-val').textContent = draftCamHeight.toFixed(2);
      saveCamProfiles();
      applyCamProfileToCamera(b);
      statusEl.textContent = 'Сброшено по умолчанию';
      statusEl.className = 'cam-status';
    });

    $('cam-back').addEventListener('click', leaveCameraSettings);
  }
  return { renderCameraPreview, leaveCameraSettings, renderCameraSettings };
}

/* =========================================================================
 * UI: КАМЕРА · ПЕРВОЕ ЛИЦО — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Настройка угла обзора (FOV) и высоты камеры кокпита для каждого байка
 * с живым предпросмотром из основного рендерера (#cam-preview).
 * ========================================================================= */
import { Check, RotateCcw } from 'lucide-react';
import * as THREE from 'three';
import { RichText } from '@/ui/components/RichText.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { SettingSlider } from '@/ui/components/ui/slider.js';
import { selectedBike } from '../catalog.js';
import { resolveVehicleProfile } from '../engine/ride/chassis.js';
import { isQuteBody } from '../engine/ride/vehicle.js';
import { t } from '../i18n/index.js';
import { bikeName } from '../i18n/world.js';
import { bikeCockpitGroup } from '../models/cockpit/bikes.js';
import { riderPivot } from '../models/cockpit/index.js';
import { quteCockpitGroup } from '../models/cockpit/qute.js';
import { bikeThirdPersonBody, riderSeat, showThirdPersonBike } from '../models/motorcycle/index.js';
import { quteExteriorGroup } from '../models/qute.js';
import { postFx } from '../postfx/index.js';
import { G } from '../state.js';
import { registerScreenRedraw, showReactPage } from '../ui/screen.js';
import {
  CAM_FOV_DEFAULT,
  CAM_FOV_MAX,
  CAM_FOV_MIN,
  CAM_HEIGHT_DEFAULT,
  CAM_HEIGHT_MAX,
  CAM_HEIGHT_MIN,
} from './limits.js';
import { applyCamProfileToCamera, camProfiles, getCamProfile, saveCamProfiles } from './profile.js';

export let camPreviewActive = false;

let camPreviewReturn: (() => void) | null = null;
let camPreviewDrawn = '';
let camPreviewCanvas: HTMLCanvasElement | null = null;
let draftCamFov = CAM_FOV_DEFAULT;
let draftCamHeight = CAM_HEIGHT_DEFAULT;

const prevPos = new THREE.Vector3();
const prevRot = new THREE.Euler();
const prevPivot = new THREE.Vector3();

/** Кадр из кокпита с черновым профилем, скопированный в окошко #cam-preview. */
export function renderCameraPreview(): void {
  const container = document.getElementById('cam-preview');
  if (!container) return;
  const w = Math.floor(container.clientWidth);
  const h = Math.floor(container.clientHeight);
  const key = `${w}x${h}:${draftCamFov}:${draftCamHeight}`;
  if (w < 8 || h < 8 || key === camPreviewDrawn) return;
  camPreviewDrawn = key;
  const canvas = (camPreviewCanvas ??= document.createElement('canvas'));
  if (canvas.parentElement !== container) container.appendChild(canvas);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);

  const bike = selectedBike();
  const isQute = isQuteBody(bike.vType);
  const seat = resolveVehicleProfile(bike);

  const prevParent = G.camera.parent;
  prevPos.copy(G.camera.position);
  prevRot.copy(G.camera.rotation);
  const prevFov = G.camera.fov;
  const prevAspect = G.camera.aspect;
  prevPivot.copy(riderPivot.position);

  if (G.camera.parent !== riderPivot) riderPivot.add(G.camera);
  riderPivot.position.set(0, seat.seatHeightM, seat.seatForwardM);
  G.camera.position.set(0, draftCamHeight, 0);
  G.camera.rotation.set(0, 0, 0);
  G.camera.fov = draftCamFov;
  G.camera.aspect = w / h;
  G.camera.updateProjectionMatrix();

  const visBikeCockpit = bikeCockpitGroup.visible;
  const visQuteCockpit = quteCockpitGroup.visible;
  const visThirdBody = bikeThirdPersonBody.visible;
  const visQuteExterior = quteExteriorGroup.visible;
  bikeCockpitGroup.visible = !isQute;
  quteCockpitGroup.visible = isQute;
  const visRider = riderSeat.visible;
  showThirdPersonBike(false);
  riderSeat.visible = false;
  quteExteriorGroup.visible = false;

  postFx.snapshot(canvas);

  bikeCockpitGroup.visible = visBikeCockpit;
  quteCockpitGroup.visible = visQuteCockpit;
  showThirdPersonBike(visThirdBody);
  riderSeat.visible = visRider;
  quteExteriorGroup.visible = visQuteExterior;

  riderPivot.position.copy(prevPivot);
  if (prevParent) prevParent.add(G.camera);
  G.camera.position.copy(prevPos);
  G.camera.rotation.copy(prevRot);
  G.camera.fov = prevFov;
  G.camera.aspect = prevAspect;
  G.camera.updateProjectionMatrix();
  G.camera.updateMatrixWorld(true);
}

function leaveCameraSettings(): void {
  camPreviewActive = false;
  camPreviewCanvas?.remove();
  const fn = camPreviewReturn;
  camPreviewReturn = null;
  if (fn) fn();
}

export function renderCameraSettings(returnFn: () => void): void {
  camPreviewReturn = returnFn;
  camPreviewActive = true;
  camPreviewDrawn = '';
  const profile = getCamProfile(selectedBike().id);
  draftCamFov = profile.fov;
  draftCamHeight = profile.height;
  drawCameraSettings();
}

function drawCameraSettings(status = ''): void {
  registerScreenRedraw(() => drawCameraSettings(status));
  const b = selectedBike();
  const apply = () => {
    camProfiles[b.id] = { fov: draftCamFov, height: draftCamHeight };
    saveCamProfiles();
    applyCamProfileToCamera(b);
    drawCameraSettings(t('camSaved', { name: bikeName(b) }));
  };
  const reset = () => {
    delete camProfiles[b.id];
    const defaults = getCamProfile(b.id);
    draftCamFov = defaults.fov;
    draftCamHeight = defaults.height;
    saveCamProfiles();
    applyCamProfileToCamera(b);
    drawCameraSettings(t('camResetDone'));
  };

  showReactPage('camsettings', {
    title: t('camTitle'),
    onBack: leaveCameraSettings,
    note: <RichText k="camProfile" params={{ name: bikeName(b) }} />,
    actions: (
      <>
        <Button variant="outline" onClick={reset}>
          <RotateCcw />
          <span>{t('camDefault')}</span>
        </Button>
        <Button variant="default" onClick={apply}>
          <Check />
          <span>{t('camApply')}</span>
        </Button>
      </>
    ),
    body: (
      <div className="grid gap-5 md:grid-cols-[minmax(280px,360px)_1fr]">
        <div className="flex flex-col gap-3">
          <SettingSlider
            label={t('camAngle')}
            min={CAM_FOV_MIN}
            max={CAM_FOV_MAX}
            value={draftCamFov}
            suffix="°"
            reset={CAM_FOV_DEFAULT}
            hint={t('camAngleHint', { min: CAM_FOV_MIN, max: CAM_FOV_MAX })}
            onInput={(value) => {
              draftCamFov = value;
              const statusEl = document.querySelector<HTMLElement>('.cam-status');
              if (statusEl) statusEl.textContent = '';
            }}
          />
          <SettingSlider
            label={t('camHeight')}
            min={CAM_HEIGHT_MIN}
            max={CAM_HEIGHT_MAX}
            step={0.05}
            value={draftCamHeight}
            format={(value) => value.toFixed(2)}
            suffix={` ${t('unitM')}`}
            reset={CAM_HEIGHT_DEFAULT}
            hint={t('camHeightHint', { min: CAM_HEIGHT_MIN.toFixed(2), max: CAM_HEIGHT_MAX.toFixed(2) })}
            onInput={(value) => {
              draftCamHeight = value;
              const statusEl = document.querySelector<HTMLElement>('.cam-status');
              if (statusEl) statusEl.textContent = '';
            }}
          />
          <div className="cam-status min-h-5 text-xs font-medium text-ok">{status}</div>
        </div>

        <Card className="relative flex min-h-[260px] flex-col overflow-hidden p-0">
          <Badge
            variant="default"
            className="pointer-events-none absolute top-3 left-3 z-10 bg-background/80 backdrop-blur-md"
          >
            LIVE · {t('hudCam')}
          </Badge>
          <div
            id="cam-preview"
            className="h-full min-h-[260px] w-full [&_canvas]:block [&_canvas]:h-full [&_canvas]:w-full"
          />
        </Card>
      </div>
    ),
  });
}

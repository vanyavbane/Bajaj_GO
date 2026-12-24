import { dressPlayerVehicle, yuraUnderGlowLight } from '../bike.js';
import { saveCameraMode, selectedBike } from '../catalog.js';
import { crash } from '../crash/state.js';
import { applyBikeCustomization } from '../customization/apply.js';
import { showPlayerStickers } from '../customization/stickers3d.js';
import { getBikeCustomization } from '../customization/store.js';
import { clamp } from '../engine/math.js';
import type { VehicleHandlingProfile } from '../engine/ride/chassis.js';
import { bikePaint, isQuteBody, isYuraType } from '../engine/ride/vehicle.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { bikeCockpitGroup } from '../models/cockpit/bikes.js';
import { quteCockpitGroup, quteYuraInteriorNeon } from '../models/cockpit/qute.js';
import { bikeChassisGroup, riderSeat, showThirdPersonBike } from '../models/motorcycle/index.js';
import { accentMat, tankMat } from '../models/playerMaterials.js';
import { quteExteriorGroup, yuraTuningGroup } from '../models/qute.js';
import { bodycamSettings, saveBodycam } from '../render/graphicsState.js';
import { G } from '../state.js';
import { updateChaseCamera } from './chase.js';
import { updateCockpitCamera } from './cockpit.js';
import { updateCrashCamera } from './crash.js';

const $ = G.$;

function bodycamActive(isWalker: boolean): boolean {
  return !isWalker && bodycamSettings.enabled && (bodycamSettings.firstPerson || G.cameraMode === 'cockpit');
}

export function syncVehicleAndCameraVisibility(forceMenuThirdPerson = false): void {
  const b = selectedBike();
  const isQute = isQuteBody(b.vType);
  const isYura = isYuraType(b.vType);
  const isWalker = isWalkerBike(b);
  // После аварии гонщик и байк видны снаружи, какой бы вид ни был в заезде.
  const bodycam = crash.phase === 'ride' && bodycamActive(isWalker);
  const customization = getBikeCustomization(b.id);

  tankMat.color.setHex(bikePaint(b, customization));
  accentMat.color.setHex(b.accent);

  dressPlayerVehicle(b);
  applyBikeCustomization();

  // Бодикам — это первое лицо даже если глобально выбран режим third.
  const effectiveThirdPerson = bodycam ? false : isWalker || forceMenuThirdPerson || G.cameraMode === 'third';
  showPlayerStickers(effectiveThirdPerson && !isQute && !isWalker);

  riderSeat.visible = effectiveThirdPerson && !isQute;
  if (isQute) {
    bikeChassisGroup.visible = false;
    quteExteriorGroup.visible = effectiveThirdPerson;
    yuraTuningGroup.visible = isYura;
    bikeCockpitGroup.visible = false;
    quteCockpitGroup.visible = !effectiveThirdPerson;
    quteYuraInteriorNeon.visible = isYura;
    yuraUnderGlowLight.intensity = isYura ? 6.5 : 0;
  } else {
    quteExteriorGroup.visible = false;
    quteCockpitGroup.visible = false;
    bikeChassisGroup.visible = !isWalker;
    showThirdPersonBike(effectiveThirdPerson);
    bikeCockpitGroup.visible = !effectiveThirdPerson;
    yuraUnderGlowLight.intensity = 0;
  }

  const tpHud = $('tp-hud');
  const badgeCam = $('badge-cam');
  const hintSub = $('hint-sub');
  // Класс на HUD переставляет блок состояния: в третьем лице он над
  // спидометром, в кокпите — в левом нижнем углу.
  $('hud').classList.toggle('third-person', effectiveThirdPerson);
  if (G.started && !G.ended) {
    tpHud.hidden = !effectiveThirdPerson;
    if (badgeCam) {
      const camLabel = badgeCam.querySelector('span');
      if (camLabel) {
        camLabel.textContent = isWalker ? 'Бег' : bodycam ? 'Bodycam' : effectiveThirdPerson ? '3-е лицо' : 'Кокпит';
      }
    }
    if (hintSub) {
      hintSub.textContent = isWalker
        ? 'Пешком · вид от третьего лица'
        : bodycam
          ? 'Bodycam · вид от первого лица'
          : 'T — сменить вид';
    }
  } else {
    tpHud.hidden = true;
  }
}

/** Бейдж вида камеры: только на 2.5 с после переключения, не висит постоянно. */
let camBadgeTimer = 0;
function flashCamBadge(): void {
  const badge = $('badge-cam');
  if (!badge || !G.started || G.ended) return;
  badge.hidden = false;
  window.clearTimeout(camBadgeTimer);
  camBadgeTimer = window.setTimeout(() => {
    badge.hidden = true;
  }, 2500);
}

export function toggleCameraMode(): void {
  if (isWalkerBike(selectedBike())) return;
  // Режим bodycam — это первый человек: переключение возвращает к третьему лицу.
  if (bodycamSettings.enabled && bodycamSettings.firstPerson) {
    bodycamSettings.firstPerson = false;
    G.cameraMode = 'third';
    saveBodycam();
    saveCameraMode();
    syncVehicleAndCameraVisibility(!G.started || G.ended);
    return;
  }
  G.cameraMode = G.cameraMode === 'cockpit' ? 'third' : 'cockpit';
  saveCameraMode();
  syncVehicleAndCameraVisibility(!G.started || G.ended);
  flashCamBadge();
}

/** Крен камеры от дуги дороги, рад. */
let curveRoll = 0;
let bodycamT = 0;
/** Старт заезда: 1 — экспозиция притушена, за секунду сходит к 0. */
let runIntro = 0;

export function startRunIntro(): void {
  runIntro = 1;
}

/** Старт заезда выходит из темноты. */
function fadeIn(intro: number): void {
  if (!G.renderer || !G.graphics) return;
  const exposure = G.graphics.exposure * (1 - 0.55 * intro);
  if (G.renderer.toneMappingExposure !== exposure) G.renderer.toneMappingExposure = exposure;
}

/** Крен в поворотах: сглаживание убирает дрожь и не даёт камере прыгать на стыках биомов. */
function stepCurveRoll(dt: number, driving: boolean): void {
  let target = 0;
  if (driving) {
    const speedFactor = clamp(G.speed / 65, 0.25, 1.0);
    target = clamp(-G.roads.embed(G.playerS, G.laneOffset).curvature * 2.6, -0.024, 0.024) * speedFactor;
  }
  curveRoll += (target - curveRoll) * Math.min(1, dt * 3.5);
}

export function updateFollowCamera(dt: number, handling: Readonly<VehicleHandlingProfile>): void {
  bodycamT += dt;
  const isWalker = isWalkerBike(selectedBike());
  const bodycam = bodycamActive(isWalker);
  const driving = G.started && !G.ended;
  if (driving) runIntro = Math.max(0, runIntro - dt / 0.95);
  const intro = driving ? runIntro : 0;
  fadeIn(intro);
  if (crash.phase !== 'ride') {
    updateCrashCamera(dt);
    return;
  }
  stepCurveRoll(dt, driving);
  const thirdPerson = !bodycam && (isWalker || !driving || G.cameraMode === 'third');
  if (thirdPerson) updateChaseCamera(dt, { isWalker, roll: curveRoll, intro });
  else updateCockpitCamera({ handling, bodycam, roll: curveRoll, time: bodycamT });
}

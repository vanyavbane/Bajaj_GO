import { dressPlayerVehicle, yuraUnderGlowLight } from '../bike.js';
import { saveCameraMode, selectedBike } from '../catalog.js';
import { crash } from '../crash/state.js';
import { applyBikeCustomization } from '../customization/apply.js';
import { showPlayerStickers } from '../customization/stickers3d.js';
import { getBikeCustomization } from '../customization/store.js';
import { bodycamShake } from '../engine/graphics/bodycam.js';
import { clamp, lerp } from '../engine/math.js';
import { type ChaseLat, chasePoint, stepChaseLat } from '../engine/ride/chaseLat.js';
import type { VehicleHandlingProfile } from '../engine/ride/chassis.js';
import { bikePaint, isQuteBody, isYuraType } from '../engine/ride/vehicle.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { motion } from '../loop/state.js';
import { bikeCockpitGroup } from '../models/cockpit/bikes.js';
import { riderPivot } from '../models/cockpit/index.js';
import { quteCockpitGroup, quteYuraInteriorNeon } from '../models/cockpit/qute.js';
import { bikeChassisGroup, riderSeat, showThirdPersonBike } from '../models/motorcycle/index.js';
import { accentMat, tankMat } from '../models/playerMaterials.js';
import { quteExteriorGroup, yuraTuningGroup } from '../models/qute.js';
import { bodycamSettings, saveBodycam } from '../render/graphicsState.js';
import { G } from '../state.js';
import { updateCrashCamera } from './crash.js';
import { camLookSmooth, camPosSmooth } from './index.js';
import { getCamProfile } from './profile.js';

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

let camBiomeRoll = 0;
let chase: ChaseLat = { lat: 0, axis: 0 };
let chaseShift = 0;
let bodycamT = 0;
/** Старт заезда: 1 — экспозиция притушена, за секунду сходит к 0. */
let runIntro = 0;

export function startRunIntro(): void {
  runIntro = 1;
}

export function updateFollowCamera(dt: number, handling: Readonly<VehicleHandlingProfile>): void {
  bodycamT += dt;
  const isWalker = isWalkerBike(selectedBike());
  const bodycam = bodycamActive(isWalker);
  const useThirdPersonCam = bodycam ? false : isWalker || !G.started || G.ended || G.cameraMode === 'third';

  // Крен в поворотах: читаем кривизну профиля дороги.
  // Сглаживание ~6/с убирает дрожь и не даёт камере прыгать на стыках биомов.
  const driving = G.started && !G.ended;
  if (driving) runIntro = Math.max(0, runIntro - dt / 0.95);
  const intro = driving ? runIntro : 0;
  if (G.renderer && G.graphics) {
    const exposure = G.graphics.exposure * (1 - 0.55 * intro);
    if (G.renderer.toneMappingExposure !== exposure) G.renderer.toneMappingExposure = exposure;
  }
  if (crash.phase !== 'ride') {
    updateCrashCamera(dt);
    return;
  }
  let targetRoll = 0;
  if (driving) {
    const speedFactor = clamp(G.speed / 65, 0.25, 1.0);
    targetRoll = clamp(-G.roads.embed(G.playerS, G.laneOffset).curvature * 2.6, -0.024, 0.024) * speedFactor;
  }
  camBiomeRoll += (targetRoll - camBiomeRoll) * Math.min(1, dt * 3.5);

  if (!useThirdPersonCam) {
    if (G.camera.parent !== riderPivot) riderPivot.add(G.camera);
    const profile = getCamProfile(G.selectedBikeId);
    const bc = bodycam ? bodycamSettings : null;
    const shake = bc ? bodycamShake(bc.shake || 0) : null;
    const t = bodycamT;
    const stuntPitch = G.started && !G.ended && G.stunt ? G.stunt.pitch : 0;
    const stuntY = stuntPitch > 0 ? stuntPitch * 0.1 : stuntPitch * 0.08;
    const stuntZ = stuntPitch > 0 ? -stuntPitch * 0.08 : -stuntPitch * 0.06;
    // Камера уже наклонена вместе с байком: гонщик возвращает взгляд к дороге.
    const stuntCamPitch = -stuntPitch * 0.6;
    riderPivot.position.set(0, handling.seatHeightM + stuntY, handling.seatForwardM + stuntZ);

    const susp = G.suspension;
    const physLean = typeof motion.leanAngle === 'number' && Number.isFinite(motion.leanAngle) ? motion.leanAngle : 0;
    let px = 0;
    let py = profile.height + G.accelPitchOffset * 0.35 + (susp ? susp.heave * 0.25 : 0);
    let pz = bodycam ? 0.05 : 0;
    let rx = G.accelPitchOffset * 0.4 + stuntCamPitch + (susp ? susp.pitch * 0.25 : 0);
    let ry = 0;
    // Стабилизация горизонта задаётся профилем шасси: мотоциклист держит горизонт (68%),
    // в автомобиле кабина мягко кренится вместе с кузовом (15%).
    let rz = physLean * handling.cockpitHorizonKeep + camBiomeRoll * 0.5;
    if (bc && shake) {
      // Лёгкое «рукопожатие» — только синусы, без резких скачков.
      px += Math.sin(t * 7.2) * shake.pos * 0.45 + Math.cos(t * 11.3) * shake.pos * 0.2;
      py += Math.sin(t * 5.8) * shake.breath + Math.cos(t * 9.7) * shake.pos * 0.25;
      pz += Math.sin(t * 6.1) * shake.pos * 0.15;
      rx += Math.sin(t * 4.9) * shake.rot + Math.cos(t * 8.4) * shake.rot * 0.35;
      ry += Math.sin(t * 3.7) * shake.rot * 0.45;
      rz += Math.cos(t * 5.3) * shake.rot * 0.4;
    }
    G.camera.position.set(px, py, pz);
    G.camera.rotation.set(rx, ry, rz);
    const targetFov = bc ? clamp(Number(bc.fov) || 85, 60, 160) : profile.fov;
    if (Math.abs(G.camera.fov - targetFov) > 0.01) {
      G.camera.fov = targetFov;
      G.camera.aspect = innerWidth / innerHeight;
      G.camera.updateProjectionMatrix();
    }
  } else {
    // Из кокпита камера выходит сразу на место: пока игрок смотрел из-за руля,
    // её точка осталась там, где он туда сел.
    let snap = G.camera.parent !== G.scene;
    if (snap) G.scene.add(G.camera);
    // Вид от третьего лица фиксированный — профиль кокпита не применяется.
    if (Math.abs(G.camera.fov - 75) > 0.01) {
      G.camera.fov = 75;
      G.camera.aspect = innerWidth / innerHeight;
      G.camera.updateProjectionMatrix();
    }

    const isMenuView = !G.started && !G.ended;
    const speedPullback = clamp(G.speed / 220, 0, 1.35);
    const jumpPullback = G.jumpState.airborne ? clamp(G.jumpState.height * 0.55, 0, 2.2) : 0;
    // Пешего снимаем ближе и ниже: иначе бегун теряется в кадре,
    // рассчитанном на мотоцикл с его габаритами и высокой скоростью.
    const distBehind = isWalker
      ? isMenuView
        ? 3.8
        : 3.4 + speedPullback
      : (isMenuView ? 6.6 : 6.1 + speedPullback + jumpPullback) + intro * 2.6;
    const heightAboveRoad = isWalker
      ? isMenuView
        ? 2.05
        : 1.9
      : (isMenuView ? 3.35 : 3.05 + G.jumpState.height * 0.72 + clamp(G.speed / 320, 0, 0.45)) + intro * 1.15;

    const camS = G.playerS - distBehind;
    // После телепорта и нового заезда — тоже сразу.
    snap ||= camPosSmooth.distanceToSquared(G.bikeRoot.position) > 2500;
    if (snap) {
      chase = { lat: G.laneOffset, axis: 0 };
    } else {
      // Боковое смещение камеры сглаживается мягче байка: сначала смещается мотоцикл,
      // затем камера плавно подтягивается за ним — без маятника и укачивания.
      chase = stepChaseLat(chase, G.laneOffset, G.roads.latShift - chaseShift, dt);
    }
    chaseShift = G.roads.latShift;
    const camLatLogical = chasePoint(chase, isMenuView ? 0.82 : 0.78) + (isMenuView ? -1.4 : 0);
    // lat байка — в кадре его дороги; позади после съезда может лежать другая дорога.
    const camLat = G.roads.carry(camLatLogical, camS);
    const camPose = G.roads.embed(camS, camLat);
    const minSafeY = G.roads.y(camS) + (isWalker ? 1.3 : 1.85);
    const targetCamX = camPose.x;
    const targetCamZ = camPose.z;
    const targetCamY = Math.max(minSafeY, G.roads.y(G.playerS) + heightAboveRoad);

    // Место и взгляд догоняют байк вместе: поставить на место только камеру —
    // и она на миг смотрит назад.
    const followRate = snap ? 1 : Math.min(1, dt * 8.5);
    camPosSmooth.x = lerp(camPosSmooth.x, targetCamX, followRate);
    camPosSmooth.y = lerp(camPosSmooth.y, targetCamY, followRate);
    camPosSmooth.z = lerp(camPosSmooth.z, targetCamZ, followRate);
    G.camera.position.copy(camPosSmooth);

    const lookAheadS = G.playerS + (isWalker ? (isMenuView ? 8 : 12) : isMenuView ? 42 : 46);
    const lookLatLogical = chasePoint(chase, isWalker ? 0.2 : isMenuView ? 0.35 : 0.42);
    const lookLat = G.roads.carry(lookLatLogical, lookAheadS);
    const lookPose = G.roads.embed(lookAheadS, lookLat);
    const targetLookX = lookPose.x;
    const targetLookZ = lookPose.z;
    const targetLookY = G.roads.y(lookAheadS) + (isWalker ? 1.1 : 1.25) + G.jumpState.height * 0.25;

    camLookSmooth.x = lerp(camLookSmooth.x, targetLookX, followRate);
    camLookSmooth.y = lerp(camLookSmooth.y, targetLookY, followRate);
    camLookSmooth.z = lerp(camLookSmooth.z, targetLookZ, followRate);

    G.camera.lookAt(camLookSmooth);
    G.camera.rotation.z += -G.steerVisual * 0.01 + camBiomeRoll;
  }
}

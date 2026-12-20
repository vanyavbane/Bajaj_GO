import { bodycamShake } from '../engine/graphics/bodycam.js';
import type { VehicleHandlingProfile } from '../engine/ride/chassis.js';
import { bikePaint, isQuteBody, isYuraType } from '../engine/ride/vehicle.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { G } from '../state.js';
import type { CamProfile } from './profile.js';
import { applyBikeCustomization } from '../customization/index.js';

export interface FollowCameraApi {
  syncVehicleAndCameraVisibility: (forceMenuThirdPerson?: boolean) => void;
  toggleCameraMode: () => void;
  updateFollowCamera: (dt: number, profile: Readonly<VehicleHandlingProfile>) => void;
}

/** Какая модель видна и куда смотрит камера. */
export function createFollow(getCamProfile: (bikeId?: string) => CamProfile): FollowCameraApi {
  const $ = G.$;
  const clamp = G.clamp;
  const lerp = G.lerp;

  function bodycamActive(isWalker: boolean): boolean {
    return !isWalker && !!(G.bodycam && G.bodycam.enabled && (G.bodycam.firstPerson || G.cameraMode === 'cockpit'));
  }

  function syncVehicleAndCameraVisibility(forceMenuThirdPerson = false): void {
    const b = G.selectedBike();
    const isQute = isQuteBody(b.vType);
    const isYura = isYuraType(b.vType);
    const isWalker = isWalkerBike(b);
    const bodycam = bodycamActive(isWalker);
    const customization = G.getBikeCustomization ? G.getBikeCustomization(b.id) : null;

    G.tankMat.color.setHex(bikePaint(b, G.customColors, customization));
    G.accentMat.color.setHex(b.accent);

    G.applyVisualTuningToModel();
    applyBikeCustomization(b.id);

    // Бодикам — это первое лицо даже если глобально выбран режим third.
    const effectiveThirdPerson = bodycam ? false : (isWalker || forceMenuThirdPerson || (G.cameraMode === 'third'));
    if (G.updateBikeStickerVisibility) {
      G.updateBikeStickerVisibility(effectiveThirdPerson && !isQute && !isWalker);
    }

    if (isQute) {
      G.bikeChassisGroup.visible = false;
      G.quteExteriorGroup.visible = effectiveThirdPerson;
      G.yuraTuningGroup.visible = isYura;
      G.bikeCockpitGroup.visible = false;
      G.quteCockpitGroup.visible = !effectiveThirdPerson;
      G.quteYuraInteriorNeon.visible = isYura;
      G.yuraUnderGlowLight.intensity = isYura ? 6.5 : 0;
    } else {
      G.quteExteriorGroup.visible = false;
      G.quteCockpitGroup.visible = false;
      G.bikeChassisGroup.visible = true;
      G.bikeThirdPersonBody.visible = effectiveThirdPerson;
      G.bikeCockpitGroup.visible = !effectiveThirdPerson;
      G.yuraUnderGlowLight.intensity = 0;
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
          camLabel.textContent = isWalker ? 'Бег'
            : bodycam ? 'Bodycam'
            : (effectiveThirdPerson ? '3-е лицо' : 'Кокпит');
        }
      }
      if (hintSub) {
        hintSub.textContent = isWalker ? 'Пешком · вид от третьего лица'
          : bodycam ? 'Bodycam · вид от первого лица'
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
    camBadgeTimer = window.setTimeout(() => { badge.hidden = true; }, 2500);
  }

  function toggleCameraMode(): void {
    if (isWalkerBike(G.selectedBike())) return;
    // Режим bodycam — это первый человек: переключение возвращает к третьему лицу.
    if (G.bodycam && G.bodycam.enabled && G.bodycam.firstPerson) {
      G.bodycam.firstPerson = false;
      G.cameraMode = 'third';
      G.saveBodycam();
      G.saveGarage();
      syncVehicleAndCameraVisibility(!G.started || G.ended);
      return;
    }
    G.cameraMode = (G.cameraMode === 'cockpit') ? 'third' : 'cockpit';
    G.saveGarage();
    syncVehicleAndCameraVisibility(!G.started || G.ended);
    flashCamBadge();
  }

  let camBiomeRoll = 0;
  let camLatSmooth = 0;
  let camLatInit = false;
  let bodycamT = 0;

  function updateFollowCamera(dt: number, handling: Readonly<VehicleHandlingProfile>): void {
    bodycamT += dt;
    const isWalker = isWalkerBike(G.selectedBike());
    const bodycam = bodycamActive(isWalker);
    const useThirdPersonCam = bodycam ? false : (isWalker || (!G.started || G.ended) || (G.cameraMode === 'third'));

    // Крен в поворотах: читаем кривизну профиля дороги.
    // Сглаживание ~6/с убирает дрожь и не даёт камере прыгать на стыках биомов.
    const driving = G.started && !G.ended;
    if (driving && G.runIntro > 0) G.runIntro = Math.max(0, G.runIntro - dt / 0.95);
    const intro = driving ? clamp(G.runIntro || 0, 0, 1) : 0;
    if (G.renderer && G.graphics) {
      const exposure = G.graphics.exposure * (1 - 0.55 * intro);
      if (G.renderer.toneMappingExposure !== exposure) G.renderer.toneMappingExposure = exposure;
    }
    let targetRoll = 0;
    if (driving) {
      const speedFactor = clamp(G.speed / 65, 0.25, 1.0);
      targetRoll = clamp(-G.roads.embed(G.playerS, G.laneOffset).curvature * 2.6, -0.024, 0.024) * speedFactor;
    }
    camBiomeRoll += (targetRoll - camBiomeRoll) * Math.min(1, dt * 3.5);

    if (!useThirdPersonCam) {
      if (G.camera.parent !== G.riderPivot) G.riderPivot.add(G.camera);
      const profile = getCamProfile(G.selectedBikeId);
      const bc = bodycam ? G.bodycam : null;
      const shake = bc ? bodycamShake(bc.shake || 0) : null;
      const t = bodycamT;
      const stuntPitch = (G.started && !G.ended && G.stunt) ? G.stunt.pitch : 0;
      const stuntY = stuntPitch > 0 ? stuntPitch * 0.1 : stuntPitch * 0.08;
      const stuntZ = stuntPitch > 0 ? -stuntPitch * 0.08 : -stuntPitch * 0.06;
      const stuntCamPitch = stuntPitch > 0 ? stuntPitch * 0.32 : stuntPitch * 0.85;
      G.riderPivot.position.set(0, handling.seatHeightM + stuntY, handling.seatForwardM + stuntZ);

      const susp = G.suspension;
      const physLean = typeof G.leanAngle === 'number' && Number.isFinite(G.leanAngle) ? G.leanAngle : 0;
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
      if (G.camera.parent !== G.scene) G.scene.add(G.camera);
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
        ? (isMenuView ? 3.8 : 3.4 + speedPullback)
        : (isMenuView ? 6.6 : (6.1 + speedPullback + jumpPullback)) + intro * 2.6;
      const heightAboveRoad = isWalker
        ? (isMenuView ? 2.05 : 1.9)
        : (isMenuView
          ? 3.35
          : (3.05 + G.jumpState.height * 0.72 + clamp(G.speed / 320, 0, 0.45))) + intro * 1.15;

      const camS = G.playerS - distBehind;
      const distSq = G.camPosSmooth.distanceToSquared(G.bikeRoot.position);
      if (!camLatInit || distSq > 2500) {
        camLatSmooth = G.laneOffset;
        camLatInit = true;
      } else {
        // Боковое смещение камеры сглаживается мягче байка: сначала смещается мотоцикл,
        // затем камера плавно подтягивается за ним — без маятника и укачивания.
        camLatSmooth += (G.laneOffset - camLatSmooth) * Math.min(1, dt * 5.2);
      }
      const camLatLogical = camLatSmooth * (isMenuView ? 0.82 : 0.78) + (isMenuView ? -1.4 : 0);
      // lat байка — в кадре его дороги; позади после съезда может лежать другая дорога.
      const camLat = G.roads.carry(camLatLogical, camS);
      const camPose = G.roads.embed(camS, camLat);
      const minSafeY = G.roadY(camS) + (isWalker ? 1.3 : 1.85);
      const targetCamX = camPose.x;
      const targetCamZ = camPose.z;
      const targetCamY = Math.max(minSafeY, G.roadY(G.playerS) + heightAboveRoad);

      // Ось камеры теперь непрерывна на стыке ленты, поэтому ускорение
      // догона на 30 м только само создавало рывок. Быстрый догон нужен лишь
      // после телепорта, когда камера реально осталась далеко позади.
      const followRate = distSq > 2500 ? 1 : Math.min(1, dt * 8.5);
      G.camPosSmooth.x = lerp(G.camPosSmooth.x, targetCamX, followRate);
      G.camPosSmooth.y = lerp(G.camPosSmooth.y, targetCamY, followRate);
      G.camPosSmooth.z = lerp(G.camPosSmooth.z, targetCamZ, followRate);
      G.camera.position.copy(G.camPosSmooth);

      const lookAheadS = G.playerS + (isWalker ? (isMenuView ? 8 : 12) : (isMenuView ? 42 : 46));
      const lookLatLogical = camLatSmooth * (isWalker ? 0.2 : (isMenuView ? 0.35 : 0.42));
      const lookLat = G.roads.carry(lookLatLogical, lookAheadS);
      const lookPose = G.roads.embed(lookAheadS, lookLat);
      const targetLookX = lookPose.x;
      const targetLookZ = lookPose.z;
      const targetLookY = G.roadY(lookAheadS) + (isWalker ? 1.1 : 1.25) + G.jumpState.height * 0.25;

      G.camLookSmooth.x = lerp(G.camLookSmooth.x, targetLookX, Math.min(1, dt * 8.5));
      G.camLookSmooth.y = lerp(G.camLookSmooth.y, targetLookY, Math.min(1, dt * 8.5));
      G.camLookSmooth.z = lerp(G.camLookSmooth.z, targetLookZ, Math.min(1, dt * 8.5));

      G.camera.lookAt(G.camLookSmooth);
      G.camera.rotation.z += -G.steerVisual * 0.010 + camBiomeRoll;
    }
  }
  return { syncVehicleAndCameraVisibility, toggleCameraMode, updateFollowCamera };
}

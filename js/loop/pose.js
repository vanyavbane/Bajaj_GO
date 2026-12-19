/* =========================================================================
 * ЦИКЛ: ПОСАДКА БАЙКА НА ДОРОГУ И ЖИВАЯ АНИМАЦИЯ УЗЛОВ
 * -------------------------------------------------------------------------
 * Базовая посадка сглаживается отдельно от прыжка, подвески и руля: те
 * слушаются игрока сразу, а курс дороги на стыке не дёргает байк.
 * Здесь же анимируются ход вилки/амортизатора, поворот переднего колеса,
 * стоп-сигнал и наклон/пригибание райдера в поворотах и на скорости.
 * ========================================================================= */
import * as THREE from 'three';
import { STATIC_SAG } from '../engine/ride/suspension.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { G } from '../state.js';

const { clamp } = G;

const _poseTarget = new THREE.Object3D();
const _poseEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _poseExtra = new THREE.Quaternion();
let bikeBaseY = NaN;
let bikeBaseQuat = null;
let bikePoseS = NaN;

export function placePlayer(isQute, dt = 0) {
  // Глубокий живой заклад мотоцикла в поворотах (растёт со скоростью до ~22°),
  // у Qute — умеренный автомобильный крен.
  const maxRollFactor = isQute ? 0.06 : (0.14 + clamp(G.speed / 240, 0, 0.24));
  const leanRoll = -G.steerVisual * maxRollFactor;
  const stuntPitch = G.stunt ? G.stunt.pitch : 0;
  const susp = G.suspension;
  const suspHeave = susp ? susp.heave : 0;
  const suspPitch = susp ? susp.pitch : 0;
  const driftYaw = (G.stunt && G.stunt.mode === 'drift')
    ? G.stunt.slip * 0.45 * (G.steerVisual !== 0 ? Math.sign(G.steerVisual) : 1)
    : 0;
  const jump = Number.isFinite(G.jumpState.height) ? G.jumpState.height : 0;

  // База едет по дороге; прыжок, подвеска и руль накладываются уже после сглаживания.
  G.placeOnRoad(_poseTarget, G.playerS, G.laneOffset, jump, 0, 0, 0);
  const targetY = _poseTarget.position.y - jump;
  const teleported = !Number.isFinite(bikeBaseY) || !bikeBaseQuat
    || !Number.isFinite(bikePoseS) || Math.abs(G.playerS - bikePoseS) > 25;
  if (teleported) {
    bikeBaseY = targetY;
    bikeBaseQuat = _poseTarget.quaternion.clone();
  } else {
    const alpha = 1 - Math.exp(-Math.max(0, dt) / 0.09);
    bikeBaseY += (targetY - bikeBaseY) * alpha;
    bikeBaseQuat.slerp(_poseTarget.quaternion, alpha);
  }
  bikePoseS = G.playerS;

  _poseEuler.set(
    G.jumpState.pitch + stuntPitch + suspPitch,
    -G.steerVisual * 0.038 + driftYaw,
    leanRoll,
  );
  _poseExtra.setFromEuler(_poseEuler);
  G.bikeRoot.position.set(_poseTarget.position.x, bikeBaseY + jump + suspHeave, _poseTarget.position.z);
  G.bikeRoot.quaternion.copy(bikeBaseQuat).multiply(_poseExtra);

  animateBikeAssemblies(isQute, leanRoll, susp);
}

function animateBikeAssemblies(isQute, leanRoll, susp) {
  const isWalker = isWalkerBike(G.selectedBike ? G.selectedBike() : null);
  if (isWalker || isQute) return;

  // Поворот переднего колеса (больше угол на малой скорости, плавнее на трассе)
  // и ход передней/задней подвески относительно шасси.
  if (G.frontSteerGroup) {
    const steerAngle = -G.steerVisual * (0.28 - clamp(G.speed / 220, 0, 0.16));
    G.frontSteerGroup.rotation.y = steerAngle;
    const frontTravel = susp ? (susp.frontComp - STATIC_SAG) * 0.085 : 0;
    G.frontSteerGroup.position.y = 0.34 + frontTravel;
  }
  if (G.rearWheelGroup) {
    const rearTravel = susp ? (susp.rearComp - STATIC_SAG) * 0.075 : 0;
    G.rearWheelGroup.position.y = 0.34 + rearTravel;
  }

  // Живой стоп-сигнал: тусклый габарит при езде, яркая вспышка при торможении.
  if (G.tailLightBrakeMat) {
    G.tailLightBrakeMat.emissiveIntensity = G.isBraking ? 3.2 : 0.65;
  }

  // Живая поза райдера в 3-м лице: свешивание корпуса в поворот, пригибание к баку
  // на высокой скорости и лёгкая стабилизация головы к горизонту.
  const rig = G.bikeThirdPersonRig;
  if (rig && rig.joints) {
    const speedTuck = clamp((G.speed - 75) / 140, 0, 1);
    const bodyLean = -G.steerVisual * (0.16 + speedTuck * 0.14);
    rig.joints.torso.rotation.z = bodyLean;
    rig.joints.torso.rotation.x = -0.12 - speedTuck * 0.22;
    if (rig.joints.head) {
      // Голова слегка компенсирует крен байка и пригибание, удерживая взгляд на горизонте.
      rig.joints.head.rotation.z = -(leanRoll + bodyLean) * 0.45;
      rig.joints.head.rotation.x = -0.1 + speedTuck * 0.14;
    }
  }
}

/** Колёса байка (и Qute) крутятся на пройденные метры. */
export function spinOwnWheels(meters) {
  const spin = meters * 1.9;
  G.frontWheelGroup.rotation.x -= spin;
  G.rearWheelGroup.rotation.x -= spin;
  for (const qw of G.quteWheels) qw.rotation.x -= spin;
}

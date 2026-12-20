/* =========================================================================
 * ЦИКЛ: ПОСАДКА БАЙКА НА ДОРОГУ И ЖИВАЯ АНИМАЦИЯ УЗЛОВ
 * -------------------------------------------------------------------------
 * Базовая посадка сглаживается отдельно от прыжка, подвески и руля: те
 * слушаются игрока сразу, а курс дороги на стыке не дёргает байк.
 * Здесь же анимируются ход вилки/амортизатора, поворот переднего колеса,
 * стоп-сигнал и наклон/пригибание райдера в поворотах и на скорости.
 * ========================================================================= */
import * as THREE from 'three';
import { velocityYaw } from '../engine/ride/bike.js';
import { ackermannAngles, type VehicleHandlingProfile } from '../engine/ride/chassis.js';
import { STATIC_SAG, type SuspensionState } from '../engine/ride/suspension.js';
import { G } from '../state.js';
import { placeOnRoad } from '../road.js';
import { clamp } from '../engine/math.js';
import { motion } from './ride.js';
import { bikeThirdPersonRig, frontSteerGroup, frontWheelGroup, rearWheelGroup } from '../models/motorcycle/index.js';
import { quteFrontPivots, quteWheels } from '../models/qute.js';
import { quteSteeringWheelPivot } from '../models/cockpit.js';
import { tailLightBrakeMat } from '../bike.js';


const _poseTarget = new THREE.Object3D();
const _poseEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _poseExtra = new THREE.Quaternion();
let bikeBaseY = Number.NaN;
/** Сглаженный поворот базы байка; hasBikeBase — уже задан с прошлого кадра. */
const bikeBaseQuat = new THREE.Quaternion();
let hasBikeBase = false;
let bikePoseS = Number.NaN;
let prevWorldX = Number.NaN;
let prevWorldZ = Number.NaN;
let bikeVelYaw = 0;

export function placePlayer(profile: Readonly<VehicleHandlingProfile>, dt = 0): void {
  // Единый знак leanAngle из chassis.ts: у 2-колёсных >0 вправо (заклад внутрь),
  // у 4-колёсных <0 при повороте вправо (автомобильный крен наружу).
  const physLean = typeof motion.leanAngle === 'number' && Number.isFinite(motion.leanAngle) ? motion.leanAngle : G.steerVisual * 0.25;
  const leanRoll = -physLean;
  const stuntPitch = G.stunt ? G.stunt.pitch : 0;
  const susp = G.suspension;
  const suspHeave = susp ? susp.heave : 0;
  const suspPitch = susp ? susp.pitch : 0;
  const driftYaw = G.stunt && G.stunt.mode === 'drift'
    ? G.stunt.slip * 0.45 * (G.steerVisual !== 0 ? Math.sign(G.steerVisual) : 1)
    : 0;
  const jump = Number.isFinite(G.jumpState.height) ? G.jumpState.height : 0;

  // База едет по дороге; прыжок, подвеска, реальный курс скорости и руль накладываются сверху.
  placeOnRoad(_poseTarget, G.playerS, G.laneOffset, jump, 0, 0, 0);
  const targetY = _poseTarget.position.y - jump;
  const teleported = !Number.isFinite(bikeBaseY) || !hasBikeBase
    || !Number.isFinite(bikePoseS) || Math.abs(G.playerS - bikePoseS) > 25;
  if (teleported) {
    bikeBaseY = targetY;
    bikeBaseQuat.copy(_poseTarget.quaternion);
    hasBikeBase = true;
    prevWorldX = _poseTarget.position.x;
    prevWorldZ = _poseTarget.position.z;
    bikeVelYaw = 0;
  } else {
    const baseAlpha = 1 - Math.exp(-Math.max(0, dt) / 0.045);
    bikeBaseY += (targetY - bikeBaseY) * baseAlpha;
    bikeBaseQuat.slerp(_poseTarget.quaternion, baseAlpha);
    if (dt > 0 && Number.isFinite(prevWorldX) && Number.isFinite(prevWorldZ)) {
      const here = G.roads.embed(G.playerS, G.laneOffset);
      const targetYaw = velocityYaw(
        _poseTarget.position.x - prevWorldX,
        _poseTarget.position.z - prevWorldZ,
        here.fx,
        here.fz,
        here.rx,
        here.rz,
      );
      const yawAlpha = 1 - Math.exp(-dt / 0.09);
      bikeVelYaw += (targetYaw - bikeVelYaw) * yawAlpha;
      prevWorldX = _poseTarget.position.x;
      prevWorldZ = _poseTarget.position.z;
    }
  }
  bikePoseS = G.playerS;

  const rearSlip = typeof motion.rearSlipAngle === 'number' && Number.isFinite(motion.rearSlipAngle) ? motion.rearSlipAngle : 0;
  _poseEuler.set(
    G.jumpState.pitch + stuntPitch + suspPitch,
    bikeVelYaw + driftYaw + rearSlip,
    leanRoll,
  );
  _poseExtra.setFromEuler(_poseEuler);
  G.bikeRoot.position.set(_poseTarget.position.x, bikeBaseY + jump + suspHeave, _poseTarget.position.z);
  G.bikeRoot.quaternion.copy(bikeBaseQuat).multiply(_poseExtra);

  animateVehicleAssemblies(profile, leanRoll, susp, rearSlip);
}

function animateVehicleAssemblies(
  profile: Readonly<VehicleHandlingProfile>,
  leanRoll: number,
  susp: SuspensionState | null | undefined,
  rearSlip: number,
): void {
  if (profile.kind === 'walker') return;

  // 4-колёсное шасси (Qute / Qute Юры): рулевая трапеция Аккермана и контрруление при заносе.
  if (profile.kind === 'four_wheel') {
    const centerSteer = clamp(
      -G.steerVisual * (0.42 - clamp(G.speed / 260, 0, 0.22)) - rearSlip * 0.85,
      -0.52,
      0.52,
    );
    const { left, right } = ackermannAngles(centerSteer, profile.wheelbaseM, profile.halfWidthM * 1.8);
    for (const fp of quteFrontPivots) {
      fp.rotation.y = fp.position.x < 0 ? left : right;
    }
    if (quteSteeringWheelPivot) {
      quteSteeringWheelPivot.rotation.z = clamp(-G.steerVisual * 0.88 - rearSlip * 1.1, -1.35, 1.35);
    }
    return;
  }

  // 2-колёсное шасси: поворот переднего колеса с контррулением при срыве заднего (rearSlip).
  if (frontSteerGroup) {
    const steerAngle = -G.steerVisual * (0.28 - clamp(G.speed / 220, 0, 0.16)) - rearSlip * 0.75;
    frontSteerGroup.rotation.y = clamp(steerAngle, -0.52, 0.52);
    const frontTravel = susp ? (susp.frontComp - STATIC_SAG) * 0.085 : 0;
    frontSteerGroup.position.y = 0.34 + frontTravel;
  }
  if (rearWheelGroup) {
    const rearTravel = susp ? (susp.rearComp - STATIC_SAG) * 0.075 : 0;
    rearWheelGroup.position.y = 0.34 + rearTravel;
  }

  // Живой стоп-сигнал: тусклый габарит при езде, яркая вспышка при торможении.
  if (tailLightBrakeMat) {
    tailLightBrakeMat.emissiveIntensity = motion.isBraking ? 3.2 : 0.65;
  }

  // Живая поза райдера в 3-м лице: свешивание корпуса в поворот, пригибание к баку
  // на высокой скорости и лёгкая стабилизация головы к горизонту.
  const rig = bikeThirdPersonRig;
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
export function spinOwnWheels(meters: number): void {
  const spin = meters * 1.9;
  frontWheelGroup.rotation.x -= spin;
  rearWheelGroup.rotation.x -= spin;
  for (const qw of quteWheels) qw.rotation.x -= spin;
}

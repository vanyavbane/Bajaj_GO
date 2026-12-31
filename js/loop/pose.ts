/* =========================================================================
 * ЦИКЛ: ПОСАДКА БАЙКА НА ДОРОГУ И ЖИВАЯ АНИМАЦИЯ УЗЛОВ
 * -------------------------------------------------------------------------
 * Базовая посадка сглаживается отдельно от прыжка, подвески и руля: те
 * слушаются игрока сразу, а курс дороги на стыке не дёргает байк.
 * Здесь же анимируются ход вилки/амортизатора, поворот переднего колеса,
 * стоп-сигнал и наклон/пригибание райдера в поворотах и на скорости.
 * ========================================================================= */
import * as THREE from 'three';
import { clamp } from '../engine/math.js';
import { velocityYaw } from '../engine/ride/bike.js';
import { AXLE_Y } from '../engine/ride/bikeFrame.js';
import { ackermannAngles, type VehicleHandlingProfile } from '../engine/ride/chassis.js';
import { stuntLift } from '../engine/ride/stunts.js';
import { STATIC_SAG, type SuspensionState } from '../engine/ride/suspension.js';
import { quteSteeringWheelPivot } from '../models/cockpit/qute.js';
import { poseBike, spinBikeWheels } from '../models/motorcycle/index.js';
import { tailLightBrakeMat } from '../models/playerMaterials.js';
import { QUTE_WHEEL_R, quteFrontPivots, quteWheels } from '../models/qute.js';
import { placeOnRoad } from '../road.js';
import { G } from '../state.js';
import { motion } from './state.js';

const _poseTarget = new THREE.Object3D();
const _poseEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _poseExtra = new THREE.Quaternion();
const _spinShift = new THREE.Vector3();
/** Высота центра байка с гонщиком над дорогой, м. */
const FLIP_CENTER_M = 0.8;
let bikeBaseY = Number.NaN;
/** Сглаженный поворот базы байка по курсу его скорости в мире; hasBikeBase — уже задан с прошлого кадра. */
const bikeBaseQuat = new THREE.Quaternion();
let hasBikeBase = false;
let bikePoseS = Number.NaN;
let prevWorldX = Number.NaN;
let prevWorldZ = Number.NaN;

/** Сбрасывает сглаживание базы байка: следующий кадр встанет на дорогу без лага. */
export function resetPlayerPose(): void {
  bikeBaseY = Number.NaN;
  hasBikeBase = false;
  bikePoseS = Number.NaN;
  prevWorldX = Number.NaN;
  prevWorldZ = Number.NaN;
}

export function placePlayer(profile: Readonly<VehicleHandlingProfile>, dt = 0, snap = false): void {
  // Единый знак leanAngle из chassis.ts: у 2-колёсных >0 вправо (заклад внутрь),
  // у 4-колёсных <0 при повороте вправо (автомобильный крен наружу).
  const physLean =
    typeof motion.leanAngle === 'number' && Number.isFinite(motion.leanAngle) ? motion.leanAngle : G.steerVisual * 0.25;
  const leanRoll = -physLean;
  const stuntPitch = G.stunt ? G.stunt.pitch : 0;
  const susp = G.suspension;
  const suspHeave = susp ? susp.heave : 0;
  const suspPitch = susp ? susp.pitch : 0;
  const driftYaw =
    G.stunt && G.stunt.mode === 'drift'
      ? G.stunt.slip * 0.45 * (G.steerVisual !== 0 ? Math.sign(G.steerVisual) : 1)
      : 0;
  const jump = Number.isFinite(G.jumpState.height) ? G.jumpState.height : 0;

  // База едет по дороге; прыжок, подвеска и руль накладываются сверху.
  placeOnRoad(_poseTarget, G.playerS, G.laneOffset, jump, 0, 0, 0);
  const targetY = _poseTarget.position.y - jump;
  const { x, z } = _poseTarget.position;
  const teleported =
    snap ||
    !Number.isFinite(bikeBaseY) ||
    !hasBikeBase ||
    !Number.isFinite(bikePoseS) ||
    Math.abs(G.playerS - bikePoseS) > 25;
  if (teleported) {
    bikeBaseY = targetY;
    bikeBaseQuat.copy(_poseTarget.quaternion);
    hasBikeBase = true;
  } else if (dt > 0) {
    // Байк смотрит туда, куда едет. Сглаживается курс в мире целиком, а не отдельно
    // курс дороги и угол к ней: на развязке обе части меняются скачком, а их сумма — нет.
    const here = G.roads.embed(G.playerS, G.laneOffset);
    const yaw = velocityYaw(x - prevWorldX, z - prevWorldZ, here.fx, here.fz, here.rx, here.rz);
    _poseTarget.quaternion.multiply(_poseExtra.setFromEuler(_poseEuler.set(0, yaw, 0)));
    bikeBaseY += (targetY - bikeBaseY) * (1 - Math.exp(-dt / 0.045));
    bikeBaseQuat.slerp(_poseTarget.quaternion, 1 - Math.exp(-dt / 0.08));
  }
  prevWorldX = x;
  prevWorldZ = z;
  bikePoseS = G.playerS;

  const rearSlip =
    typeof motion.rearSlipAngle === 'number' && Number.isFinite(motion.rearSlipAngle) ? motion.rearSlipAngle : 0;
  _poseEuler.set(G.jumpState.pitch + stuntPitch + suspPitch, driftYaw + rearSlip, leanRoll);
  _poseExtra.setFromEuler(_poseEuler);
  // Байк наклоняется вокруг колеса, на котором едет, а не вокруг своей середины.
  const lift = stuntLift(stuntPitch, profile.wheelbaseM, AXLE_Y);
  G.bikeRoot.position.set(_poseTarget.position.x, bikeBaseY + jump + suspHeave + lift, _poseTarget.position.z);
  G.bikeRoot.quaternion.copy(bikeBaseQuat).multiply(_poseExtra);
  if (G.jumpState.flipping) {
    // Сальто крутится вокруг середины байка, а не вокруг пятна колёс.
    _spinShift.set(0, FLIP_CENTER_M * (1 - Math.cos(G.jumpState.pitch)), -FLIP_CENTER_M * Math.sin(G.jumpState.pitch));
    G.bikeRoot.position.add(_spinShift.applyQuaternion(bikeBaseQuat));
  }

  animateVehicleAssemblies(profile, leanRoll, susp, rearSlip);
}

function animateVehicleAssemblies(
  profile: Readonly<VehicleHandlingProfile>,
  leanRoll: number,
  susp: SuspensionState | null | undefined,
  rearSlip: number
): void {
  if (profile.kind === 'walker') return;

  // 4-колёсное шасси (Qute / Qute Юры): рулевая трапеция Аккермана и контрруление при заносе.
  if (profile.kind === 'four_wheel') {
    const centerSteer = clamp(-G.steerVisual * (0.42 - clamp(G.speed / 260, 0, 0.22)) - rearSlip * 0.85, -0.52, 0.52);
    const { left, right } = ackermannAngles(centerSteer, profile.wheelbaseM, profile.halfWidthM * 1.8);
    for (const fp of quteFrontPivots) {
      fp.rotation.y = fp.position.x < 0 ? left : right;
    }
    if (quteSteeringWheelPivot) {
      quteSteeringWheelPivot.rotation.z = clamp(-G.steerVisual * 0.88 - rearSlip * 1.1, -1.35, 1.35);
    }
    return;
  }

  // Живой стоп-сигнал: тусклый габарит при езде, яркая вспышка при торможении.
  if (tailLightBrakeMat) {
    tailLightBrakeMat.emissiveIntensity = motion.isBraking ? 3.2 : 0.65;
  }

  // Руль с контррулением при срыве заднего колеса; гонщик свешивается в поворот,
  // пригибается к баку на скорости и физически качает корпусом при распердоле.
  const steer = -G.steerVisual * (0.28 - clamp(G.speed / 220, 0, 0.16)) - rearSlip * 0.75;
  const tuck = clamp((G.speed - 75) / 140 + motion.overdriveTuck * 0.65 + motion.overdriveRock * 0.28, 0, 1);
  const riderRoll = G.steerVisual * (0.16 + tuck * 0.14);
  poseBike({
    steer: clamp(steer, -0.52, 0.52),
    frontTravel: susp ? (susp.frontComp - STATIC_SAG) * 0.085 : 0,
    rearTravel: susp ? (susp.rearComp - STATIC_SAG) * 0.075 : 0,
    tuck,
    riderRoll,
    headRoll: (leanRoll - riderRoll) * 0.45,
  });
}

/** Колёса байка (и Qute) крутятся на пройденные метры. */
export function spinOwnWheels(meters: number): void {
  spinBikeWheels(meters);
  for (const qw of quteWheels) qw.rotation.x -= meters / QUTE_WHEEL_R;
}

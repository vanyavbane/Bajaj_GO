/* =========================================================================
 * ЦИКЛ: ПОСАДКА БАЙКА НА ДОРОГУ
 * -------------------------------------------------------------------------
 * Базовая посадка сглаживается отдельно от прыжка и руля: те должны слушаться
 * игрока сразу, а курс дороги на стыке не дёргает байк.
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../state.js';

const { clamp } = G;

const _poseTarget = new THREE.Object3D();
const _poseEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _poseExtra = new THREE.Quaternion();
let bikeBaseY = NaN;
let bikeBaseQuat = null;
let bikePoseS = NaN;

export function placePlayer(isQute, dt = 0) {
  const maxRollFactor = isQute ? 0.055 : (0.09 + clamp(G.speed / 280, 0, 0.14));
  const leanRoll = -G.steerVisual * maxRollFactor;
  const stuntPitch = G.stunt ? G.stunt.pitch : 0;
  const driftYaw = (G.stunt && G.stunt.mode === 'drift') ? G.stunt.slip * 0.45 * (G.steerVisual !== 0 ? Math.sign(G.steerVisual) : 1) : 0;
  const jump = Number.isFinite(G.jumpState.height) ? G.jumpState.height : 0;
  // База едет по дороге; прыжок и руль накладываются уже после сглаживания.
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
  _poseEuler.set(G.jumpState.pitch + stuntPitch, -G.steerVisual * 0.035 + driftYaw, leanRoll);
  _poseExtra.setFromEuler(_poseEuler);
  G.bikeRoot.position.set(_poseTarget.position.x, bikeBaseY + jump, _poseTarget.position.z);
  G.bikeRoot.quaternion.copy(bikeBaseQuat).multiply(_poseExtra);
}

/** Колёса байка (и Qute) крутятся на пройденные метры. */
export function spinOwnWheels(meters) {
  const spin = meters * 1.9;
  G.frontWheelGroup.rotation.x -= spin;
  G.rearWheelGroup.rotation.x -= spin;
  for (const qw of G.quteWheels) qw.rotation.x -= spin;
}

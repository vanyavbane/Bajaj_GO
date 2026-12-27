/* =========================================================================
 * ГОНЩИК: ПОЗЫ
 * -------------------------------------------------------------------------
 * Поза — углы суставов числами: их можно смешивать. Здесь позы, нужные в игре:
 * посадка на байке, шаг пешего, обмякшее тело. Витринные — showcase.ts.
 * ========================================================================= */
import * as THREE from 'three';
import { lerp } from '../engine/math.js';
import { BONES } from './figure.js';
import { reach } from './ik.js';

type SideKey = 'L' | 'R';

/**
 * Посадка: куда гонщик ставит руки и ноги, в системе модели гонщика (лицом к +z).
 * Углы суставов считаются от этих точек, поэтому кисти лежат на руле при любом руле.
 */
export interface RideSeat {
  hands: Record<SideKey, THREE.Vector3>;
  feet: Record<SideKey, THREE.Vector3>;
  /** Наклон корпуса вперёд и вбок, поворот головы вбок, рад. */
  lean: number;
  roll: number;
  headRoll: number;
}

interface LimbPose {
  sX: number;
  sY: number;
  sZ: number;
  eX: number;
  hX: number;
  hY: number;
  hZ: number;
  kX: number;
  /** Стопа: в посадке стоит ровно, хотя голень наклонена. */
  fX: number;
  fY: number;
  fZ: number;
}
export interface Pose {
  hipsY: number;
  hipsRotX: number;
  hipsRotZ: number;
  torsoRotX: number;
  torsoRotY: number;
  torsoRotZ: number;
  headRotX: number;
  headRotY: number;
  headRotZ: number;
  L: LimbPose;
  R: LimbPose;
}

const SCALAR_KEYS = [
  'hipsY',
  'hipsRotX',
  'hipsRotZ',
  'torsoRotX',
  'torsoRotY',
  'torsoRotZ',
  'headRotX',
  'headRotY',
  'headRotZ',
] as const;
const LIMB_KEYS = ['sX', 'sY', 'sZ', 'eX', 'hX', 'hY', 'hZ', 'kX', 'fX', 'fY', 'fZ'] as const;
export const SIDE_KEYS: readonly SideKey[] = ['L', 'R'];

export const basePose = (): Pose => ({
  hipsY: 0,
  hipsRotX: 0,
  hipsRotZ: 0,
  torsoRotX: 0,
  torsoRotY: 0,
  torsoRotZ: 0,
  headRotX: 0,
  headRotY: 0,
  headRotZ: 0,
  L: { sX: 0, sY: 0, sZ: 0.08, eX: 0.08, hX: 0, hY: 0, hZ: 0, kX: 0, fX: 0, fY: 0, fZ: 0 },
  R: { sX: 0, sY: 0, sZ: -0.08, eX: 0.08, hX: 0, hY: 0, hZ: 0, kX: 0, fX: 0, fY: 0, fZ: 0 },
});

export const blendPose = (a: Pose, b: Pose, t: number): Pose => {
  const o = basePose();
  for (const k of SCALAR_KEYS) o[k] = lerp(a[k], b[k], t);
  for (const s of SIDE_KEYS) for (const k of LIMB_KEYS) o[s][k] = lerp(a[s][k], b[s][k], t);
  return o;
};

/** Шаг пешего. */
export function walkPose(t: number): Pose {
  const o = basePose();
  const c = Math.sin(t * 5.2);
  o.hipsY = Math.abs(Math.sin(t * 10.4)) * 0.018;
  o.hipsRotZ = c * 0.02;
  o.torsoRotY = -c * 0.05;
  o.torsoRotX = 0.03;
  o.headRotY = c * 0.03;
  o.headRotX = 0.02;
  o.L.hX = c * 0.45;
  o.R.hX = -c * 0.45;
  o.L.kX = Math.max(0, -c) * 0.55;
  o.R.kX = Math.max(0, c) * 0.55;
  o.L.sX = -c * 0.35 + 0.08;
  o.R.sX = c * 0.35 + 0.08;
  o.L.sZ = 0.12;
  o.R.sZ = -0.12;
  o.L.eX = 0.18 + Math.max(0, c) * 0.25;
  o.R.eX = 0.18 + Math.max(0, -c) * 0.25;
  return o;
}

const _torsoInv = new THREE.Quaternion();
const _level = new THREE.Quaternion();
const _bendQuat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _hand = new THREE.Vector3();
const _foot = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _xAxis = new THREE.Vector3(1, 0, 0);

/** Посадка: кисти на руле, подошвы на подножках. */
export function ridePose(seat: RideSeat): Pose {
  const o = basePose();
  o.torsoRotX = seat.lean;
  o.torsoRotZ = seat.roll;
  // Взгляд держится на дороге, как бы ни наклонился корпус.
  o.headRotX = -seat.lean * 0.7;
  o.headRotZ = seat.headRoll;
  _euler.set(seat.lean, 0, seat.roll);
  _torsoInv.setFromEuler(_euler).invert();
  for (const k of SIDE_KEYS) {
    const s = k === 'L' ? -1 : 1;
    const limb = o[k];
    _hand.copy(seat.hands[k]);
    _hand.y -= BONES.hipsY;
    _offset.set(s * BONES.shoulder.x, BONES.shoulder.y, 0);
    _hand.applyQuaternion(_torsoInv).sub(_offset);
    _pole.set(s * 0.7, -1, -0.3);
    const arm = reach(_hand, BONES.upperArm, BONES.forearm, -1, _pole);
    [limb.sX, limb.sY, limb.sZ, limb.eX] = [arm.x, arm.y, arm.z, arm.bend];
    _offset.set(s * BONES.hip.x, BONES.hipsY + BONES.hip.y - BONES.sole, 0);
    _foot.copy(seat.feet[k]).sub(_offset);
    _pole.set(s * 0.3, 0.5, 1);
    const leg = reach(_foot, BONES.thigh, BONES.shin, 1, _pole);
    [limb.hX, limb.hY, limb.hZ, limb.kX] = [leg.x, leg.y, leg.z, leg.bend];
    _euler.set(leg.x, leg.y, leg.z);
    _level.setFromEuler(_euler);
    _bendQuat.setFromAxisAngle(_xAxis, leg.bend);
    _level.multiply(_bendQuat).invert();
    _euler.setFromQuaternion(_level);
    [limb.fX, limb.fY, limb.fZ] = [_euler.x, _euler.y, _euler.z];
  }
  return o;
}

/** Обмякшее тело после аварии: `flail` — как сильно мотает руки и ноги. */
export function limpPose(t: number, flail: number): Pose {
  const o = basePose();
  const wave = (phase: number) => Math.sin(t * 9 + phase) * flail;
  o.torsoRotX = 0.12 + wave(0) * 0.18;
  o.torsoRotY = 0.15;
  o.headRotX = 0.25 + wave(1) * 0.3;
  o.headRotZ = 0.3;
  o.L.sX = -0.5 + wave(2) * 0.9;
  o.R.sX = 0.35 + wave(3.4) * 0.9;
  o.L.sZ = 1.25;
  o.R.sZ = -0.75;
  o.L.eX = 0.5 + wave(4) * 0.3;
  o.R.eX = 0.9 + wave(5) * 0.3;
  o.L.hX = -0.35 + wave(1.7) * 0.5;
  o.R.hX = 0.12 + wave(4.6) * 0.5;
  o.L.kX = 0.75 + wave(2.6) * 0.3;
  o.R.kX = 0.25 + Math.abs(wave(0.6)) * 0.4;
  return o;
}

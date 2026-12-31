/** Камера от первого лица: сидит на байке, держит горизонт, бодикам ещё и трясётся. */
import { bodycamShake } from '../engine/graphics/bodycam.js';
import { clamp } from '../engine/math.js';
import type { VehicleHandlingProfile } from '../engine/ride/chassis.js';
import { motion } from '../loop/state.js';
import { riderPivot } from '../models/cockpit/index.js';
import { bodycamSettings } from '../render/graphicsState.js';
import { G } from '../state.js';
import { lookBackActive } from './index.js';
import { getCamProfile, setFov } from './profile.js';

interface CockpitView {
  handling: Readonly<VehicleHandlingProfile>;
  bodycam: boolean;
  /** Крен от дуги дороги, рад. */
  roll: number;
  /** Секунды для тряски бодикама. */
  time: number;
}

/** Посадка гонщика: в вилли и стоппи голова сдвигается вместе с байком. */
function seatRider(handling: Readonly<VehicleHandlingProfile>, stuntPitch: number): void {
  const y = stuntPitch > 0 ? stuntPitch * 0.1 : stuntPitch * 0.08;
  const z = stuntPitch > 0 ? -stuntPitch * 0.08 : -stuntPitch * 0.06;
  riderPivot.position.set(0, handling.seatHeightM + y, handling.seatForwardM + z);
}

/** Лёгкое «рукопожатие» — только синусы, без резких скачков. */
function shakeBodycam(t: number): void {
  const shake = bodycamShake(bodycamSettings.shake || 0);
  const { position, rotation } = G.camera;
  position.x += Math.sin(t * 7.2) * shake.pos * 0.45 + Math.cos(t * 11.3) * shake.pos * 0.2;
  position.y += Math.sin(t * 5.8) * shake.breath + Math.cos(t * 9.7) * shake.pos * 0.25;
  position.z += Math.sin(t * 6.1) * shake.pos * 0.15;
  rotation.x += Math.sin(t * 4.9) * shake.rot + Math.cos(t * 8.4) * shake.rot * 0.35;
  rotation.y += Math.sin(t * 3.7) * shake.rot * 0.45;
  rotation.z += Math.cos(t * 5.3) * shake.rot * 0.4;
}

export function updateCockpitCamera({ handling, bodycam, roll, time }: CockpitView): void {
  if (G.camera.parent !== riderPivot) riderPivot.add(G.camera);
  const profile = getCamProfile(G.selectedBikeId);
  const stuntPitch = G.started && !G.ended && G.stunt ? G.stunt.pitch : 0;
  seatRider(handling, stuntPitch);

  const back = lookBackActive && G.started && !G.ended;
  const susp = G.suspension;
  const physLean = typeof motion.leanAngle === 'number' && Number.isFinite(motion.leanAngle) ? motion.leanAngle : 0;
  const riding = G.started && !G.ended;
  const isQute = G.selectedBikeId.startsWith('qute');
  const tuck = riding ? motion.overdriveTuck : 0;
  const rock = riding ? motion.overdriveRock : 0;
  const odBoost = riding ? motion.overdriveBoost : 0;
  const strain = riding ? motion.overdriveStrain : 0;
  // У Qute водитель сидит слева от центральной приборной панели — камера напротив руля.
  const seatX = isQute ? -0.42 : 0;
  // Пригибание к баку («ложись на бак») + физический толчок корпусом вперёд на каждом качке.
  const tuckDrop = tuck * (isQute ? 0.04 : 0.16) + rock * (isQute ? 0.015 : 0.032);
  const tuckFwd = tuck * (isQute ? 0.05 : 0.13) + rock * (isQute ? 0.035 : 0.06);
  G.camera.position.set(
    seatX,
    profile.height - tuckDrop + G.accelPitchOffset * 0.35 + (susp ? susp.heave * 0.25 : 0),
    (bodycam ? 0.05 : 0) + (back ? 0.14 : -tuckFwd)
  );
  const pitchX = G.accelPitchOffset * 0.4 - stuntPitch * 0.6 + (susp ? susp.pitch * 0.25 : 0) - rock * 0.022;
  const rollZ = physLean * handling.cockpitHorizonKeep + roll * 0.5;
  G.camera.rotation.set(
    // Камера уже наклонена вместе с байком: гонщик возвращает взгляд к дороге (или оглядывается назад по B).
    back ? -pitchX : pitchX,
    back ? Math.PI : 0,
    // Стабилизация горизонта задаётся профилем шасси: мотоциклист держит горизонт (68%),
    // в автомобиле кабина мягко кренится вместе с кузовом (15%).
    back ? -rollZ : rollZ
  );
  // Механическая микровибрация мотора и руля в красной зоне распердола.
  if (strain > 0.05 && !back) {
    const s2 = strain * strain;
    G.camera.position.x += Math.sin(time * 43) * 0.0055 * s2;
    G.camera.position.y += Math.cos(time * 51) * 0.004 * s2;
    G.camera.rotation.z += Math.sin(time * 37) * 0.0045 * s2;
  }
  if (bodycam) shakeBodycam(time);
  const baseFov = bodycam ? clamp(Number(bodycamSettings.fov) || 85, 60, 160) : profile.fov;
  setFov(clamp(baseFov + odBoost * 7.5 + rock * 1.4, 60, 160));
}

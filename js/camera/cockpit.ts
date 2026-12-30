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
  // У Qute водитель сидит слева от центральной приборной панели — камера напротив руля.
  const seatX = G.selectedBikeId.startsWith('qute') ? -0.42 : 0;
  G.camera.position.set(
    seatX,
    profile.height + G.accelPitchOffset * 0.35 + (susp ? susp.heave * 0.25 : 0),
    (bodycam ? 0.05 : 0) + (back ? 0.14 : 0)
  );
  const pitchX = G.accelPitchOffset * 0.4 - stuntPitch * 0.6 + (susp ? susp.pitch * 0.25 : 0);
  const rollZ = physLean * handling.cockpitHorizonKeep + roll * 0.5;
  G.camera.rotation.set(
    // Камера уже наклонена вместе с байком: гонщик возвращает взгляд к дороге (или оглядывается назад по B).
    back ? -pitchX : pitchX,
    back ? Math.PI : 0,
    // Стабилизация горизонта задаётся профилем шасси: мотоциклист держит горизонт (68%),
    // в автомобиле кабина мягко кренится вместе с кузовом (15%).
    back ? -rollZ : rollZ
  );
  if (bodycam) shakeBodycam(time);
  setFov(bodycam ? clamp(Number(bodycamSettings.fov) || 85, 60, 160) : profile.fov);
}

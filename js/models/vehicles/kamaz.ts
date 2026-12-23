/* =========================================================================
 * ТРАФИК: КамАЗ
 * ========================================================================= */
import { G } from '../../state.js';
import {
  addBlinker,
  addBody,
  addDoor,
  addHeadlight,
  addMirror,
  addPlate,
  addTaillight,
  addWheelSet,
  amberMat,
  b,
  carGlassMat,
  cylY,
} from './kit.js';
import type { VehicleBounds, VehicleKit } from './kit.js';

export function buildKamaz({
  hiDetail,
  loDetail,
  bodyMat,
  wheels,
  frontPivots,
  blinkers,
  idx,
}: VehicleKit): VehicleBounds {
  const w = 3.9;
  const halfW = w / 2;
  const L = 7.2;
  const halfL = L / 2;
  const roof = 3.1;
  const cabFront = -3.55;
  const cabLen = 2.4;
  const cabZ = cabFront + cabLen / 2;
  const cabBottom = 0.95;
  const cabH = 2.0;

  b(hiDetail, w * 0.5, 0.26, L, G.M.metalDark, 0, 0.82, 0, true);
  const wheelR = 0.5;
  const wheelW = 0.34;
  addBody(hiDetail, bodyMat, {
    w,
    bottom: cabBottom,
    top: cabBottom + cabH,
    front: cabFront,
    back: cabFront + cabLen,
    wheels: [-2.5],
    wheelR,
    wheelW,
  });

  // Лобовое стекло и обтекатель.
  b(hiDetail, w * 0.86, 0.72, 0.08, carGlassMat, 0, 2.25, cabFront - 0.01);
  b(hiDetail, w * 0.98, 0.2, 1.05, bodyMat, 0, roof - 0.12, cabZ + 0.1, true);
  const deflector = b(hiDetail, w * 0.9, 0.1, 0.6, bodyMat, 0, roof - 0.02, cabFront + 0.45);
  deflector.rotation.x = -0.22;

  for (const side of [-1, 1]) {
    b(hiDetail, 0.06, 0.62, 0.85, carGlassMat, side * halfW, 2.15, cabZ + 0.2);
    addDoor(hiDetail, side, halfW, cabZ + 0.1, 1.7, 1.35, 1.68, bodyMat, {
      verticalHandle: true,
      stepZ: cabFront + 0.24,
    });
    addMirror(hiDetail, side, halfW + 0.08, 2.3, cabFront + 0.7, bodyMat, true);
    addHeadlight(hiDetail, side * w * 0.3, 1.05, cabFront - 0.12, 0.5, 0.26);
    addBlinker(hiDetail, blinkers, side * w * 0.42, 1.32, cabFront - 0.13, 0.18, 0.11);
    addHeadlight(hiDetail, side * w * 0.16, 0.7, cabFront - 0.13, 0.2, 0.14);
  }

  // Большая решётка и двухуровневый бампер.
  for (let i = 0; i < 8; i += 1) {
    b(hiDetail, w * 0.6, 0.05, 0.04, G.M.chrome, 0, 1.48 + i * 0.06, cabFront - 0.12);
  }
  b(hiDetail, w * 0.7, 0.08, 0.05, G.M.chrome, 0, 1.95, cabFront - 0.12);
  b(hiDetail, w * 1.01, 0.3, 0.24, G.M.mattePlastic, 0, 0.72, cabFront - 0.07, true);
  b(hiDetail, w * 0.9, 0.18, 0.18, G.M.metalDark, 0, 0.5, cabFront - 0.05, true);
  addPlate(hiDetail, idx, 0, 0.78, cabFront - 0.2, true);

  // Самосвальная платформа.
  const bedLen = 4.2;
  const bedZ = 1.15;
  b(hiDetail, w, 1.55, bedLen, bodyMat, 0, 2.1, bedZ, true);
  b(hiDetail, w * 1.01, 0.1, bedLen, G.M.metalDark, 0, 1.3, bedZ);
  b(hiDetail, w * 0.94, 0.62, 0.12, G.M.metalDark, 0, 1.72, bedZ + bedLen / 2 + 0.02);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i += 1) {
      b(hiDetail, 0.06, 1.5, 0.07, G.M.metalDark, side * (halfW + 0.01), 2.1, bedZ - 1.8 + i * 0.6);
    }
    b(hiDetail, 0.05, 0.05, bedLen * 0.95, G.M.chrome, side * (halfW + 0.04), 2.85, bedZ);
  }
  b(hiDetail, w * 0.9, 0.12, 0.12, G.M.metalDark, 0, 2.9, bedZ - bedLen / 2);
  addTaillight(hiDetail, -w * 0.36, 1.05, halfL + 0.02, 0.3, 0.24);
  addTaillight(hiDetail, w * 0.36, 1.05, halfL + 0.02, 0.3, 0.24);
  addBlinker(hiDetail, blinkers, -w * 0.46, 0.82, halfL + 0.03, 0.16, 0.1);
  addBlinker(hiDetail, blinkers, w * 0.46, 0.82, halfL + 0.03, 0.16, 0.1);
  addPlate(hiDetail, idx, 0, 0.72, halfL + 0.1, true);

  // Выхлопная труба и воздухозаборник за кабиной.
  cylY(hiDetail, 0.1, 1.6, G.M.metalDark, -halfW + 0.3, 1.9, cabZ + 1.35, 8);
  cylY(hiDetail, 0.09, 1.3, G.M.metalDark, halfW - 0.3, 2.0, cabZ + 1.35, 8);
  b(hiDetail, 0.22, 0.25, 0.22, G.M.chrome, -halfW + 0.3, 2.78, cabZ + 1.35);

  // Маркеры крыши.
  for (let i = -2; i <= 2; i += 1) {
    b(hiDetail, 0.13, 0.07, 0.09, amberMat, i * 0.36, roof + 0.02, cabFront + 0.35);
  }

  addWheelSet(hiDetail, wheels, frontPivots, halfW, -2.5, [0.9, 2.1], wheelR, wheelW, { heavy: true, caliper: true });

  // LOD.
  b(loDetail, w, 2.5, L * 0.98, bodyMat, 0, 1.55, 0.2);

  return {
    halfWidth: halfW,
    halfLength: halfL,
    roofHeight: roof,
    wheelRadius: wheelR,
    door: { z: cabZ + 0.1, len: 1.7, y: 1.68, height: 1.35, window: 0 },
  };
}

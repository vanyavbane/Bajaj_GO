/* =========================================================================
 * ТРАФИК: автобус
 * ========================================================================= */
import { G } from '../../state.js';
import {
  addBlinker,
  addBody,
  addHeadlight,
  addMirror,
  addPlate,
  addPlateLight,
  addTaillight,
  addWheelSet,
  amberMat,
  b,
  busSignMat,
  carGlassMat,
  roundedRoof,
} from './kit.js';
import type { VehicleBounds, VehicleKit } from './kit.js';

export function buildBus({
  hiDetail,
  loDetail,
  bodyMat,
  wheels,
  frontPivots,
  blinkers,
  idx,
}: VehicleKit): VehicleBounds {
  const w = 3.7;
  const halfW = w / 2;
  const L = 8.2;
  const halfL = L / 2;
  const roof = 3.0;
  const bodyBottom = 0.75;

  const wheelR = 0.5;
  const wheelW = 0.34;
  const frontZ = -2.55;
  const rearZ = 2.4;
  addBody(hiDetail, bodyMat, {
    w,
    bottom: bodyBottom,
    top: roof - 0.14,
    front: -halfL,
    back: halfL,
    wheels: [frontZ, rearZ],
    wheelR,
    wheelW,
  });
  roundedRoof(hiDetail, w, roof, L, 0, bodyMat, 3);

  // Окна салона: по 5 с каждой стороны.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i += 1) {
      b(hiDetail, 0.05, 0.95, 1.06, carGlassMat, side * (halfW + 0.02), 2.38, -2.65 + i * 1.25);
      b(hiDetail, 0.06, 1.0, 0.12, bodyMat, side * (halfW + 0.02), 2.35, -3.25 + i * 1.25);
    }
    // Двери: передняя перед колесом, средняя между осями.
    for (const z of [-3.6, 1.1]) {
      b(hiDetail, 0.06, 2.1, 0.95, bodyMat, side * (halfW + 0.03), 1.82, z);
      b(hiDetail, 0.02, 0.95, 0.82, carGlassMat, side * (halfW + 0.06), 2.4, z);
      b(hiDetail, 0.03, 0.05, 0.82, G.M.mattePlastic, side * (halfW + 0.065), 2.95, z);
      b(hiDetail, 0.05, 0.2, 0.28, G.M.mattePlastic, side * (halfW - 0.18), 0.52, z);
    }
    // Полоса по борту и молдинг.
    b(hiDetail, 0.03, 0.22, L * 0.94, G.M.chrome, side * (halfW + 0.03), 1.15, 0);
    b(hiDetail, 0.02, 0.05, rearZ - frontZ - 1.2, G.M.mattePlastic, side * (halfW + 0.045), 0.78, (frontZ + rearZ) / 2);
    addMirror(hiDetail, side, halfW + 0.06, 2.55, -halfL + 0.05, bodyMat, true);
  }

  // Лобовое, заднее стекло и маршрутная табличка.
  b(hiDetail, w * 0.9, 1.0, 0.08, carGlassMat, 0, 2.4, -halfL - 0.02);
  b(hiDetail, w * 0.86, 0.9, 0.08, carGlassMat, 0, 2.35, halfL + 0.02);
  b(hiDetail, 1.9, 0.32, 0.06, busSignMat, 0, 2.92, -halfL - 0.04);

  // Бамперы и оптика.
  b(hiDetail, w * 1.01, 0.3, 0.24, G.M.mattePlastic, 0, 0.6, -halfL - 0.04, true);
  b(hiDetail, w * 1.01, 0.26, 0.2, G.M.mattePlastic, 0, 0.6, halfL + 0.04, true);
  for (const side of [-1, 1]) {
    addHeadlight(hiDetail, side * w * 0.33, 1.05, -halfL - 0.05, 0.5, 0.26);
    addBlinker(hiDetail, blinkers, side * w * 0.45, 1.3, -halfL - 0.06, 0.16, 0.1);
    addTaillight(hiDetail, side * w * 0.34, 1.1, halfL + 0.06, 0.34, 0.32);
    addBlinker(hiDetail, blinkers, side * w * 0.46, 0.85, halfL + 0.07, 0.16, 0.1);
  }
  addPlate(hiDetail, idx, 0, 0.65, -halfL - 0.14);
  addPlate(hiDetail, idx, 0, 0.68, halfL + 0.14);
  addPlateLight(hiDetail, 0, 0.78, halfL + 0.12);

  // Крыша: кондиционер и антенна.
  b(hiDetail, 1.6, 0.22, 2.0, G.M.mattePlastic, 0, roof + 0.08, 0.2);
  for (let i = -2; i <= 2; i += 1) {
    b(hiDetail, 0.13, 0.07, 0.09, amberMat, i * 0.34, roof + 0.01, -halfL + 0.35);
  }

  addWheelSet(hiDetail, wheels, frontPivots, halfW, frontZ, rearZ, wheelR, wheelW, { heavy: true, caliper: true });

  // LOD.
  b(loDetail, w, roof - 0.2, L, bodyMat, 0, (roof - 0.2) / 2 + 0.1, 0);

  return { halfWidth: halfW, halfLength: halfL, roofHeight: roof, wheelRadius: wheelR };
}

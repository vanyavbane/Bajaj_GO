/* =========================================================================
 * ТРАФИК: Qute в потоке
 * ========================================================================= */
import { G } from '../../state.js';
import {
  addBlinker,
  addBody,
  addDoor,
  addHeadlight,
  addMirror,
  addPlate,
  addPlateLight,
  addTaillight,
  addWheelSet,
  b,
  carGlassMat,
  cylY,
  roundedRoof,
} from './kit.js';
import type { VehicleBounds, VehicleKit } from './kit.js';

export function buildQute({
  hiDetail,
  loDetail,
  bodyMat,
  wheels,
  frontPivots,
  blinkers,
  idx,
}: VehicleKit): VehicleBounds {
  const w = 1.44;
  const halfW = w / 2;
  const L = 2.75;
  const halfL = L / 2;
  const roof = 1.68;

  addBody(hiDetail, bodyMat, {
    w,
    bottom: 0.32,
    top: 1.0,
    front: -halfL,
    back: halfL,
    wheels: [-0.95, 0.95],
    wheelR: 0.3,
    wheelW: 0.2,
  });
  b(hiDetail, w * 0.94, 0.06, L * 0.96, bodyMat, 0, 1.01, 0);
  b(hiDetail, w * 0.93, 0.58, 1.95, carGlassMat, 0, 1.3, 0.12);
  b(hiDetail, w * 0.96, 0.1, 2.0, bodyMat, 0, 1.63, 0.12, true);
  roundedRoof(hiDetail, w * 0.96, roof, 1.95, 0.12, bodyMat, 2);

  for (const side of [-1, 1]) {
    addDoor(hiDetail, side, halfW, 0.285, 0.54, 0.62, 0.68, bodyMat);
    addDoor(hiDetail, side, halfW, -0.285, 0.54, 0.62, 0.68, bodyMat);
    addMirror(hiDetail, side, w * 0.465, 1.12, -0.75, bodyMat, false);
  }
  addWheelSet(hiDetail, wheels, frontPivots, halfW, -0.95, 0.95, 0.3, 0.2, { caliper: true });

  b(hiDetail, w * 1.01, 0.18, 0.18, G.M.mattePlastic, 0, 0.42, -halfL, true);
  b(hiDetail, w * 1.01, 0.18, 0.18, G.M.mattePlastic, 0, 0.42, halfL, true);
  for (const side of [-1, 1]) {
    addHeadlight(hiDetail, side * 0.45, 0.72, -halfL - 0.02, 0.26, 0.16);
    addTaillight(hiDetail, side * 0.45, 0.76, halfL + 0.02, 0.22, 0.18);
    addBlinker(hiDetail, blinkers, side * 0.62, 0.62, -halfL - 0.04, 0.1, 0.08);
    addBlinker(hiDetail, blinkers, side * 0.63, 0.62, halfL + 0.04, 0.1, 0.08);
  }
  addPlate(hiDetail, idx, 0, 0.45, -halfL - 0.12);
  addPlate(hiDetail, idx, 0, 0.48, halfL + 0.12);
  addPlateLight(hiDetail, 0, 0.56, halfL + 0.1);
  cylY(hiDetail, 0.012, 0.25, G.M.metalDark, 0.3, roof + 0.12, 0.9, 6);

  b(loDetail, w, roof - 0.2, L, bodyMat, 0, (roof - 0.2) / 2 + 0.05, 0);

  return {
    halfWidth: halfW,
    halfLength: halfL,
    roofHeight: roof,
    wheelRadius: 0.3,
    door: { z: -0.285, len: 0.54, y: 0.68, height: 0.62, window: 0.45 },
  };
}

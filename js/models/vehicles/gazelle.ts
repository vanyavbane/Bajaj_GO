/* =========================================================================
 * ТРАФИК: «Газель»: бортовая и фургон
 * ========================================================================= */
import type * as THREE from 'three';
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
  bedMat,
  carGlassMat,
  crateMat,
  redReflectorMat,
  roundedRoof,
  tentMat,
} from './kit.js';
import type { VehicleBounds, VehicleKit } from './kit.js';

const FRONT_Z = -2.0;
const REAR_Z = 1.65;
const WHEEL_R = 0.46;
const WHEEL_W = 0.3;

function buildGazelleCab(
  hiDetail: THREE.Object3D,
  bodyMat: THREE.Material,
  blinkers: THREE.Object3D[],
  idx: number,
  w: number,
  cabFront: number,
  cabHeight: number
): { cabZ: number; cabLen: number; cabTop: number } {
  const cabLen = 1.9;
  const cabZ = cabFront + cabLen / 2;
  const cabBottom = 0.78;
  const cabCenterY = cabBottom + cabHeight / 2;

  addBody(hiDetail, bodyMat, {
    w,
    bottom: cabBottom,
    top: cabBottom + cabHeight,
    front: cabFront,
    back: cabFront + cabLen,
    wheels: [FRONT_Z],
    wheelR: WHEEL_R,
    wheelW: WHEEL_W,
  });
  b(hiDetail, w * 0.86, 0.66, 0.07, carGlassMat, 0, cabBottom + cabHeight * 0.66, cabFront - 0.01);
  b(hiDetail, w * 0.72, 0.05, 0.05, G.M.chrome, 0, cabBottom + cabHeight * 0.33, cabFront - 0.04);
  b(hiDetail, w * 0.9, 0.14, 0.22, G.M.mattePlastic, 0, 0.62, cabFront - 0.04, true);

  // Решётка из горизонтальных блоков.
  for (let i = 0; i < 5; i += 1) {
    b(hiDetail, w * 0.52, 0.04, 0.03, G.M.chrome, 0, 0.86 + i * 0.07, cabFront - 0.12);
  }
  b(hiDetail, w * 0.58, 0.05, 0.04, G.M.chrome, 0, 1.2, cabFront - 0.12);

  for (const side of [-1, 1]) {
    b(hiDetail, 0.05, 0.58, 0.95, carGlassMat, side * (w / 2 + 0.01), cabBottom + cabHeight * 0.68, cabZ + 0.15);
    b(hiDetail, 0.07, cabHeight * 0.82, 0.11, bodyMat, side * (w / 2 - 0.01), cabCenterY, cabZ - 0.45);
    b(hiDetail, 0.07, cabHeight * 0.82, 0.11, bodyMat, side * (w / 2 - 0.01), cabCenterY, cabZ + 0.45);
    addDoor(hiDetail, side, w / 2, cabZ + 0.05, 1.5, cabHeight * 0.72, cabCenterY - 0.08, bodyMat, {
      verticalHandle: true,
      stepZ: cabFront + 0.25,
    });
    addMirror(hiDetail, side, w / 2 + 0.06, cabBottom + cabHeight * 0.72, cabFront + 0.55, bodyMat, true);
    addHeadlight(hiDetail, side * w * 0.32, 0.98, cabFront - 0.12, 0.46, 0.24);
    addBlinker(hiDetail, blinkers, side * w * 0.43, 1.24, cabFront - 0.13, 0.16, 0.1);
    addHeadlight(hiDetail, side * w * 0.18, 0.66, cabFront - 0.13, 0.18, 0.12);
  }
  addPlate(hiDetail, idx, 0, 0.72, cabFront - 0.15);

  // Козырёк и зеркала-лопухи.
  b(hiDetail, w * 0.94, 0.08, 0.34, bodyMat, 0, cabBottom + cabHeight * 0.92, cabFront + 0.06);
  return { cabZ, cabLen, cabTop: cabBottom + cabHeight };
}

export function buildGazelle(
  { hiDetail, loDetail, bodyMat, wheels, frontPivots, blinkers, idx }: VehicleKit,
  isVan: boolean,
  roofMarkers = true
): VehicleBounds {
  const w = 3.84;
  const halfW = w / 2;
  const L = 6.1;
  const halfL = L / 2;
  const cabFront = -halfL;
  const roof = isVan ? 2.9 : 2.45;

  b(hiDetail, w * 0.5, 0.22, L, G.M.metalDark, 0, 0.62, 0, true);
  const cab = buildGazelleCab(hiDetail, bodyMat, blinkers, idx, w, cabFront, isVan ? 2.05 : 1.7);

  if (isVan) {
    // Цельнометаллический фургон.
    b(hiDetail, w, 1.92, 4.0, bodyMat, 0, 1.94, 1.0, true);
    roundedRoof(hiDetail, w, roof, 4.0, 1.0, bodyMat, 3);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i += 1) {
        b(hiDetail, 0.03, 1.5, 0.04, G.M.mattePlastic, side * (halfW + 0.02), 1.95, -0.75 + i * 1.15);
      }
      b(hiDetail, 0.02, 0.05, 3.8, G.M.chrome, side * (halfW + 0.035), 1.3, 1.0);
      b(hiDetail, 0.02, 0.25, 3.9, bodyMat, side * (halfW + 0.03), 2.55, 1.0);
    }
    // Задние створки.
    for (const side of [-1, 1]) {
      b(hiDetail, w * 0.47, 1.75, 0.07, bodyMat, side * w * 0.235, 1.92, 3.01);
      b(hiDetail, 0.05, 0.22, 0.05, G.M.chrome, side * w * 0.06, 1.55, 3.07);
      b(hiDetail, 0.03, 0.5, 0.04, G.M.mattePlastic, side * w * 0.43, 1.9, 3.05);
      b(hiDetail, 0.12, 0.1, 0.04, redReflectorMat, side * w * 0.3, 1.0, 3.06);
    }
    addTaillight(hiDetail, -w * 0.36, 1.05, 3.06, 0.26, 0.2);
    addTaillight(hiDetail, w * 0.36, 1.05, 3.06, 0.26, 0.2);
    addPlate(hiDetail, idx, 0, 0.78, 3.08);
    b(hiDetail, w * 0.92, 0.18, 0.16, G.M.mattePlastic, 0, 0.5, 3.02, true);
    // Фонарь на крыше.
    b(hiDetail, 0.5, 0.12, 0.18, amberMat, 0, roof + 0.1, 2.6);
  } else {
    // Бортовая платформа.
    b(hiDetail, w, 0.17, 3.9, bedMat, 0, 1.02, 1.05, true);
    b(hiDetail, w, 0.55, 0.1, bodyMat, 0, 1.36, -0.85);
    b(hiDetail, w, 0.52, 0.1, bodyMat, 0, 1.34, 2.98);
    for (const side of [-1, 1]) {
      b(hiDetail, 0.09, 0.46, 3.82, bodyMat, side * (halfW - 0.03), 1.33, 1.05);
      b(hiDetail, 0.03, 0.06, 3.8, G.M.chrome, side * (halfW + 0.025), 1.56, 1.05);
      for (let i = 0; i < 4; i += 1) {
        b(hiDetail, 0.05, 0.5, 0.06, G.M.metalDark, side * (halfW + 0.02), 1.33, -0.75 + i * 1.2);
      }
    }
    // Груз: пара ящиков и тент.
    b(hiDetail, 1.6, 0.7, 1.2, crateMat, -0.8, 1.45, 0.4, true);
    b(hiDetail, 0.9, 0.95, 1.1, crateMat, 0.9, 1.58, 1.4, true);
    b(hiDetail, 1.5, 0.06, 1.0, tentMat, -0.8, 1.83, 0.4);
  }

  // Задние фонари и номер бортовой.
  addTaillight(hiDetail, -w * 0.36, 0.88, halfL + 0.02, 0.28, 0.22);
  addTaillight(hiDetail, w * 0.36, 0.88, halfL + 0.02, 0.28, 0.22);
  addPlate(hiDetail, idx, 0, 0.72, halfL + 0.06);
  addBlinker(hiDetail, blinkers, -w * 0.46, 0.92, halfL + 0.03, 0.16, 0.1);
  addBlinker(hiDetail, blinkers, w * 0.46, 0.92, halfL + 0.03, 0.16, 0.1);

  addWheelSet(hiDetail, wheels, frontPivots, halfW, FRONT_Z, REAR_Z, WHEEL_R, WHEEL_W, {
    heavy: true,
    dualRear: true,
    caliper: true,
  });

  // Маркеры на крыше кабины. У скорой на их месте синие маячки.
  if (roofMarkers) {
    for (let i = -2; i <= 2; i += 1) {
      b(hiDetail, 0.12, 0.07, 0.08, amberMat, i * 0.42, cab.cabTop + 0.03, cabFront + 0.45);
    }
  }

  // LOD.
  b(loDetail, w, 2.4, L * 0.96, bodyMat, 0, 1.4, 0);
  b(loDetail, w * 0.96, 0.8, 1.9, bodyMat, 0, 1.9, cabFront + 0.95);

  return {
    halfWidth: halfW,
    halfLength: halfL,
    roofHeight: roof,
    wheelRadius: WHEEL_R,
    door: {
      z: cab.cabZ + 0.05,
      len: 1.5,
      y: 0.7 + (cab.cabTop - 0.78) / 2,
      height: (cab.cabTop - 0.78) * 0.72,
      window: 0,
    },
  };
}

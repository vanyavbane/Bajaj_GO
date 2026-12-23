/* =========================================================================
 * ТРАФИК: фура с прицепом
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
  carGlassMat,
  cylX,
  cylY,
  roundedRoof,
} from './kit.js';
import type { VehicleBounds, VehicleKit } from './kit.js';

export function buildTruck(
  { hiDetail, loDetail, bodyMat, wheels, frontPivots, blinkers, idx }: VehicleKit,
  trailerMat: THREE.Material
): VehicleBounds {
  const w = 3.9;
  const halfW = w / 2;
  const L = 9.2;
  const halfL = L / 2;
  const cabRoof = 3.4;
  const cabFront = -halfL;
  const cabLen = 2.5;
  const cabZ = cabFront + cabLen / 2;
  const cabBottom = 0.95;
  const cabH = 2.25;

  b(hiDetail, w * 0.5, 0.26, L, G.M.metalDark, 0, 0.85, 0, true);
  const wheelR = 0.5;
  const wheelW = 0.34;
  addBody(hiDetail, bodyMat, {
    w,
    bottom: cabBottom,
    top: cabBottom + cabH,
    front: cabFront,
    back: cabFront + cabLen,
    wheels: [-3.6, -1.9],
    wheelR,
    wheelW,
  });

  // Обтекатель крыши.
  b(hiDetail, w * 0.98, 0.2, 1.0, bodyMat, 0, 3.2, cabZ + 0.2, true);
  const deflector = b(hiDetail, w * 0.9, 0.1, 0.7, bodyMat, 0, 3.32, cabFront + 0.42);
  deflector.rotation.x = -0.28;

  b(hiDetail, w * 0.86, 0.78, 0.08, carGlassMat, 0, 2.45, cabFront - 0.01);
  for (const side of [-1, 1]) {
    b(hiDetail, 0.06, 0.64, 0.9, carGlassMat, side * halfW, 2.35, cabZ + 0.25);
    addDoor(hiDetail, side, halfW, cabZ + 0.15, 1.8, 1.45, 1.8, bodyMat, {
      verticalHandle: true,
      stepZ: cabFront + 0.24,
    });
    addMirror(hiDetail, side, halfW + 0.08, 2.5, cabFront + 0.75, bodyMat, true);
    addHeadlight(hiDetail, side * w * 0.3, 1.1, cabFront - 0.12, 0.5, 0.26);
    addBlinker(hiDetail, blinkers, side * w * 0.42, 1.38, cabFront - 0.13, 0.18, 0.11);
    addHeadlight(hiDetail, side * w * 0.16, 0.74, cabFront - 0.13, 0.2, 0.14);
    addBlinker(hiDetail, blinkers, side * (halfW + 0.06), 2.15, cabZ - 0.6, 0.12, 0.07);
  }
  for (let i = 0; i < 9; i += 1) {
    b(hiDetail, w * 0.62, 0.05, 0.04, G.M.chrome, 0, 1.5 + i * 0.06, cabFront - 0.12);
  }
  b(hiDetail, w * 1.01, 0.32, 0.26, G.M.mattePlastic, 0, 0.72, cabFront - 0.07, true);
  b(hiDetail, w * 0.9, 0.2, 0.2, G.M.metalDark, 0, 0.5, cabFront - 0.05, true);
  addPlate(hiDetail, idx, 0, 0.78, cabFront - 0.22, true);

  // Прицеп.
  const trailerLen = 5.7;
  const trailerZ = halfL - trailerLen / 2;
  const trailerBottom = 0.9;
  const trailerTop = 3.0;
  const trailerH = trailerTop - trailerBottom;
  const trailerWheels = [1.3, 2.5];
  addBody(hiDetail, trailerMat, {
    w,
    bottom: trailerBottom,
    top: trailerTop,
    front: trailerZ - trailerLen / 2,
    back: halfL,
    wheels: trailerWheels,
    wheelR,
    wheelW,
  });
  roundedRoof(hiDetail, w, trailerTop, trailerLen, trailerZ, trailerMat, 3);
  for (const side of [-1, 1]) {
    b(hiDetail, 0.03, 0.26, trailerLen * 0.96, G.M.filterRed, side * (halfW + 0.02), 1.55, trailerZ);
    for (let i = 0; i < 7; i += 1) {
      b(
        hiDetail,
        0.05,
        trailerH * 0.88,
        0.06,
        G.M.mattePlastic,
        side * (halfW + 0.01),
        trailerBottom + trailerH / 2,
        trailerZ - 2.4 + i * 0.8
      );
    }
    // Боковая юбка — до первой оси прицепа.
    b(hiDetail, 0.06, 0.3, 1.5, G.M.metalDark, side * (halfW - 0.1), 0.8, -0.2);
  }
  // Задние двери прицепа.
  for (const side of [-1, 1]) {
    b(
      hiDetail,
      w * 0.47,
      trailerH * 0.92,
      0.07,
      trailerMat,
      side * w * 0.235,
      trailerBottom + trailerH * 0.48,
      halfL + 0.02
    );
    b(hiDetail, 0.05, 0.22, 0.05, G.M.chrome, side * w * 0.06, 1.55, halfL + 0.07);
    for (let i = 0; i < 3; i += 1) {
      b(hiDetail, 0.04, 0.16, 0.04, G.M.chrome, side * w * 0.4, 1.3 + i * 0.55, halfL + 0.06);
    }
  }
  addTaillight(hiDetail, -w * 0.36, 1.05, halfL + 0.06, 0.3, 0.22);
  addTaillight(hiDetail, w * 0.36, 1.05, halfL + 0.06, 0.3, 0.22);
  addBlinker(hiDetail, blinkers, -w * 0.46, 0.84, halfL + 0.07, 0.16, 0.1);
  addBlinker(hiDetail, blinkers, w * 0.46, 0.84, halfL + 0.07, 0.16, 0.1);
  addPlate(hiDetail, idx, 0, 0.72, halfL + 0.12, true);
  b(hiDetail, w * 0.94, 0.18, 0.16, G.M.mattePlastic, 0, 0.52, halfL + 0.05, true);

  // Сцепка и выхлопные трубы.
  cylX(hiDetail, 0.13, 0.7, G.M.metalDark, 0, 0.75, cabZ + 1.55, 8);
  cylY(hiDetail, 0.09, 1.95, G.M.chrome, -halfW + 0.1, 2.2, cabZ + 1.15, 8);
  cylY(hiDetail, 0.09, 1.95, G.M.chrome, halfW - 0.1, 2.2, cabZ + 1.15, 8);
  b(hiDetail, 0.18, 0.22, 0.18, G.M.metalDark, -halfW + 0.1, 3.2, cabZ + 1.15);
  b(hiDetail, 0.18, 0.22, 0.18, G.M.metalDark, halfW - 0.1, 3.2, cabZ + 1.15);
  for (let i = -2; i <= 2; i += 1) {
    b(hiDetail, 0.13, 0.07, 0.09, amberMat, i * 0.36, cabRoof + 0.02, cabFront + 0.35);
  }

  // Оси: передняя, задняя тягача (сдвоенная) и две оси прицепа.
  addWheelSet(hiDetail, wheels, frontPivots, halfW, -3.6, [-1.9], wheelR, wheelW, {
    heavy: true,
    dualRear: true,
    caliper: true,
  });
  for (const z of trailerWheels) {
    addWheelSet(hiDetail, wheels, frontPivots, halfW, null, [z], wheelR, wheelW, { heavy: true });
  }

  // LOD.
  b(loDetail, w, 2.4, L * 0.98, bodyMat, 0, 2.0, 0);

  return {
    halfWidth: halfW,
    halfLength: halfL,
    roofHeight: cabRoof,
    wheelRadius: wheelR,
    door: { z: cabZ + 0.15, len: 1.8, y: 1.8, height: 1.45, window: 0 },
  };
}

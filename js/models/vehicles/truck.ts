/* =========================================================================
 * ТРАФИК: фура
 * -------------------------------------------------------------------------
 * Бескапотный тягач со спальником и обтекателем, полуприцеп на трёх осях.
 * ========================================================================= */
import type * as THREE from 'three';
import { G } from '../../state.js';
import { type Yz, addCyl, profile } from '../shapes.js';
import {
  addBody,
  addCabDoors,
  addCabFace,
  addMarkers,
  addMirror,
  addRearBar,
  addWheelSet,
  b,
  cabDoor,
  cylY,
  roundedRoof,
} from './kit.js';
import type { VehicleBounds, VehicleKit } from './kit.js';

export function buildTruck(kit: VehicleKit, trailerMat: THREE.Material): VehicleBounds {
  const { hiDetail, loDetail, bodyMat, wheels, frontPivots } = kit;
  const w = 2.55;
  const halfW = w / 2;
  const L = 10.4;
  const halfL = L / 2;
  const front = -halfL;
  const cabBack = front + 2.2;
  const cabTop = 2.85;
  const roof = 3.5;
  const wheelR = 0.48;
  const wheelW = 0.3;
  const axleF = front + 1.2;

  // Рама тягача и седло, на котором лежит прицеп.
  b(hiDetail, w * 0.42, 0.24, 4.4, G.M.metalDark, 0, 0.8, front + 2.4, true);
  b(hiDetail, w * 0.5, 0.12, 0.9, G.M.metalDark, 0, 0.98, front + 3.4);
  const line: Yz[] = [
    [1.75, front],
    [cabTop, front + 0.24],
    [cabTop, cabBack],
  ];
  addBody(hiDetail, bodyMat, {
    w,
    bottom: 0.42,
    top: line,
    wheels: [axleF],
    wheelR,
    wheelW,
    trim: G.M.mattePlastic,
  });
  // Обтекатель поднимается от стекла до высоты прицепа.
  const wind: Yz[] = [
    [cabTop, front + 0.26],
    [cabTop, cabBack],
    [roof, cabBack],
    [roof, cabBack - 0.6],
    [cabTop + 0.2, front + 0.4],
  ];
  profile(hiDetail, bodyMat, wind, -halfW * 0.9, halfW * 0.9);
  addCabFace(kit, {
    w,
    front,
    glass: [
      [1.82, front - 0.005],
      [2.74, front + 0.2],
    ],
    grilleTop: 1.62,
    lampY: 0.86,
    bumperY: 0.52,
    yellowPlate: true,
  });
  b(hiDetail, w * 0.9, 0.06, 0.2, G.M.smokedGlass, 0, cabTop - 0.02, front + 0.12);
  addMarkers(hiDetail, w, cabTop + 0.23, front + 0.42);
  const door = cabDoor(front + 1.0, 1.15, 1.12, 2.72);
  addCabDoors(hiDetail, halfW, door, bodyMat, front + 0.28);
  for (const side of [-1, 1]) {
    addMirror(hiDetail, side, halfW, 2.2, front + 0.36, bodyMat, true);
    // Боковой обтекатель за кабиной и бак под ним.
    b(hiDetail, 0.05, 1.9, 0.36, bodyMat, side * (halfW - 0.06), 1.85, cabBack + 0.16, true);
    addCyl(hiDetail, 0.26, 0.26, 0.62, G.M.chrome, side * (halfW - 0.3), 0.68, cabBack + 0.34, Math.PI / 2, 0, 12);
    cylY(hiDetail, 0.07, 2.3, G.M.chrome, side * (halfW - 0.24), 2.05, cabBack + 0.14, 8);
  }

  // Полуприцеп: кузов на раме, спереди опирается на седло.
  const trailerFront = cabBack + 0.45;
  const back = halfL - 0.06;
  const len = back - trailerFront;
  const z = (trailerFront + back) / 2;
  const bottom = 1.08;
  const top = 3.35;
  const h = top - bottom;
  const y = bottom + h / 2;
  const axles = [2.0, 3.0, 4.0];
  b(hiDetail, w, h, len, trailerMat, 0, y, z, true);
  roundedRoof(hiDetail, trailerMat, w, len, top, top + 0.08, z);
  b(hiDetail, w * 0.4, 0.2, len - 0.4, G.M.metalDark, 0, 0.98, z);
  for (const side of [-1, 1]) {
    b(hiDetail, 0.03, 0.24, len, G.M.filterRed, side * (halfW + 0.01), bottom + 0.3, z);
    b(hiDetail, 0.04, 0.08, len, G.M.metalDark, side * (halfW + 0.01), bottom + 0.04, z);
    for (let i = 0; i < 8; i += 1) {
      b(
        hiDetail,
        0.03,
        h - 0.5,
        0.05,
        G.M.metalDark,
        side * halfW,
        y + 0.22,
        trailerFront + 0.05 + (i / 7) * (len - 0.1)
      );
    }
    // Отбойник до первой оси и опорная нога.
    for (const bar of [0.62, 0.86]) b(hiDetail, 0.05, 0.12, 1.7, G.M.metalDark, side * (halfW - 0.06), bar, 0.45);
    b(hiDetail, 0.1, 0.7, 0.1, G.M.metalDark, side * 0.6, 0.68, -0.6);
    // Задние створки с запорными штангами.
    b(hiDetail, w * 0.48, h * 0.96, 0.04, trailerMat, side * w * 0.243, y, back + 0.01);
    for (const x of [0.08, 0.3]) b(hiDetail, 0.035, h * 0.92, 0.04, G.M.chrome, side * w * x, y, back + 0.04);
  }
  addRearBar(kit, w, 0.82, halfL, true);

  addWheelSet(hiDetail, wheels, frontPivots, halfW, axleF, [front + 3.4], wheelR, wheelW, {
    heavy: true,
    dualRear: true,
    caliper: true,
  });
  addWheelSet(hiDetail, wheels, frontPivots, halfW, null, axles, wheelR, wheelW, { heavy: true });

  // Силуэт дальней модели: тягач цвета кабины, прицеп своего.
  profile(loDetail, bodyMat, [[0.42, front], [0.42, cabBack], ...[...line].reverse()], -halfW, halfW);
  profile(loDetail, bodyMat, wind, -halfW * 0.9, halfW * 0.9);
  b(loDetail, w, h, len, trailerMat, 0, y, z);

  return { halfWidth: halfW, halfLength: halfL, roofHeight: roof, wheelRadius: wheelR, door };
}

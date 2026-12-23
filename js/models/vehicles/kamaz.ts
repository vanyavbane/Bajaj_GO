/* =========================================================================
 * ТРАФИК: КамАЗ-самосвал
 * -------------------------------------------------------------------------
 * Плоское лицо с надписью, фары в чёрном бампере, кузов с козырьком над кабиной
 * и поднятым задним бортом, бак и ресивер на раме.
 * ========================================================================= */
import { G } from '../../state.js';
import { type Yz, addCyl, profile } from '../shapes.js';
import {
  addBody,
  addCabDoors,
  addCabFace,
  addLetters,
  addMarkers,
  addMirror,
  addRearBar,
  addWheelSet,
  b,
  cabDoor,
  crateMat,
  cylY,
  roundedRoof,
} from './kit.js';
import type { VehicleBounds, VehicleKit } from './kit.js';

export function buildKamaz(kit: VehicleKit): VehicleBounds {
  const { hiDetail, loDetail, bodyMat, wheels, frontPivots } = kit;
  const w = 2.5;
  const halfW = w / 2;
  const L = 7.0;
  const halfL = L / 2;
  const front = -halfL + 0.05;
  const cabBack = front + 2.1;
  const cabTop = 2.62;
  const roof = 2.74;
  const wheelR = 0.5;
  const wheelW = 0.32;
  const axleF = -2.42;

  b(hiDetail, w * 0.42, 0.26, L - 0.2, G.M.metalDark, 0, 0.82, 0, true);
  const line: Yz[] = [
    [1.72, front],
    [cabTop, front + 0.16],
    [cabTop, cabBack],
  ];
  addBody(hiDetail, bodyMat, {
    w,
    bottom: 0.62,
    top: line,
    wheels: [axleF],
    wheelR,
    wheelW,
    trim: G.M.mattePlastic,
  });
  roundedRoof(hiDetail, bodyMat, w * 0.95, 1.86, cabTop, roof, front + 0.16 + 0.97);
  addCabFace(kit, {
    w,
    front,
    glass: [
      [1.78, front - 0.01],
      [2.52, front + 0.12],
    ],
    grilleTop: 1.36,
    lampY: 1.04,
    bumperY: 0.7,
    yellowPlate: true,
  });
  addLetters(hiDetail, 'КАМАЗ', G.M.chrome, 0.2, 1.54, front - 0.01, -1);
  addMarkers(hiDetail, w, roof + 0.03, front + 0.34);
  const door = cabDoor(front + 1.12, 1.35, 1.14, 2.5);
  addCabDoors(hiDetail, halfW, door, bodyMat, front + 0.26);
  for (const side of [-1, 1]) addMirror(hiDetail, side, halfW, 2.05, front + 0.3, bodyMat, true);

  // Кузов: козырёк нависает над кабиной, задний борт поднят и скошен.
  const bedFront = cabBack + 0.4;
  const bedTop = 2.9;
  const bedLine: Yz[] = [
    [1.24, bedFront],
    [1.24, halfL - 0.75],
    [1.62, halfL - 0.1],
    [bedTop - 0.1, halfL - 0.02],
    [bedTop, halfL - 0.2],
    [bedTop, bedFront],
  ];
  profile(hiDetail, bodyMat, bedLine, -halfW, halfW);
  b(hiDetail, w * 0.94, 0.06, 1.0, bodyMat, 0, bedTop + 0.03, bedFront - 0.4, true);
  b(hiDetail, w * 0.9, 0.04, halfL - bedFront - 0.34, crateMat, 0, bedTop + 0.01, (halfL + bedFront - 0.1) / 2);
  for (const side of [-1, 1]) {
    const x = side * (halfW + 0.01);
    for (let i = 0; i < 6; i += 1) {
      const z = bedFront + 0.06 + i * 0.76;
      b(hiDetail, 0.06, bedTop - 1.26, 0.08, bodyMat, x, (bedTop + 1.26) / 2, z);
    }
    b(hiDetail, 0.07, 0.08, halfL - bedFront - 0.1, bodyMat, x, bedTop - 0.04, (halfL + bedFront - 0.1) / 2);
    b(hiDetail, 0.36, 0.05, 2.36, G.M.mattePlastic, side * (halfW - 0.18), 1.12, 1.5);
  }
  b(hiDetail, w * 0.4, 0.3, halfL - bedFront - 0.8, G.M.metalDark, 0, 1.09, (halfL - 0.8 + bedFront) / 2);
  addRearBar(kit, w, 0.84, halfL, true);

  // За кабиной: гидроцилиндр кузова, труба, бак слева и ресивер справа.
  cylY(hiDetail, 0.12, 1.5, G.M.chrome, 0, 1.75, cabBack + 0.2, 10);
  cylY(hiDetail, 0.08, 1.7, G.M.metalDark, -halfW + 0.22, 1.75, cabBack + 0.16, 8);
  addCyl(hiDetail, 0.27, 0.27, 1.0, G.M.chrome, -halfW + 0.3, 0.76, -0.55, Math.PI / 2, 0, 12);
  addCyl(hiDetail, 0.17, 0.17, 0.8, G.M.metalDark, halfW - 0.22, 0.76, -0.55, Math.PI / 2, 0, 10);

  addWheelSet(hiDetail, wheels, frontPivots, halfW, axleF, [0.9, 2.1], wheelR, wheelW, {
    heavy: true,
    dualRear: true,
    caliper: true,
  });

  // Силуэт дальней модели — теми же профилями.
  profile(loDetail, bodyMat, [[0.62, front], [0.62, cabBack], ...[...line].reverse()], -halfW, halfW);
  profile(loDetail, bodyMat, bedLine, -halfW, halfW);

  return { halfWidth: halfW, halfLength: halfL, roofHeight: bedTop + 0.06, wheelRadius: wheelR, door };
}

/* =========================================================================
 * ТРАФИК: автобус
 * ========================================================================= */
import { G } from '../../state.js';
import { type Yz, beam } from '../shapes.js';
import {
  addBlinker,
  addBody,
  addHeadlight,
  addLetters,
  addMarkers,
  addMirror,
  addPlate,
  addPlateLight,
  addTaillight,
  addWheelSet,
  b,
  busSignMat,
  carGlassMat,
  farGlassMat,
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
  const w = 2.5;
  const halfW = w / 2;
  const L = 8.2;
  const halfL = L / 2;
  const roof = 3.0;
  const bodyBottom = 0.36;
  const bodyTop = roof - 0.14;

  const wheelR = 0.48;
  const wheelW = 0.3;
  const frontZ = -2.55;
  const rearZ = 2.4;
  // Лобовое чуть завалено назад.
  const line: Yz[] = [
    [1.3, -halfL],
    [bodyTop, -halfL + 0.14],
    [bodyTop, halfL],
  ];
  addBody(hiDetail, bodyMat, {
    w,
    bottom: bodyBottom,
    top: line,
    wheels: [frontZ, rearZ],
    wheelR,
    wheelW,
    trim: G.M.mattePlastic,
  });
  roundedRoof(hiDetail, bodyMat, w * 0.96, L - 0.24, bodyTop, roof, 0.08);

  // Тёмный пояс остекления, на нём окна одним шагом. Справа первое и четвёртое место занимают двери.
  const windowY = 2.3;
  for (const side of [-1, 1]) {
    b(hiDetail, 0.02, 1.08, L - 0.5, G.M.mattePlastic, side * halfW, windowY, 0.15);
    for (let i = 0; i < 6; i += 1) {
      const z = -3.35 + i * 1.3;
      if (side < 0 || (i !== 0 && i !== 3)) {
        b(hiDetail, 0.05, 0.95, 1.14, carGlassMat, side * (halfW + 0.005), windowY, z);
        continue;
      }
      // Дверь: рама, две створки со стеклом и порог.
      const doorZ = i ? z : -3.6;
      b(hiDetail, 0.05, 2.2, 0.94, G.M.mattePlastic, side * (halfW + 0.005), 1.67, doorZ);
      for (const half of [-1, 1]) {
        b(hiDetail, 0.03, 2.08, 0.4, bodyMat, side * (halfW + 0.025), 1.67, doorZ + half * 0.22);
        b(hiDetail, 0.02, 1.5, 0.3, farGlassMat, side * (halfW + 0.04), 1.86, doorZ + half * 0.22);
      }
    }
    // Полоса по борту.
    b(hiDetail, 0.03, 0.14, side < 0 ? L * 0.96 : 3.0, G.M.chrome, side * (halfW + 0.005), 1.3, side < 0 ? 0 : 2.5);
    if (side > 0) b(hiDetail, 0.03, 0.14, 3.0, G.M.chrome, halfW + 0.005, 1.3, -1.55);
    addMirror(hiDetail, side, halfW, 2.4, -halfL + 0.15, bodyMat, true);
  }

  // Лобовое, заднее стекло и маршрутная табличка.
  beam(hiDetail, carGlassMat, w * 0.92, 0.05, 0, [1.36, -halfL], [2.42, -halfL + 0.09]);
  b(hiDetail, w * 0.86, 0.9, 0.06, carGlassMat, 0, 2.3, halfL + 0.01);
  beam(hiDetail, G.M.mattePlastic, w * 0.92, 0.05, 0, [2.44, -halfL + 0.09], [2.82, -halfL + 0.125]);
  b(hiDetail, 1.5, 0.28, 0.06, busSignMat, 0, 2.63, -halfL + 0.07);
  addLetters(hiDetail, '42', G.M.mattePlastic, 0.2, 2.63, -halfL + 0.03, -1);

  // Бамперы и оптика.
  b(hiDetail, w * 1.01, 0.3, 0.24, G.M.mattePlastic, 0, 0.5, -halfL - 0.04, true);
  b(hiDetail, w * 1.01, 0.26, 0.2, G.M.mattePlastic, 0, 0.5, halfL + 0.04, true);
  for (const side of [-1, 1]) {
    addHeadlight(hiDetail, side * w * 0.33, 0.88, -halfL - 0.02, w * 0.18, 0.22);
    addBlinker(hiDetail, blinkers, side * w * 0.46, 0.88, -halfL - 0.02, w * 0.05, 0.2);
    addTaillight(hiDetail, side * w * 0.4, 1.0, halfL + 0.02, 0.18, 0.4);
    addBlinker(hiDetail, blinkers, side * w * 0.4, 1.3, halfL + 0.02, 0.18, 0.12);
  }
  addPlate(hiDetail, idx, 0, 0.5, -halfL - 0.17);
  addPlate(hiDetail, idx, 0, 0.5, halfL + 0.15);
  addPlateLight(hiDetail, 0, 0.59, halfL + 0.15);

  // Крыша: кондиционер и антенна.
  b(hiDetail, 1.6, 0.22, 2.0, G.M.mattePlastic, 0, roof + 0.1, 0.2);
  addMarkers(hiDetail, w, roof + 0.03, -halfL + 0.32);

  addWheelSet(hiDetail, wheels, frontPivots, halfW, frontZ, rearZ, wheelR, wheelW, { heavy: true, caliper: true });

  // LOD.
  b(loDetail, w, roof - 0.2, L, bodyMat, 0, (roof - 0.2) / 2 + 0.1, 0);

  return { halfWidth: halfW, halfLength: halfL, roofHeight: roof, wheelRadius: wheelR };
}

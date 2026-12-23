/* =========================================================================
 * ТРАФИК: легковые: седан, хэтчбек, кроссовер, такси, внедорожник
 * ========================================================================= */
import { G } from '../../state.js';
import {
  ARCH_GAP,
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
  farGlassMat,
  roundedRoof,
  taxiSignMat,
} from './kit.js';
import type { VehicleBounds, VehicleKit } from './kit.js';

type PassengerKey = 'sedan' | 'hatchback' | 'crossover' | 'taxi' | 'suv';

interface PassengerSpec {
  w: number;
  L: number;
  roof: number;
  r: number;
  ww: number;
  zF: number;
  zR: number;
  cabH: number;
  cabLen: number;
  cabZ: number;
  style: 'sedan' | 'hatch' | 'crossover' | 'taxi' | 'suv';
}

export const PASSENGER_SPECS: Readonly<Record<PassengerKey, PassengerSpec>> = {
  sedan: {
    w: 1.82,
    L: 4.52,
    roof: 1.65,
    r: 0.4,
    ww: 0.26,
    zF: -1.38,
    zR: 1.36,
    cabH: 0.58,
    cabLen: 2.05,
    cabZ: -0.1,
    style: 'sedan',
  },
  hatchback: {
    w: 1.76,
    L: 4.0,
    roof: 1.55,
    r: 0.38,
    ww: 0.24,
    zF: -1.22,
    zR: 1.18,
    cabH: 0.52,
    cabLen: 2.1,
    cabZ: 0.05,
    style: 'hatch',
  },
  crossover: {
    w: 1.92,
    L: 4.68,
    roof: 1.78,
    r: 0.46,
    ww: 0.28,
    zF: -1.44,
    zR: 1.4,
    cabH: 0.62,
    cabLen: 2.4,
    cabZ: 0.0,
    style: 'crossover',
  },
  taxi: {
    w: 1.82,
    L: 4.52,
    roof: 1.7,
    r: 0.4,
    ww: 0.26,
    zF: -1.38,
    zR: 1.36,
    cabH: 0.6,
    cabLen: 2.05,
    cabZ: -0.08,
    style: 'taxi',
  },
  suv: {
    w: 2.08,
    L: 4.7,
    roof: 1.95,
    r: 0.48,
    ww: 0.32,
    zF: -1.46,
    zR: 1.42,
    cabH: 0.68,
    cabLen: 2.45,
    cabZ: 0.0,
    style: 'suv',
  },
};

export function buildPassenger(
  { hiDetail, loDetail, bodyMat, wheels, frontPivots, blinkers, idx }: VehicleKit,
  spec: PassengerSpec
): VehicleBounds {
  const { w, L, roof, r, ww, zF, zR, cabH, cabLen, cabZ, style } = spec;
  const halfW = w / 2;
  const halfL = L / 2;
  const belt = roof - cabH - 0.1;
  const lowerBottom = 0.3;
  const blackPlastic = style === 'suv' || style === 'crossover';

  // Нижняя часть кузова и капот/багажник.
  addBody(hiDetail, bodyMat, {
    w,
    bottom: lowerBottom,
    top: belt,
    front: -halfL * 0.98,
    back: halfL * 0.98,
    wheels: [zF, zR],
    wheelR: r,
    wheelW: ww,
    trim: blackPlastic ? G.M.mattePlastic : bodyMat,
  });
  // Борт между колёсными арками: двери и пороги не заходят на колёса.
  const sideFront = zF + r + ARCH_GAP;
  const sideBack = zR - r - ARCH_GAP;
  const sideLen = sideBack - sideFront;
  const sideZ = (sideFront + sideBack) / 2;

  const cabinFront = cabZ - cabLen / 2;
  const cabinRear = cabZ + cabLen / 2;
  const hoodLen = Math.max(0.45, cabinFront + halfL);
  const hoodZ = (-halfL + cabinFront) / 2;
  b(hiDetail, w * 0.94, 0.12, hoodLen, bodyMat, 0, belt + 0.03, hoodZ, true);

  if (style === 'sedan' || style === 'taxi' || style === 'crossover' || style === 'suv') {
    const trunkLen = Math.max(0.3, halfL - cabinRear);
    b(hiDetail, w * 0.94, 0.11, trunkLen, bodyMat, 0, belt + 0.03, (cabinRear + halfL) / 2, true);
  }

  // Кабина из стекла + крыша и стойки.
  b(hiDetail, w * 0.84, cabH, cabLen, carGlassMat, 0, belt + cabH / 2, cabZ);
  b(hiDetail, w * 0.86, 0.1, cabLen * 0.98, bodyMat, 0, roof - 0.05, cabZ, true);
  roundedRoof(hiDetail, w * 0.86, roof - 0.1, cabLen * 0.94, cabZ, bodyMat, 2);

  // Двери: передняя и задняя, одной длины.
  const doorFront = Math.max(sideFront, cabinFront) + 0.03;
  const doorLen = (Math.min(sideBack, cabinRear) - doorFront) / 2 - 0.03;
  const doorH = belt - 0.42;
  const doorY = (0.38 + belt) / 2;
  for (const side of [-1, 1]) {
    const px = side * w * 0.42;
    // A-, B-, C-стойки.
    b(hiDetail, 0.07, cabH, 0.11, bodyMat, px, belt + cabH / 2, cabinFront + 0.05);
    b(hiDetail, 0.07, cabH, 0.09, G.M.mattePlastic, px, belt + cabH / 2, cabZ);
    b(hiDetail, 0.07, cabH * 0.92, 0.11, bodyMat, px, belt + cabH / 2, cabinRear - 0.04);
    for (const z of [doorFront + doorLen / 2, doorFront + doorLen * 1.5 + 0.03])
      addDoor(hiDetail, side, halfW, z, doorLen, doorH, doorY, bodyMat);
    // Зеркало у передней стойки.
    addMirror(hiDetail, side, w * 0.43, belt + cabH * 0.62, cabinFront + 0.05, bodyMat, false);
    // Порог с накладкой и хром-полосой.
    b(hiDetail, 0.08, 0.12, sideLen, G.M.mattePlastic, side * (halfW + 0.01), 0.4, sideZ);
    b(hiDetail, 0.02, 0.035, sideLen * 0.9, G.M.chrome, side * (halfW + 0.06), 0.5, sideZ);
  }

  addWheelSet(hiDetail, wheels, frontPivots, halfW, zF, zR, r, ww, { caliper: true });

  // Бамперы, решётка, оптика и номера.
  b(hiDetail, w * 1.01, 0.22, 0.18, G.M.mattePlastic, 0, 0.48, -halfL, true);
  b(hiDetail, w * 1.01, 0.22, 0.18, G.M.mattePlastic, 0, 0.48, halfL, true);
  b(hiDetail, w * 0.4, 0.13, 0.05, G.M.metalDark, 0, 0.72, -halfL - 0.03);
  for (let i = -2; i <= 2; i += 1) {
    b(hiDetail, w * 0.065, 0.05, 0.02, G.M.chrome, i * w * 0.075, 0.72, -halfL - 0.06);
  }

  const hy = belt - 0.26;
  const ty = belt - 0.22;
  for (const side of [-1, 1]) {
    addHeadlight(hiDetail, side * w * 0.32, hy, -halfL - 0.02, 0.34, 0.17);
    addTaillight(hiDetail, side * w * 0.34, ty, halfL + 0.02, 0.3, 0.18);
    addBlinker(hiDetail, blinkers, side * w * 0.46, hy - 0.02, -halfL - 0.04, 0.11, 0.08);
    addBlinker(hiDetail, blinkers, side * w * 0.47, ty, halfL + 0.04, 0.1, 0.08);
    // Боковой повторитель.
    addBlinker(hiDetail, blinkers, side * (halfW + 0.06), belt - 0.08, zF + 0.32, 0.1, 0.055);
  }
  addPlate(hiDetail, idx, 0, 0.48, -halfL - 0.12);
  addPlate(hiDetail, idx, 0, 0.5, halfL + 0.12);
  addPlateLight(hiDetail, 0, 0.58, halfL + 0.1);

  // Крыша: водостоки, антенна, рейлинги, спойлер.
  for (const side of [-1, 1]) {
    b(hiDetail, 0.03, 0.03, cabLen * 0.82, G.M.mattePlastic, side * w * 0.38, roof + 0.01, cabZ);
  }
  if (style === 'crossover' || style === 'suv') {
    for (const side of [-1, 1]) {
      b(hiDetail, 0.06, 0.06, cabLen * 0.9, G.M.mattePlastic, side * w * 0.32, roof + 0.07, cabZ);
      b(hiDetail, 0.05, 0.05, 0.35, G.M.mattePlastic, side * w * 0.32, roof + 0.04, cabinFront - 0.05);
      b(hiDetail, 0.05, 0.05, 0.35, G.M.mattePlastic, side * w * 0.32, roof + 0.04, cabinRear + 0.05);
    }
  }
  if (style === 'suv' || style === 'crossover') {
    b(hiDetail, w * 0.7, 0.05, 0.14, G.M.mattePlastic, 0, roof + 0.03, cabinRear + 0.08);
  } else if (style === 'hatch') {
    b(hiDetail, w * 0.62, 0.06, 0.16, bodyMat, 0, roof - 0.01, cabinRear + 0.05);
  } else {
    b(hiDetail, w * 0.64, 0.04, 0.1, bodyMat, 0, belt + 0.11, halfL - 0.18);
  }
  cylY(hiDetail, 0.012, 0.32, G.M.metalDark, w * 0.24, roof + 0.16, cabinRear - 0.15, 6);

  // Тёмный пластик по низу у кроссоверов и SUV.
  if (blackPlastic) {
    for (const side of [-1, 1]) {
      b(hiDetail, 0.045, 0.22, sideLen, G.M.mattePlastic, side * (halfW + 0.02), 0.42, sideZ);
      b(hiDetail, w * 1.0, 0.1, 0.3, G.M.mattePlastic, 0, 0.38, -halfL - 0.05);
      b(hiDetail, w * 1.0, 0.1, 0.3, G.M.mattePlastic, 0, 0.38, halfL + 0.05);
    }
    addHeadlight(hiDetail, -w * 0.28, 0.6, -halfL - 0.04, 0.16, 0.1);
    addHeadlight(hiDetail, w * 0.28, 0.6, -halfL - 0.04, 0.16, 0.1);
  }

  if (style === 'taxi') {
    // Шашечки по борту.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i += 1) {
        b(
          hiDetail,
          0.02,
          0.11,
          0.11,
          i % 2 ? G.M.mattePlastic : bodyMat,
          side * (halfW + 0.055),
          0.62,
          -0.9 + i * 0.24
        );
      }
      b(hiDetail, 0.02, 0.05, 0.7, G.M.mattePlastic, side * (halfW + 0.055), 0.5, 0.5);
    }
    // Фонарь «TAXI» и табличка.
    b(hiDetail, 0.62, 0.2, 0.24, taxiSignMat, 0, roof + 0.14, cabZ);
    b(hiDetail, 0.6, 0.035, 0.035, G.M.mattePlastic, 0, roof + 0.02, cabZ - 0.08);
    b(hiDetail, 0.6, 0.035, 0.035, G.M.mattePlastic, 0, roof + 0.02, cabZ + 0.08);
  }

  // Простой силуэт для дальнего LOD.
  b(loDetail, w, roof - 0.22, L * 0.98, bodyMat, 0, (roof - 0.22) / 2 + 0.05, 0);
  b(loDetail, w * 0.84, cabH + 0.08, cabLen, farGlassMat, 0, belt + cabH / 2, cabZ);

  return {
    halfWidth: halfW,
    halfLength: halfL,
    roofHeight: roof + (style === 'taxi' ? 0.24 : 0),
    wheelRadius: r,
    door: { z: doorFront + doorLen / 2, len: doorLen, y: doorY, height: doorH, window: cabH * 0.8 },
  };
}

/* =========================================================================
 * ТРАФИК: легковые: седан, хэтчбек, кроссовер, такси, внедорожник и Qute
 * -------------------------------------------------------------------------
 * Силуэт целиком задают числа: линия капота и окон, наклон стёкол, колёса.
 * ========================================================================= */
import type * as THREE from 'three';
import { G } from '../../state.js';
import { type Yz, addCyl, beam, profile } from '../shapes.js';
import {
  ARCH_GAP,
  addBlinker,
  addBody,
  addDoor,
  addHeadlight,
  addLetters,
  addMirror,
  addPlate,
  addPlateLight,
  addTaillight,
  addWheelSet,
  b,
  carGlassMat,
  cylY,
  drlMat,
  farGlassMat,
  headMat,
  roundedRoof,
  taxiSignMat,
} from './kit.js';
import type { VehicleBounds, VehicleKit } from './kit.js';

type PassengerKey = 'sedan' | 'hatchback' | 'crossover' | 'taxi' | 'suv' | 'qute_traffic';

interface PassengerSpec {
  w: number;
  L: number;
  /** Высоты: днище, передняя кромка капота, линия окон, крыша. */
  floor: number;
  nose: number;
  belt: number;
  roof: number;
  /** Колёса: радиус, ширина, оси. */
  r: number;
  ww: number;
  zF: number;
  zR: number;
  /** Стёкла по z: низ и верх лобового, верх и низ заднего. */
  glass: readonly [number, number, number, number];
  /** Чёрный пластик по аркам и рейлинги. */
  offroad?: boolean;
  rails?: boolean;
  /** Прямоугольная рама: круглые фары, дуга на бампере, запаска на двери. */
  jeep?: boolean;
  taxi?: boolean;
}

const SEDAN: PassengerSpec = {
  w: 1.78,
  L: 4.55,
  floor: 0.22,
  nose: 0.76,
  belt: 0.94,
  roof: 1.48,
  r: 0.34,
  ww: 0.22,
  zF: -1.4,
  zR: 1.36,
  glass: [-1.02, -0.4, 0.9, 1.44],
};

export const PASSENGER_SPECS: Readonly<Record<PassengerKey, PassengerSpec>> = {
  sedan: SEDAN,
  taxi: { ...SEDAN, taxi: true },
  hatchback: {
    w: 1.72,
    L: 3.85,
    floor: 0.22,
    nose: 0.76,
    belt: 0.94,
    roof: 1.52,
    r: 0.33,
    ww: 0.21,
    zF: -1.22,
    zR: 1.24,
    glass: [-0.98, -0.42, 1.4, 1.8],
  },
  crossover: {
    w: 1.86,
    L: 4.45,
    floor: 0.3,
    nose: 0.96,
    belt: 1.08,
    roof: 1.7,
    r: 0.38,
    ww: 0.25,
    zF: -1.36,
    zR: 1.36,
    glass: [-1.04, -0.5, 1.6, 2.08],
    offroad: true,
    rails: true,
  },
  suv: {
    w: 1.92,
    L: 4.4,
    floor: 0.4,
    nose: 1.16,
    belt: 1.2,
    roof: 1.96,
    r: 0.42,
    ww: 0.28,
    zF: -1.36,
    zR: 1.34,
    glass: [-0.9, -0.74, 2.08, 2.14],
    offroad: true,
    rails: true,
    jeep: true,
  },
  qute_traffic: {
    w: 1.36,
    L: 2.75,
    floor: 0.24,
    nose: 0.84,
    belt: 0.98,
    roof: 1.66,
    r: 0.27,
    ww: 0.16,
    zF: -0.95,
    zR: 0.95,
    glass: [-0.98, -0.62, 1.02, 1.24],
    rails: true,
  },
};

/** Толщина крыши над стеклом. */
const ROOF_H = 0.1;

export function buildPassenger(kit: VehicleKit, spec: PassengerSpec): VehicleBounds {
  const { hiDetail, loDetail, bodyMat, wheels, frontPivots, blinkers, idx } = kit;
  const { w, L, floor, nose, belt, roof, r, ww, zF, zR, offroad, jeep } = spec;
  const [glassFront, roofFront, roofRear, glassRear] = spec.glass;
  const halfW = w / 2;
  const halfL = L / 2;
  const dk = G.M.mattePlastic;
  // У седана за стеклом остаётся багажник.
  const boot = halfL - glassRear > 0.5;

  const topLine: Yz[] = [
    [nose - 0.1, -halfL],
    [nose, -halfL + 0.1],
    [belt, glassFront],
    [belt, glassRear],
    [belt - 0.02, halfL - 0.06],
    [belt - 0.1, halfL],
  ];
  addBody(hiDetail, bodyMat, {
    w,
    bottom: floor,
    top: topLine,
    wheels: [zF, zR],
    wheelR: r,
    wheelW: ww,
    trim: offroad ? dk : bodyMat,
  });
  // Штамповка капота и кромка багажника.
  const hoodTo: Yz = [belt + 0.005, glassFront - 0.04];
  beam(hiDetail, bodyMat, w * 0.66, 0.05, 0, [nose + 0.01, -halfL + 0.14], hoodTo).castShadow = true;
  if (boot) b(hiDetail, w * 0.8, 0.05, 0.1, bodyMat, 0, belt, halfL - 0.1);

  // Борт между колёсными арками: двери и пороги не заходят на колёса.
  const sideFront = zF + r + ARCH_GAP;
  const sideBack = zR - r - ARCH_GAP;
  const doorFront = Math.max(sideFront, glassFront) + 0.04;
  const doorLen = (Math.min(sideBack, glassRear) - 0.04 - doorFront) / 2;
  const doorBottom = floor + 0.12;
  const doorH = belt - 0.04 - doorBottom;
  const doorY = doorBottom + doorH / 2;
  const doorsBack = doorFront + doorLen * 2;

  // Стекло трапецией, крыша, наклонные стойки спереди и сзади, прямые — по стыкам дверей.
  const glassTop = roof - ROOF_H;
  const glassH = glassTop - belt;
  const cabin: Yz[] = [
    [belt, glassFront],
    [belt, glassRear],
    [glassTop, roofRear],
    [glassTop, roofFront],
  ];
  const cabinHalf = w * 0.42;
  profile(hiDetail, carGlassMat, cabin, -cabinHalf, cabinHalf).castShadow = false;
  const roofZ = (roofFront + roofRear) / 2;
  const roofLen = roofRear - roofFront;
  roundedRoof(hiDetail, bodyMat, w * 0.89, roofLen + 0.12, glassTop, roof, roofZ);

  for (const side of [-1, 1]) {
    const x = side * w * 0.415;
    beam(hiDetail, bodyMat, 0.08, 0.09, x, [belt - 0.02, glassFront + 0.04], [glassTop + 0.02, roofFront + 0.04]);
    beam(hiDetail, bodyMat, 0.08, 0.12, x, [belt - 0.02, glassRear - 0.05], [glassTop + 0.02, roofRear - 0.05]);
    b(hiDetail, 0.08, glassH, 0.08, dk, x, belt + glassH / 2, doorFront + doorLen);
    if (roofRear - doorsBack > 0.25) b(hiDetail, 0.08, glassH, 0.1, bodyMat, x, belt + glassH / 2, doorsBack);
    for (const i of [0, 1]) {
      addDoor(hiDetail, side, halfW, doorFront + doorLen * (i + 0.5), doorLen - 0.03, doorH, doorY, bodyMat);
    }
    addMirror(hiDetail, side, w * 0.44, belt + 0.12, doorFront + 0.1, bodyMat);
    // Порог.
    const sillZ = (sideFront + sideBack) / 2;
    b(hiDetail, 0.1, 0.12, sideBack - sideFront, dk, side * (halfW + 0.01), floor + 0.04, sillZ);
  }

  addWheelSet(hiDetail, wheels, frontPivots, halfW, zF, zR, r, ww, { caliper: true });

  // Бамперы и номера.
  const bumperY = floor + 0.16;
  for (const end of [-1, 1]) {
    b(hiDetail, w * 1.01, 0.26, 0.2, offroad ? dk : bodyMat, 0, bumperY, end * halfL, true);
    b(hiDetail, w * 0.7, 0.13, 0.03, dk, 0, bumperY, end * (halfL + 0.095));
  }
  addPlate(hiDetail, idx, 0, bumperY, -halfL - 0.125);
  addPlate(hiDetail, idx, 0, bumperY, halfL + 0.125);
  addPlateLight(hiDetail, 0, bumperY + 0.09, halfL + 0.115);

  // Решётка и оптика.
  const lampY = nose - 0.19;
  b(hiDetail, w * 0.36, 0.13, 0.05, G.M.metalDark, 0, lampY, -halfL - 0.01);
  const slats = jeep ? 7 : 5;
  for (let i = 0; i < slats; i += 1) {
    const x = (i / (slats - 1) - 0.5) * w * 0.3;
    b(hiDetail, jeep ? 0.03 : w * 0.05, jeep ? 0.12 : 0.05, 0.02, G.M.chrome, x, lampY, -halfL - 0.04);
  }
  for (const side of [-1, 1]) {
    if (jeep) {
      const x = side * w * 0.33;
      addCyl(hiDetail, 0.14, 0.14, 0.06, G.M.chrome, x, lampY, -halfL - 0.02, Math.PI / 2, 0, 14);
      addCyl(hiDetail, 0.11, 0.11, 0.04, headMat, x, lampY, -halfL - 0.05, Math.PI / 2, 0, 14);
      b(hiDetail, 0.18, 0.02, 0.02, drlMat, x, lampY, -halfL - 0.075);
    }
    if (!jeep) addHeadlight(hiDetail, side * w * 0.335, lampY, -halfL - 0.02, w * 0.2, 0.13);
    if (offroad) addHeadlight(hiDetail, side * w * 0.38, bumperY, -halfL - 0.11, 0.13, 0.09);
    addBlinker(hiDetail, blinkers, side * w * 0.465, lampY, -halfL - 0.03, 0.08, 0.11);
    // Сзади: у седана фонари лежат, у остальных стоят по краям двери.
    const [tx, tw, th] = boot ? [w * 0.34, w * 0.23, 0.14] : [w * 0.425, w * 0.1, 0.28];
    const ty = belt - 0.12 - th / 2;
    addTaillight(hiDetail, side * tx, ty, halfL + 0.02, tw, th);
    addBlinker(hiDetail, blinkers, side * w * 0.47, ty, halfL + 0.03, 0.07, th * 0.8);
    addBlinker(hiDetail, blinkers, side * halfW, 2 * r + 0.17, zF, 0.05, 0.05);
  }

  if (spec.rails) {
    const railLen = roofLen * 0.86;
    for (const side of [-1, 1]) {
      b(hiDetail, 0.05, 0.05, railLen, dk, side * w * 0.35, roof + 0.07, roofZ);
      for (const end of [-1, 0, 1]) {
        b(hiDetail, 0.05, 0.06, 0.1, dk, side * w * 0.35, roof + 0.02, roofZ + end * (railLen / 2 - 0.05));
      }
    }
  }
  if (!boot && !jeep) b(hiDetail, w * 0.78, 0.04, 0.22, bodyMat, 0, roof - 0.05, roofRear + 0.12, true);
  cylY(hiDetail, 0.012, 0.28, G.M.metalDark, w * 0.24, roof + 0.13, roofRear - 0.2, 6);

  if (jeep) {
    // Дуга перед решёткой, запаска и подножки.
    for (const side of [-1, 1]) {
      b(hiDetail, 0.05, 0.62, 0.05, dk, side * w * 0.2, bumperY + 0.28, -halfL - 0.16);
      b(hiDetail, 0.18, 0.05, sideBack - sideFront, dk, side * (halfW + 0.06), floor, (sideFront + sideBack) / 2);
    }
    b(hiDetail, w * 0.44, 0.05, 0.05, dk, 0, bumperY + 0.57, -halfL - 0.16);
    addCyl(hiDetail, r * 0.9, r * 0.9, 0.2, G.M.rubber, 0, belt - 0.12, halfL + 0.1, Math.PI / 2, 0, 16);
    addCyl(hiDetail, r * 0.5, r * 0.5, 0.03, G.M.chrome, 0, belt - 0.12, halfL + 0.21, Math.PI / 2, 0, 12);
  }
  if (spec.taxi) addTaxiMarks(hiDetail, halfW, doorY, doorFront, doorsBack, roof, roofZ);

  // Силуэт дальней модели — тем же профилем.
  profile(loDetail, bodyMat, [[floor, -halfL], [floor, halfL], ...[...topLine].reverse()], -halfW, halfW);
  profile(loDetail, farGlassMat, cabin, -cabinHalf, cabinHalf);
  b(loDetail, w * 0.88, ROOF_H, roofLen, bodyMat, 0, roof - ROOF_H / 2, roofZ);

  // Окно водительской двери повторяет наклон передней стойки.
  const window = glassH * 0.88;
  const rake = Math.max(0, glassFront + (roofFront - glassFront) * 0.88 + 0.08 - doorFront);
  return {
    halfWidth: halfW,
    halfLength: halfL,
    roofHeight: roof + (spec.taxi ? 0.24 : 0),
    wheelRadius: r,
    door: { z: doorFront + doorLen / 2, len: doorLen, y: doorY, height: doorH, window, rake },
  };
}

/** Шашечки в два ряда по дверям и фонарь «ТАКСИ» на крыше. */
function addTaxiMarks(
  parent: THREE.Object3D,
  halfW: number,
  y: number,
  front: number,
  back: number,
  roof: number,
  roofZ: number
): void {
  const dk = G.M.mattePlastic;
  const cell = 0.09;
  const count = Math.floor((back - front - 0.1) / cell);
  const first = (front + back - (count - 1) * cell) / 2;
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i += 1) {
      b(parent, 0.02, cell, cell, dk, side * (halfW + 0.05), y + (i % 2 ? cell : -cell) / 2, first + i * cell);
    }
  }
  b(parent, 0.6, 0.04, 0.2, dk, 0, roof + 0.02, roofZ);
  b(parent, 0.74, 0.2, 0.22, taxiSignMat, 0, roof + 0.14, roofZ);
  for (const facing of [-1, 1] as const)
    addLetters(parent, 'ТАКСИ', dk, 0.13, roof + 0.14, roofZ + facing * 0.115, facing);
}

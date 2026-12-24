/* =========================================================================
 * ТРАФИК: «Газель»: бортовая и фургон
 * -------------------------------------------------------------------------
 * Короткий покатый капот, сильно наклонённое лобовое, дверь за передним колесом.
 * ========================================================================= */
import { G } from '../../state.js';
import { type Yz, beam, profile } from '../shapes.js';
import {
  addBody,
  addCabDoors,
  addCabFace,
  addMarkers,
  addMirror,
  addRearBar,
  addWheelSet,
  b,
  bedMat,
  cabDoor,
  carGlassMat,
  roundedRoof,
  tentMat,
} from './kit.js';
import type { VehicleBounds, VehicleKit } from './kit.js';

const W = 2.1;
const HALF_W = W / 2;
const L = 5.6;
const HALF_L = L / 2;
const FRONT = -HALF_L;
const FRONT_Z = -1.96;
const REAR_Z = 1.55;
const WHEEL_R = 0.37;
const WHEEL_W = 0.24;
const BOTTOM = 0.4;
const CAB_BACK = -0.5;
/** Низ лобового стекла: конец капота. */
const COWL: Yz = [1.3, -2.12];
const ROOF_FRONT_Z = -1.42;

export function buildGazelle(kit: VehicleKit, isVan: boolean, roofMarkers = true): VehicleBounds {
  const { hiDetail, loDetail, bodyMat, wheels, frontPivots } = kit;
  const roof = isVan ? 2.45 : 2.15;
  const top = roof - 0.08;
  const back = isVan ? HALF_L - 0.06 : CAB_BACK;
  const roofFront: Yz = [top, ROOF_FRONT_Z];
  const line: Yz[] = [[0.92, FRONT], [1.06, FRONT + 0.12], COWL, roofFront, [top, back]];

  b(hiDetail, W * 0.42, 0.2, L - 0.2, G.M.metalDark, 0, 0.5, 0, true);
  addBody(hiDetail, bodyMat, {
    w: W,
    bottom: BOTTOM,
    top: line,
    wheels: isVan ? [FRONT_Z, REAR_Z] : [FRONT_Z],
    wheelR: WHEEL_R,
    wheelW: WHEEL_W,
  });
  const roofLen = back - ROOF_FRONT_Z;
  roundedRoof(hiDetail, bodyMat, W * 0.95, roofLen - 0.06, top, roof, ROOF_FRONT_Z + roofLen / 2);

  // Стекло лежит на скосе между капотом и крышей.
  const slope = (t: number): Yz => [
    COWL[0] + (top - COWL[0]) * t + 0.01,
    COWL[1] + (ROOF_FRONT_Z - COWL[1]) * t - 0.02,
  ];
  addCabFace(kit, { w: W, front: FRONT, glass: [slope(0.06), slope(0.9)], grilleTop: 0.93, lampY: 0.8, bumperY: 0.5 });
  for (const s of [-1, 1]) {
    // Глухая форточка между стойкой и дверью.
    const pane: Yz[] = [
      [COWL[0], COWL[1] + 0.14],
      [COWL[0], -1.5],
      [1.72, -1.5],
    ];
    profile(hiDetail, carGlassMat, pane, s * HALF_W - 0.012, s * HALF_W + 0.012).castShadow = false;
    addMirror(hiDetail, s, HALF_W, 1.44, -1.62, bodyMat, true);
  }
  const door = cabDoor(-1.0, 0.92, 0.52, top - 0.12);
  addCabDoors(hiDetail, HALF_W, door, bodyMat);
  beam(hiDetail, bodyMat, W * 0.6, 0.05, 0, [1.07, FRONT + 0.16], [COWL[0], COWL[1] - 0.04]);

  if (isVan) buildVan(kit, top, back);
  else buildFlatbed(kit);
  if (roofMarkers) addMarkers(hiDetail, W, roof + 0.03, ROOF_FRONT_Z + 0.2);
  addRearBar(kit, W, 0.62, HALF_L);

  addWheelSet(hiDetail, wheels, frontPivots, HALF_W, FRONT_Z, REAR_Z, WHEEL_R, WHEEL_W, {
    heavy: true,
    dualRear: !isVan,
    caliper: true,
  });

  // Силуэт дальней модели — тем же профилем.
  profile(loDetail, bodyMat, [[BOTTOM, FRONT], [BOTTOM, back], ...[...line].reverse()], -HALF_W, HALF_W);
  if (!isVan) b(loDetail, W, 1.5, HALF_L - CAB_BACK, tentMat, 0, 1.55, (HALF_L + CAB_BACK) / 2);

  return { halfWidth: HALF_W, halfLength: HALF_L, roofHeight: isVan ? roof : 2.4, wheelRadius: WHEEL_R, door };
}

/** Борт цельнометаллического фургона: выштамповки, сдвижная дверь справа, створки сзади. */
function buildVan({ hiDetail, bodyMat }: VehicleKit, top: number, back: number): void {
  const dk = G.M.mattePlastic;
  for (const side of [-1, 1]) {
    const x = side * (HALF_W + 0.01);
    for (const z of [-0.42, 0.72, 1.7, 2.6]) b(hiDetail, 0.03, 1.25, 0.03, dk, x, 1.6, z);
    b(hiDetail, 0.03, 0.05, 3.1, dk, x, 0.93, 1.15);
    // Задние створки с петлями и ручкой.
    b(hiDetail, W * 0.47, top - 0.86, 0.05, bodyMat, side * W * 0.237, (top + 0.78) / 2, back + 0.02);
    b(hiDetail, 0.04, 0.26, 0.05, G.M.chrome, side * W * 0.04, 1.35, back + 0.06);
    for (const y of [1.1, 2.0]) b(hiDetail, 0.04, 0.12, 0.05, dk, side * W * 0.475, y, back + 0.05);
  }
  b(hiDetail, 0.03, 0.04, 1.9, dk, HALF_W + 0.012, 2.1, 0.75);
  b(hiDetail, 0.04, 0.16, 0.05, G.M.chrome, HALF_W + 0.02, 1.35, -0.28);
}

/** Бортовая платформа под тентом. */
function buildFlatbed({ hiDetail, bodyMat }: VehicleKit): void {
  const front = CAB_BACK + 0.12;
  const back = HALF_L - 0.06;
  const len = back - front;
  const z = (front + back) / 2;
  const floorY = 0.86;
  const boardH = 0.42;
  const boardY = floorY + 0.05 + boardH / 2;
  b(hiDetail, W * 0.4, 0.24, len, G.M.metalDark, 0, 0.7, z);
  b(hiDetail, W, 0.1, len, bedMat, 0, floorY, z, true);
  for (const end of [front + 0.03, back - 0.03]) b(hiDetail, W, boardH, 0.06, bodyMat, 0, boardY, end, true);
  const tentBottom = boardY + boardH / 2 - 0.02;
  b(hiDetail, W * 0.96, 2.3 - tentBottom, len - 0.08, tentMat, 0, (2.3 + tentBottom) / 2, z, true);
  roundedRoof(hiDetail, tentMat, W * 0.96, len - 0.08, 2.3, 2.4, z);
  for (const side of [-1, 1]) {
    b(hiDetail, 0.06, boardH, len, bodyMat, side * (HALF_W - 0.03), boardY, z, true);
    for (let i = 0; i < 5; i += 1) {
      const rib = front + 0.12 + (i / 4) * (len - 0.24);
      b(hiDetail, 0.04, boardH, 0.05, G.M.metalDark, side * (HALF_W + 0.01), boardY, rib);
      // Ремни тента.
      b(
        hiDetail,
        0.02,
        2.3 - tentBottom,
        0.03,
        G.M.mattePlastic,
        side * (HALF_W * 0.96 + 0.005),
        (2.3 + tentBottom) / 2,
        rib
      );
    }
  }
}

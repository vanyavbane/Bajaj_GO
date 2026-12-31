/* =========================================================================
 * ТРАФИК: ОБЩИЕ ДЕТАЛИ (ФАСАД + ОПТИКА, НОМЕРА, ЛИЦО ГРУЗОВИКА, СТРОБ)
 * -------------------------------------------------------------------------
 * Материалы и типы вынесены в materials.ts, примитивы и колёса — в wheels.ts,
 * кузов/арки/двери/зеркала/крыша — в body.ts. Всё переэкспортируется отсюда,
 * чтобы сборщики машин держали один стабильный импорт.
 * ========================================================================= */
import * as THREE from 'three';
import { mergeStatic } from '../../mergeStatic.js';
import { G } from '../../state.js';
import { plateMaterial } from '../plate.js';
import { beam, type Yz } from '../shapes.js';
import {
  amberMat,
  brakeMat,
  carGlassMat,
  crazyAmberMat,
  crazyFrameMat,
  crazyRedMat,
  type CrazyVisual,
  drlMat,
  getHeadGlowMat,
  headMat,
  redReflectorMat,
  reverseMat,
  tailMat,
  type VehicleBounds,
  type VehicleKit,
} from './materials.js';
import { b } from './wheels.js';

export {
  ARCH_GAP,
  addBody,
  addCabDoors,
  addDoor,
  addMirror,
  buildDriverDoor,
  cabDoor,
  roundedRoof,
} from './body.js';
export {
  alertMat,
  amberMat,
  bedMat,
  brakeMat,
  busSignMat,
  carGlassMat,
  crateMat,
  type CrazyVisual,
  type DriverDoor,
  drlMat,
  farGlassMat,
  headMat,
  paint,
  reverseMat,
  tailMat,
  taxiSignMat,
  tentMat,
  trafficGlowMat,
  type VehicleBounds,
  type VehicleKit,
} from './materials.js';
export { addWheelSet, addWheelShadow, b, cylY } from './wheels.js';

export function addHeadGlow(parent: THREE.Object3D, x: number, y: number, z: number, scale = 0.95): void {
  const glare = new THREE.Sprite(getHeadGlowMat());
  glare.position.set(x, y, z);
  glare.scale.set(scale, scale, 1);
  glare.userData.headGlow = true;
  glare.userData.baseGlowScale = [glare.scale.x, glare.scale.y];
  parent.add(glare);
}

export function addHeadlight(parent: THREE.Object3D, x: number, y: number, z: number, w: number, h: number): void {
  b(parent, w + 0.06, h + 0.06, 0.05, G.M.chrome, x, y, z + 0.02);
  b(parent, w, h, 0.07, headMat, x, y, z);
  b(parent, w * 0.84, h * 0.28, 0.025, drlMat, x, y + h * 0.26, z - 0.035);
  addHeadGlow(parent, x, y, z - 0.07, 0.95);
}

export function addTaillight(parent: THREE.Object3D, x: number, y: number, z: number, w: number, h: number): void {
  b(parent, w + 0.04, h + 0.04, 0.045, G.M.mattePlastic, x, y, z - 0.01);
  b(parent, w, h, 0.05, tailMat, x, y, z);
  b(parent, w * 0.42, h * 0.32, 0.02, reverseMat, x - w * 0.22, y - h * 0.18, z + 0.03);
  b(parent, w * 0.34, h * 0.28, 0.02, brakeMat, x + w * 0.28, y + h * 0.2, z + 0.03);
}

export function addBlinker(
  parent: THREE.Object3D,
  blinkers: THREE.Object3D[],
  x: number,
  y: number,
  z: number,
  w = 0.12,
  h = 0.09
): void {
  const mesh = b(parent, w, h, 0.05, amberMat, x, y, z);
  mesh.visible = false;
  blinkers.push(mesh);
}

/** Упрощённые фары и габариты на дальнем LOD: склеиваются в один palette:glow-меш, ночью нет поп-ина. */
export function addLodLights(
  loDetail: THREE.Object3D,
  halfW: number,
  halfL: number,
  y: number,
  w = 0.34,
  h = 0.16
): void {
  const x = halfW * 0.68;
  for (const side of [-1, 1]) {
    b(loDetail, w, h, 0.05, headMat, side * x, y, -halfL - 0.01);
    b(loDetail, w, h, 0.05, tailMat, side * x, y, halfL + 0.01);
  }
}

export function addPlate(
  parent: THREE.Object3D,
  idx: number,
  x: number,
  y: number,
  z: number,
  yellow = false
): THREE.Mesh {
  return b(parent, 0.52, 0.13, 0.02, plateMaterial(idx, yellow), x, y, z);
}

export function addPlateLight(parent: THREE.Object3D, x: number, y: number, z: number): void {
  b(parent, 0.05, 0.025, 0.02, reverseMat, x - 0.2, y, z);
  b(parent, 0.05, 0.025, 0.02, reverseMat, x + 0.2, y, z);
}

interface CabFace {
  w: number;
  /** Передняя стенка кабины. */
  front: number;
  /** Лобовое стекло: нижняя и верхняя кромки. */
  glass: readonly [Yz, Yz];
  /** Высоты: верх решётки, фары, бампер. */
  grilleTop: number;
  lampY: number;
  bumperY: number;
  yellowPlate?: boolean;
}

/** Лицо грузовика. Всё крепится к передней стенке, поэтому ничего не висит перед ней. */
export function addCabFace({ hiDetail, blinkers, idx }: VehicleKit, face: CabFace): void {
  const { w, front, bumperY, lampY } = face;
  const dk = G.M.mattePlastic;
  beam(hiDetail, carGlassMat, w * 0.88, 0.06, 0, ...face.glass);

  const grilleBottom = bumperY + 0.17;
  const grilleH = face.grilleTop - grilleBottom;
  b(hiDetail, w * 0.44, grilleH, 0.06, dk, 0, grilleBottom + grilleH / 2, front - 0.01);
  const slats = Math.floor(grilleH / 0.08);
  for (let i = 0; i < slats; i += 1) {
    b(hiDetail, w * 0.4, 0.035, 0.03, G.M.chrome, 0, grilleBottom + ((i + 0.5) / slats) * grilleH, front - 0.05);
  }

  b(hiDetail, w * 1.01, 0.3, 0.24, dk, 0, bumperY, front - 0.05, true);
  b(hiDetail, w * 0.9, 0.14, 0.18, G.M.metalDark, 0, bumperY - 0.2, front - 0.04, true);
  addPlate(hiDetail, idx, 0, bumperY, front - 0.18, face.yellowPlate);
  for (const side of [-1, 1]) {
    addHeadlight(hiDetail, side * w * 0.335, lampY, front - 0.03, w * 0.17, 0.22);
    addBlinker(hiDetail, blinkers, side * w * 0.46, lampY, front - 0.03, w * 0.05, 0.2);
    addHeadlight(hiDetail, side * w * 0.22, bumperY, front - 0.17, 0.16, 0.1);
  }
}

/** Габаритные огни в ряд по верхней кромке. */
export function addMarkers(parent: THREE.Object3D, w: number, y: number, z: number): void {
  for (let i = -2; i <= 2; i += 1) b(parent, 0.11, 0.06, 0.07, amberMat, i * w * 0.15, y, z);
}

/** Задний брус грузовика с фонарями, поворотниками и номером: `z` — его задняя грань. */
export function addRearBar(
  { hiDetail, blinkers, idx }: VehicleKit,
  w: number,
  y: number,
  z: number,
  yellowPlate = false
): void {
  b(hiDetail, w * 0.97, 0.26, 0.12, G.M.mattePlastic, 0, y, z - 0.06, true);
  for (const side of [-1, 1]) {
    addTaillight(hiDetail, side * w * 0.36, y, z + 0.02, w * 0.12, 0.17);
    addBlinker(hiDetail, blinkers, side * w * 0.455, y, z + 0.02, w * 0.05, 0.16);
    b(hiDetail, 0.1, 0.07, 0.02, redReflectorMat, side * w * 0.22, y, z + 0.01);
  }
  addPlate(hiDetail, idx, 0, y, z + 0.015, yellowPlate);
  addPlateLight(hiDetail, 0, y + 0.09, z + 0.015);
}

/** Буквы и цифры из кубиков: строки сверху вниз. */
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  А: ['010', '101', '111', '101', '101'],
  З: ['110', '001', '010', '001', '110'],
  И: ['1001', '1001', '1011', '1101', '1001'],
  К: ['101', '101', '110', '101', '101'],
  М: ['10001', '11011', '10101', '10001', '10001'],
  С: ['011', '100', '100', '100', '011'],
  Т: ['111', '010', '010', '010', '010'],
  2: ['110', '001', '010', '100', '111'],
  4: ['101', '101', '111', '001', '001'],
};

/** Надпись высотой `h` по центру; `facing` −1 — смотрит вперёд, 1 — назад. */
export function addLetters(
  parent: THREE.Object3D,
  text: string,
  mat: THREE.Material,
  h: number,
  y: number,
  z: number,
  facing: -1 | 1
): void {
  const cell = h / 5;
  const glyphs = [...text].map((ch) => GLYPHS[ch]!);
  const cols = glyphs.reduce((sum, g) => sum + g[0]!.length + 1, -1);
  let col = 0;
  for (const glyph of glyphs) {
    for (const [row, line] of glyph.entries()) {
      for (const run of line.matchAll(/1+/g)) {
        const middle = col + run.index + run[0].length / 2 - cols / 2;
        b(parent, run[0].length * cell, cell, 0.02, mat, facing * middle * cell, y + (2 - row) * cell, z);
      }
    }
    col += glyph[0]!.length + 1;
  }
}

/**
 * Визуальный комплект неадекватного водителя: чередующаяся красно-оранжевая
 * строб-балка и парящий двусторонний воксельный знак «!» над транспортом.
 */
export function buildCrazyVisual(bounds: VehicleBounds, isTwoWheeler: boolean): CrazyVisual {
  const root = new THREE.Group();
  root.name = 'crazyVisual';
  root.visible = false;

  const barY = bounds.roofHeight + (isTwoWheeler ? 0.14 : 0.06);
  const barW = isTwoWheeler ? 0.44 : Math.min(0.96, bounds.halfWidth * 1.12);
  const lampW = barW * 0.38;
  const lampX = barW * 0.27;

  b(root, barW, 0.08, 0.18, crazyFrameMat, 0, barY, 0);
  const leftLamp = b(root, lampW, 0.12, 0.2, crazyRedMat, -lampX, barY + 0.07, 0);
  const rightLamp = b(root, lampW, 0.12, 0.2, crazyAmberMat, lampX, barY + 0.07, 0);

  const badgeBaseY = bounds.roofHeight + (isTwoWheeler ? 0.54 : 0.62);
  const badge = new THREE.Group();
  badge.position.set(0, badgeBaseY, 0);
  b(badge, 0.44, 0.54, 0.09, crazyFrameMat, 0, 0, 0);
  b(badge, 0.48, 0.05, 0.07, crazyRedMat, 0, 0.27, 0);
  b(badge, 0.48, 0.05, 0.07, crazyRedMat, 0, -0.27, 0);
  for (const side of [-1, 1]) {
    const z = side * 0.055;
    b(badge, 0.11, 0.25, 0.03, crazyAmberMat, 0, 0.07, z);
    b(badge, 0.11, 0.1, 0.03, crazyRedMat, 0, -0.15, z);
  }
  mergeStatic(badge, { palette: 'all' });
  root.add(badge);

  return { root, badge, leftLamp, rightLamp, badgeBaseY };
}

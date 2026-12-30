/* =========================================================================
 * ТРАФИК: ОБЩИЕ ДЕТАЛИ
 * -------------------------------------------------------------------------
 * Материалы (краска кузова по цвету, стекло, пластик, резина, оптика,
 * номера), примитивы и детали, из которых собраны все машины: колёса и
 * наборы колёс, арки, двери, зеркала, фары, фонари, поворотники, номера,
 * скруглённая крыша.
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../../state.js';
import { box, cylinder, roundedBox } from '../../geom.js';
import { plateMaterial } from '../plate.js';
import { type Yz, beam, profile, put } from '../shapes.js';
import { glowTex } from '../../scene.js';
import { mergeStatic } from '../../mergeStatic.js';

export let trafficGlowMat: THREE.SpriteMaterial;

export interface VehicleBounds {
  halfWidth: number;
  halfLength: number;
  roofHeight: number;
  /** По нему крутятся колёса: оборот — это пройденная окружность. */
  wheelRadius: number;
  /** Водительская дверь; у мотоцикла и автобуса её нет. */
  door?: DoorSpec;
}

/** Где на левом борту водительская дверь: середина по длине и высоте, размеры, высота стекла над ней. */
export interface DoorSpec {
  z: number;
  len: number;
  y: number;
  height: number;
  window: number;
  /** Насколько передняя кромка окна сверху отступает назад вслед за стойкой. */
  rake?: number;
}

/** Открытая дверь: пока закрыта, скрыта — её рисует сам кузов. */
export interface DriverDoor {
  group: THREE.Group;
  /** Петля у передней кромки. */
  hinge: THREE.Group;
  len: number;
  /** Середина двери вдоль машины и верх над дорогой, метры. */
  z: number;
  top: number;
}

/** Визуальная маркировка неадекватного водителя: строб-балка и парящий знак «!». */
export interface CrazyVisual {
  root: THREE.Group;
  badge: THREE.Group;
  leftLamp: THREE.Object3D;
  rightLamp: THREE.Object3D;
  badgeBaseY: number;
}

/** Что получает сборщик каждой машины: куда класть детали и что двигается отдельно. */
export interface VehicleKit {
  hiDetail: THREE.Object3D;
  loDetail: THREE.Object3D;
  bodyMat: THREE.Material;
  wheels: THREE.Group[];
  frontPivots: THREE.Group[];
  blinkers: THREE.Object3D[];
  /** Номер машины в пуле: от него окрас, номер и мелкие отличия. */
  idx: number;
}

interface WheelOptions {
  heavy?: boolean;
  spokes?: boolean;
  caliper?: boolean;
  dualRear?: boolean;
}

interface DoorOptions {
  /** Дверь кабины грузовика: во всю высоту, со своим окном. */
  cab?: boolean;
  /** Где висит подножка: рядом с колесом, а не поверх него. */
  stepZ?: number;
}

const TAU = Math.PI * 2;

/* ---------- материалы ---------- */

const paints = new Map<number, THREE.MeshStandardMaterial>();
export function paint(color: number): THREE.MeshStandardMaterial {
  let mat = paints.get(color);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.34,
      metalness: 0.35,
      envMapIntensity: 1.15,
    });
    paints.set(color, mat);
  }
  return mat;
}

export const headMat = new THREE.MeshStandardMaterial({
  color: 0xfff8e1,
  emissive: 0xffe082,
  emissiveIntensity: 1.7,
  roughness: 0.18,
});
export const tailMat = new THREE.MeshStandardMaterial({
  color: 0xff1744,
  emissive: 0xd50000,
  emissiveIntensity: 1.15,
  roughness: 0.3,
});
export const brakeMat = new THREE.MeshStandardMaterial({
  color: 0xff5252,
  emissive: 0xff1744,
  emissiveIntensity: 1.4,
  roughness: 0.3,
});
export const reverseMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  emissive: 0xfff7e0,
  emissiveIntensity: 1.0,
  roughness: 0.25,
});
export const amberMat = new THREE.MeshStandardMaterial({
  color: 0xffb300,
  emissive: 0xff8f00,
  emissiveIntensity: 1.25,
  roughness: 0.35,
});
export const drlMat = new THREE.MeshStandardMaterial({
  color: 0xf4f8ff,
  emissive: 0xdfe9ff,
  emissiveIntensity: 1.5,
  roughness: 0.2,
});
const redReflectorMat = new THREE.MeshStandardMaterial({
  color: 0xb71c1c,
  emissive: 0x7f0000,
  emissiveIntensity: 0.45,
  roughness: 0.4,
});
export const bedMat = new THREE.MeshStandardMaterial({ color: 0x5d646e, roughness: 0.72, metalness: 0.2 });
export const crateMat = new THREE.MeshStandardMaterial({ color: 0x8d6e63, roughness: 0.9 });
export const tentMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.92 });
const rubberDark = new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.95, metalness: 0.02 });
export const carGlassMat = new THREE.MeshStandardMaterial({
  color: 0x1a2a3a,
  roughness: 0.06,
  metalness: 0.55,
  envMapIntensity: 1.35,
  transparent: true,
  opacity: 0.62,
});
/** Стекло дальней модели: непрозрачное, поэтому склеивается с кузовом. */
export const farGlassMat = new THREE.MeshStandardMaterial({ color: 0x1a2a3a, roughness: 0.3, metalness: 0.55 });
const doorReflectorMat = new THREE.MeshStandardMaterial({
  color: 0xff3b30,
  emissive: 0xff2a1a,
  emissiveIntensity: 1.4,
});
export const alertMat = new THREE.MeshBasicMaterial({ color: 0xffab00 });
const crazyFrameMat = new THREE.MeshStandardMaterial({ color: 0x16181f, roughness: 0.75, metalness: 0.25 });
const crazyRedMat = new THREE.MeshStandardMaterial({
  color: 0xff2a2a,
  emissive: 0xff1744,
  emissiveIntensity: 2.2,
  roughness: 0.2,
});
const crazyAmberMat = new THREE.MeshStandardMaterial({
  color: 0xff9100,
  emissive: 0xff6d00,
  emissiveIntensity: 2.0,
  roughness: 0.2,
});
export const taxiSignMat = new THREE.MeshStandardMaterial({
  color: 0xffeb3b,
  emissive: 0xffa000,
  emissiveIntensity: 1.0,
  roughness: 0.3,
});
export const busSignMat = new THREE.MeshStandardMaterial({
  color: 0xfff3c0,
  emissive: 0xffd54f,
  emissiveIntensity: 0.9,
  roughness: 0.35,
});

// Блик фары встречной машины: additive-спрайт, а не постобработка.
let headGlowMat: THREE.SpriteMaterial | null = null;
function getHeadGlowMat(): THREE.SpriteMaterial {
  if (!headGlowMat) {
    headGlowMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffe6b0,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    trafficGlowMat = headGlowMat;
  }
  return headGlowMat;
}

/* ---------- геометрия ---------- */

export function b(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  castShadow = false
): THREE.Mesh {
  const smallest = Math.min(w, h, d);
  // Крупные панели и объёмные детали получают мягкую фаску; тонкие молдинги,
  // рамки и сигнальные элементы остаются чёткими. Всё склеивается mergeStatic.
  const geometry =
    smallest >= 0.08 && Math.max(w, h, d) >= 0.22
      ? roundedBox(w, h, d, Math.min(0.055, smallest * 0.22), 2)
      : box(w, h, d);
  return put(parent, geometry, mat, x, y, z, 0, 0, 0, castShadow);
}

function cylX(
  parent: THREE.Object3D,
  radius: number,
  width: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  seg = 12
): THREE.Mesh {
  return put(parent, cylinder(radius, radius, width, seg), mat, x, y, z, 0, 0, Math.PI / 2);
}

export function cylY(
  parent: THREE.Object3D,
  radius: number,
  height: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  seg = 10
): THREE.Mesh {
  return put(parent, cylinder(radius, radius, height, seg), mat, x, y, z);
}

/**
 * Тень колеса: неподвижный брусок внутри шины. Он склеивается с кузовом, а само
 * колесо крутится и теней не отбрасывает — иначе каждое стоило бы вызова в карте теней.
 */
export function addWheelShadow(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number
): void {
  // Сторона квадрата, вписанного в шину; ширина с запасом на поворот руля.
  const side = radius * 1.38;
  b(parent, width * 0.5, side, side, rubberDark, x, y, z, true);
}

function buildWheelParts(
  spin: THREE.Object3D,
  xOff: number,
  radius: number,
  width: number,
  sideSign: 1 | -1,
  opts: WheelOptions
): void {
  cylX(spin, radius, width, G.M.rubber, xOff, 0, 0, opts.heavy ? 14 : 12);

  // Боковины шины: два тёмных кольца по краям — визуальный протектор.
  for (const sx of [-1, 1]) {
    cylX(spin, radius * 0.93, 0.035, rubberDark, xOff + sx * (width / 2 - 0.005), 0, 0, 14);
  }

  cylX(spin, radius * 0.6, width + 0.02, G.M.metalDark, xOff, 0, 0, 10);
  const faceX = xOff + sideSign * (width / 2 + 0.025);

  const spokeCount = opts.heavy ? 6 : 5;
  if (opts.spokes !== false) {
    for (let i = 0; i < spokeCount; i += 1) {
      const spoke = b(spin, 0.035, radius * 0.95, opts.heavy ? 0.1 : 0.07, G.M.chrome, faceX, 0, 0);
      spoke.rotation.x = (i / spokeCount) * Math.PI;
    }
  }
  cylX(spin, radius * 0.2, width + 0.09, G.M.chrome, xOff, 0, 0, 10);

  // Болты вокруг втулки.
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * TAU;
    b(spin, 0.03, 0.04, 0.04, G.M.metalDark, faceX, Math.cos(a) * radius * 0.32, Math.sin(a) * radius * 0.32);
  }
}

function addFrontWheel(
  hiDetail: THREE.Object3D,
  wheels: THREE.Object3D[],
  frontPivots: THREE.Object3D[],
  x: number,
  z: number,
  radius: number,
  width: number,
  opts: WheelOptions
): void {
  const pivot = new THREE.Group();
  pivot.position.set(x, radius, z);
  const spin = new THREE.Group();
  pivot.add(spin);

  const sideSign: 1 | -1 = x >= 0 ? 1 : -1;
  buildWheelParts(spin, 0, radius, width, sideSign, opts);

  addWheelShadow(hiDetail, x, radius, z, radius, width);
  // Суппорт на hiDetail: склеивается с кузовом в общий меш (0 лишних draw calls на машину).
  if (opts.caliper) {
    b(hiDetail, 0.06, radius * 0.32, radius * 0.24, G.M.filterRed, x - sideSign * (width / 2 + 0.03), radius * 1.45, z);
  }

  hiDetail.add(pivot);
  wheels.push(spin);
  frontPivots.push(pivot);
}

/** Вся задняя ось (2 или 4 колеса) в одной группе spin: 1 draw call вместо 2–4. */
function addRearAxle(
  hiDetail: THREE.Object3D,
  wheels: THREE.Object3D[],
  x: number,
  z: number,
  radius: number,
  width: number,
  opts: WheelOptions
): void {
  const pivot = new THREE.Group();
  pivot.position.set(0, radius, z);
  const spin = new THREE.Group();
  pivot.add(spin);

  buildWheelParts(spin, -x, radius, width, -1, opts);
  buildWheelParts(spin, x, radius, width, 1, opts);
  if (opts.dualRear) {
    const inner = x - width - 0.06;
    buildWheelParts(spin, -inner, radius, width, -1, opts);
    buildWheelParts(spin, inner, radius, width, 1, opts);
  }
  for (const side of [-x, x]) addWheelShadow(hiDetail, side, radius, z, radius, width);

  hiDetail.add(pivot);
  wheels.push(spin);
}

/** От борта до середины колеса: шина не выступает за кузов. */
function wheelInset(width: number): number {
  return width / 2 + 0.03;
}

export function addWheelSet(
  hiDetail: THREE.Object3D,
  wheels: THREE.Object3D[],
  frontPivots: THREE.Object3D[],
  halfW: number,
  zF: number | null,
  zR: number | number[],
  radius: number,
  width: number,
  opts: WheelOptions = {}
): void {
  const x = halfW - wheelInset(width);
  if (zF != null) {
    addFrontWheel(hiDetail, wheels, frontPivots, -x, zF, radius, width, { ...opts, caliper: true });
    addFrontWheel(hiDetail, wheels, frontPivots, x, zF, radius, width, { ...opts, caliper: true });
  }
  const rearZ = Array.isArray(zR) ? zR : [zR];
  for (const z of rearZ) {
    addRearAxle(hiDetail, wheels, x, z, radius, width, opts);
  }
}

interface BodyShape {
  w: number;
  bottom: number;
  /** Верхняя линия кузова спереди назад: капот, линия окон, багажник или скос кабины. */
  top: readonly Yz[];
  /** Оси, которые проходят через этот кузов. */
  wheels: readonly number[];
  wheelR: number;
  wheelW: number;
  /** Накладка по кромке арки. */
  trim?: THREE.Material;
}

/** Зазор между шиной и кромкой арки. */
export const ARCH_GAP = 0.07;

/** Дуга арки от переднего нижнего угла к заднему, на расстоянии `reach` от оси колеса. */
function archLine(axleZ: number, r: number, reach: number, bottom: number): Yz[] {
  // Кузов может начинаться выше оси: тогда от круга остаётся только верх.
  const low = Math.asin(Math.min(1, Math.max(0, bottom - r) / reach));
  const steps = 8;
  return Array.from({ length: steps + 1 }, (_, i): Yz => {
    const a = Math.PI - low - ((Math.PI - 2 * low) * i) / steps;
    return [r + Math.sin(a) * reach, axleZ + Math.cos(a) * reach];
  });
}

/**
 * Кузов по профилю сбоку с настоящими колёсными нишами. Середина сплошная, борт —
 * пластина с круглыми вырезами, поэтому колесо стоит внутри, а не снаружи. Арки
 * должны целиком помещаться внутри профиля.
 */
export function addBody(parent: THREE.Object3D, mat: THREE.Material, shape: BodyShape): void {
  const { w, bottom, top, wheelR: r, wheelW, trim = mat } = shape;
  const front = top[0]![1];
  const back = top[top.length - 1]![1];
  const half = w / 2;
  // Глубина ниши с запасом на поворот колеса.
  const core = half - wheelW - 0.12;
  const reach = r + ARCH_GAP;
  const niche = r + reach - bottom;
  const overTop = [...top].reverse();
  profile(parent, mat, [[bottom, front], [bottom, back], ...overTop], -core, core);

  const axles = [...shape.wheels].sort((p, q) => p - q);
  const outline: Yz[] = [[bottom, front]];
  for (const z of axles) {
    const arch = archLine(z, r, reach, bottom);
    outline.push(...(bottom < r ? [[bottom, z - reach] as const, ...arch, [bottom, z + reach] as const] : arch));
  }
  outline.push([bottom, back], ...overTop);

  for (const side of [-1, 1]) {
    profile(parent, mat, outline, side < 0 ? -half : core, side < 0 ? -core : half);
    for (const z of axles) {
      b(parent, 0.02, niche, reach * 2, G.M.mattePlastic, side * core, bottom + niche / 2, z);
      const lip = [...archLine(z, r, reach, bottom), ...archLine(z, r, reach + 0.05, bottom).reverse()];
      profile(parent, trim, lip, side * half - 0.025, side * half + 0.025);
    }
  }
}

export function addDoor(
  parent: THREE.Object3D,
  side: number,
  halfW: number,
  z: number,
  len: number,
  height: number,
  y: number,
  bodyMat: THREE.Material,
  opts: DoorOptions = {}
): void {
  const x = side * (halfW + 0.025);
  const dk = G.M.mattePlastic;
  b(parent, 0.05, height, len, bodyMat, x, y, z);
  // Контур двери: 4 тонких блока по периметру.
  const cx = x + side * 0.035;
  b(parent, 0.02, 0.03, len, dk, cx, y + height / 2, z);
  b(parent, 0.02, 0.03, len, dk, cx, y - height / 2, z);
  b(parent, 0.02, height, 0.03, dk, cx, y, z - len / 2);
  b(parent, 0.02, height, 0.03, dk, cx, y, z + len / 2);
  // Линия остекления: у легковой — верх двери, у кабины — низ окна.
  const belt = opts.cab ? y : y + height * 0.45;
  if (opts.cab) b(parent, 0.02, height * 0.4, len * 0.84, carGlassMat, cx - side * 0.005, y + height * 0.24, z);
  b(parent, 0.02, 0.025, len * 0.86, G.M.chrome, cx, belt, z);
  // Ручка у задней кромки, молдинг, замок.
  if (opts.cab) b(parent, 0.04, 0.18, 0.05, G.M.chrome, cx, y - height * 0.12, z + len * 0.4);
  else b(parent, 0.04, 0.035, 0.1, G.M.chrome, cx, y + height * 0.3, z + len * 0.3);
  b(parent, 0.025, 0.04, len * 0.9, dk, cx, y - height * 0.34, z);
  if (opts.stepZ !== undefined)
    b(parent, 0.24, 0.06, 0.44, G.M.metalDark, side * halfW, y - height / 2 - 0.16, opts.stepZ);
}

/** Дверь кабины грузовика от `bottom` до `top`: верхняя часть — окно. */
export function cabDoor(z: number, len: number, bottom: number, top: number): DoorSpec {
  const window = (top - bottom) * 0.46;
  const height = top - bottom - window;
  return { z, len, y: bottom + height / 2, height, window };
}

/** Обе двери кабины с подножками у передней кромки. */
export function addCabDoors(
  parent: THREE.Object3D,
  halfW: number,
  { z, len, y, height, window }: DoorSpec,
  bodyMat: THREE.Material,
  stepZ?: number
): void {
  for (const side of [-1, 1]) {
    addDoor(parent, side, halfW, z, len, height + window, y + window / 2, bodyMat, { cab: true, stepZ });
  }
}

/** Распахнутая дверь на петле и тёмный проём под ней. */
export function buildDriverDoor(halfW: number, spec: DoorSpec, bodyMat: THREE.Material): DriverDoor {
  const { z, len, y, height, window, rake = 0 } = spec;
  const group = new THREE.Group();
  const hinge = new THREE.Group();
  const x = -(halfW + 0.075);
  const front = z - len / 2;
  const belt = y + height / 2;
  const top = belt + window;
  const back = front + len;
  const opening: Yz[] = [
    [y - height / 2, front],
    [y - height / 2, back],
    [top, back],
    [top, front + rake],
    [belt, front],
  ];
  profile(group, G.M.mattePlastic, opening, x - 0.015, x + 0.015);
  hinge.position.set(x - 0.03, y, front);
  b(hinge, 0.07, height, len, bodyMat, 0, 0, len / 2);
  b(hinge, 0.03, height * 0.8, len * 0.86, G.M.mattePlastic, 0.045, 0, len / 2);
  b(hinge, 0.06, 0.05, len * 0.4, G.M.chrome, 0.07, height * 0.12, len * 0.5);
  const sill = height / 2;
  profile(
    hinge,
    farGlassMat,
    [
      [sill, 0.05],
      [sill, len - 0.05],
      [sill + window, len - 0.05],
      [sill + window, rake + 0.05],
    ],
    -0.02,
    0.02
  );
  b(hinge, 0.06, 0.05, len - rake, bodyMat, 0, sill + window, (len + rake) / 2);
  // Катафот изнутри смотрит назад, на байк: распахнутую дверь видно и ночью.
  b(hinge, 0.02, 0.1, len * 0.5, doorReflectorMat, 0.07, -height * 0.25, len * 0.62);
  mergeStatic(hinge, { palette: 'one' });
  group.add(hinge);
  group.visible = false;
  return { group, hinge, len, z, top };
}

/** Зеркало на борту `side`; `halfW` — расстояние от середины машины до крепления. */
export function addMirror(
  parent: THREE.Object3D,
  side: number,
  halfW: number,
  y: number,
  z: number,
  bodyMat: THREE.Material,
  big = false
): void {
  const s = side;
  const x = side * halfW;
  const scale = big ? 1.55 : 1;
  b(parent, 0.18 * scale, 0.035, 0.035, G.M.mattePlastic, x + s * 0.1 * scale, y + 0.03, z);
  b(parent, 0.18 * scale, 0.035, 0.035, G.M.mattePlastic, x + s * 0.1 * scale, y - 0.03, z);
  b(parent, 0.11 * scale, 0.13 * scale, 0.22 * scale, bodyMat, x + s * 0.2 * scale, y, z);
  b(parent, 0.012, 0.09 * scale, 0.16 * scale, carGlassMat, x + s * 0.26 * scale, y, z);
  b(parent, 0.02, 0.035, 0.06, amberMat, x + s * 0.2 * scale, y - 0.045 * scale, z - 0.1 * scale);
  if (big) {
    b(parent, 0.08, 0.16, 0.1, G.M.mattePlastic, x + s * 0.22, y - 0.16, z);
    b(parent, 0.012, 0.1, 0.07, carGlassMat, x + s * 0.27, y - 0.16, z);
  }
}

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

/** Крыша от `bottom` до `top`: каждый слой меньше нижнего. */
export function roundedRoof(
  parent: THREE.Object3D,
  mat: THREE.Material,
  w: number,
  len: number,
  bottom: number,
  top: number,
  z: number,
  layers = 2
): void {
  const h = (top - bottom) / layers;
  for (let i = 0; i < layers; i += 1)
    b(parent, w - i * 0.12, h, len - i * 0.12, mat, 0, bottom + h * (i + 0.5), z, true);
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

  // Бампер двух уровней, противотуманки и номер на нём.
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
      // Соседние кубики строки — один брусок.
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
 * Скрыт у обычных водителей (0 draw calls); у активных склеен через mergeStatic.
 */
export function buildCrazyVisual(bounds: VehicleBounds, isTwoWheeler: boolean): CrazyVisual {
  const root = new THREE.Group();
  root.name = 'crazyVisual';
  root.visible = false;

  const barY = bounds.roofHeight + (isTwoWheeler ? 0.14 : 0.06);
  const barW = isTwoWheeler ? 0.44 : Math.min(0.96, bounds.halfWidth * 1.12);
  const lampW = barW * 0.38;
  const lampX = barW * 0.27;

  // Основание строб-балки на крыше (для машин/грузовиков) или компактная перемычка (для мото/самоката).
  b(root, barW, 0.08, 0.18, crazyFrameMat, 0, barY, 0);

  // Чередующиеся огни строба: левый — алый, правый — огненно-оранжевый.
  const leftLamp = b(root, lampW, 0.12, 0.2, crazyRedMat, -lampX, barY + 0.07, 0);
  const rightLamp = b(root, lampW, 0.12, 0.2, crazyAmberMat, lampX, barY + 0.07, 0);

  // Парящий двусторонний знак «!» в тёмной рамке — читается и днём, и ночью, и на LOD.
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

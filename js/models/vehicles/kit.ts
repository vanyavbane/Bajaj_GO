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
import { box, cylinder } from '../../geom.js';
import { plateMaterial } from '../plate.js';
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
  verticalHandle?: boolean;
  lock?: boolean;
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
export const redReflectorMat = new THREE.MeshStandardMaterial({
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

function add(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  castShadow = false
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (castShadow) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  parent.add(mesh);
  return mesh;
}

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
  return add(parent, box(w, h, d), mat, x, y, z, castShadow);
}

export function cylX(
  parent: THREE.Object3D,
  radius: number,
  width: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  seg = 12
): THREE.Mesh {
  const mesh = new THREE.Mesh(cylinder(radius, radius, width, seg), mat);
  mesh.rotation.z = Math.PI / 2;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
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
  const mesh = new THREE.Mesh(cylinder(radius, radius, height, seg), mat);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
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
  const tire = new THREE.Mesh(cylinder(radius, radius, width, opts.heavy ? 14 : 12), G.M.rubber);
  tire.rotation.z = Math.PI / 2;
  tire.position.x = xOff;
  spin.add(tire);

  // Боковины шины: два тёмных кольца по краям — визуальный протектор.
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(cylinder(radius * 0.93, radius * 0.93, 0.035, 14), rubberDark);
    side.rotation.z = Math.PI / 2;
    side.position.x = xOff + sx * (width / 2 - 0.005);
    spin.add(side);
  }

  cylX(spin, radius * 0.58, width + 0.02, opts.heavy ? G.M.metalDark : G.M.chrome, xOff, 0, 0, 10);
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
  top: number;
  front: number;
  back: number;
  /** Оси, которые проходят через этот кузов. */
  wheels: readonly number[];
  wheelR: number;
  wheelW: number;
  /** Накладка по кромке арки. */
  trim?: THREE.Material;
}

/** Зазор между шиной и кромкой арки. */
export const ARCH_GAP = 0.07;

/**
 * Кузов с настоящими колёсными нишами. Середина сплошная, по бортам кузов
 * прерывается над каждым колесом, поэтому колесо стоит внутри, а не снаружи.
 */
export function addBody(parent: THREE.Object3D, mat: THREE.Material, shape: BodyShape): void {
  const { w, bottom, top, front, back, wheelR: r, wheelW, trim = mat } = shape;
  const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    if (x1 - x0 < 0.005 || y1 - y0 < 0.005 || z1 - z0 < 0.005) return;
    b(parent, x1 - x0, y1 - y0, z1 - z0, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, true);
  };
  const half = w / 2;
  // Глубина ниши с запасом на поворот колеса.
  const core = half - wheelW - 0.12;
  const reach = r + ARCH_GAP;
  const archTop = r + reach;
  slab(-core, core, bottom, top, front, back);
  for (const side of [-1, 1]) {
    const slabSide = (y0: number, y1: number, z0: number, z1: number) =>
      slab(side < 0 ? -half : core, side < 0 ? -core : half, y0, y1, z0, z1);
    let from = front;
    for (const z of [...shape.wheels].sort((p, q) => p - q)) {
      const a = Math.max(front, z - reach);
      const c = Math.min(back, z + reach);
      slabSide(bottom, top, from, a);
      slabSide(Math.max(bottom, archTop), top, a, c);
      // Скруглённые верхние углы арки.
      const step = r * 0.3;
      if (archTop - step > bottom) {
        if (z - reach >= front) slabSide(archTop - step, archTop, a, a + step);
        if (z + reach <= back) slabSide(archTop - step, archTop, c - step, c);
      }
      b(
        parent,
        0.02,
        Math.min(top, archTop) - bottom,
        c - a,
        G.M.mattePlastic,
        side * core,
        (bottom + Math.min(top, archTop)) / 2,
        (a + c) / 2
      );
      if (archTop < top) b(parent, 0.05, 0.06, c - a - step * 2, trim, side * half, archTop + 0.03, (a + c) / 2);
      from = c;
    }
    slabSide(bottom, top, from, back);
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
  // Ручка у задней кромки, линия остекления, молдинг, замок.
  if (opts.verticalHandle) {
    b(parent, 0.04, 0.18, 0.05, G.M.chrome, cx, y + height * 0.18, z + len * 0.32);
  } else {
    b(parent, 0.04, 0.035, 0.1, G.M.chrome, cx, y + height * 0.3, z + len * 0.3);
  }
  b(parent, 0.02, 0.025, len * 0.86, G.M.chrome, cx, y + height * 0.45, z);
  b(parent, 0.025, 0.04, len * 0.9, dk, cx, y - height * 0.34, z);
  if (opts.lock !== false) b(parent, 0.02, 0.03, 0.03, G.M.chrome, cx, y + height * 0.15, z - len * 0.34);
  if (opts.stepZ !== undefined) {
    b(parent, 0.4, 0.07, 0.4, G.M.metalDark, side * (halfW - 0.18), y - height / 2 - 0.16, opts.stepZ);
    b(parent, 0.06, 0.16, 0.4, G.M.metalDark, side * (halfW - 0.36), y - height / 2 - 0.05, opts.stepZ);
  }
}

/** Распахнутая дверь на петле и тёмный проём под ней. */
export function buildDriverDoor(halfW: number, spec: DoorSpec, bodyMat: THREE.Material): DriverDoor {
  const { z, len, y, height, window } = spec;
  const group = new THREE.Group();
  const hinge = new THREE.Group();
  const x = -(halfW + 0.075);
  b(group, 0.03, height + window, len, G.M.mattePlastic, x, y + window / 2, z);
  hinge.position.set(x - 0.03, y, z - len / 2);
  b(hinge, 0.07, height, len, bodyMat, 0, 0, len / 2);
  b(hinge, 0.03, height * 0.8, len * 0.86, G.M.mattePlastic, 0.045, 0, len / 2);
  b(hinge, 0.06, 0.05, len * 0.4, G.M.chrome, 0.07, height * 0.12, len * 0.5);
  if (window > 0) {
    b(hinge, 0.04, window, len * 0.84, farGlassMat, 0, (height + window) / 2, len * 0.5);
    b(hinge, 0.06, 0.05, len, bodyMat, 0, height / 2 + window, len / 2);
  }
  // Катафот изнутри смотрит назад, на байк: распахнутую дверь видно и ночью.
  b(hinge, 0.02, 0.1, len * 0.5, doorReflectorMat, 0.07, -height * 0.25, len * 0.62);
  mergeStatic(hinge, { palette: 'one' });
  group.add(hinge);
  group.visible = false;
  return { group, hinge, len, z, top: y + height / 2 + window };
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

export function roundedRoof(
  parent: THREE.Object3D,
  w: number,
  roofY: number,
  len: number,
  z: number,
  mat: THREE.Material,
  steps = 2
): void {
  for (let i = 0; i < steps; i += 1) {
    const inset = (i + 1) * 0.06;
    const ww = w - inset * 2;
    if (ww <= 0) break;
    b(parent, ww, 0.055, len - inset * 2, mat, 0, roofY + 0.035 - i * 0.045, z);
  }
}

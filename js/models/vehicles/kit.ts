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
import { createCanvasTexture } from '../../render/canvasTexture.js';
import { glowTex } from '../../scene.js';

export let trafficGlowMat: THREE.SpriteMaterial | undefined;

export interface VehicleBounds {
  halfWidth: number;
  halfLength: number;
  roofHeight: number;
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
  step?: boolean;
}

const TAU = Math.PI * 2;
const PLATE_TEXT = [
  'А123ВС 77',
  'В456ЕК 50',
  'Е789МН 99',
  'К321ОР 47',
  'М654СТ 78',
  'Н987УХ 23',
  'О147АВ 116',
  'Р258ВЕ 61',
  'С369КМ 36',
  'Т741НР 52',
];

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

const plateMats = new Map<string, THREE.MeshStandardMaterial>();
function plateMaterial(idx: number, yellow: boolean): THREE.MeshStandardMaterial {
  const key = (yellow ? 'y' : 'w') + (idx % PLATE_TEXT.length);
  let mat = plateMats.get(key);
  if (!mat) {
    const text = PLATE_TEXT[idx % PLATE_TEXT.length] ?? 'А123ВС 77';
    const tex = createCanvasTexture(256, 64, (ctx, w, h) => {
      ctx.fillStyle = yellow ? '#f2c200' : '#f5f5f5';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = yellow ? '#3a2c00' : '#181818';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#111111';
      ctx.font = 'bold 38px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 2);
    });
    mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.1 });
    plateMats.set(key, mat);
  }
  return mat;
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

function addWheel(
  hiDetail: THREE.Object3D,
  wheels: THREE.Object3D[],
  frontPivots: THREE.Object3D[],
  x: number,
  z: number,
  radius: number,
  width: number,
  isFront: boolean,
  opts: WheelOptions = {}
): void {
  const pivot = new THREE.Group();
  pivot.position.set(x, radius, z);
  const spin = new THREE.Group();
  pivot.add(spin);

  const tire = new THREE.Mesh(cylinder(radius, radius, width, opts.heavy ? 14 : 12), G.M.rubber);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  spin.add(tire);

  // Боковины шины: два тёмных кольца по краям — визуальный протектор.
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(cylinder(radius * 0.93, radius * 0.93, 0.035, 14), rubberDark);
    side.rotation.z = Math.PI / 2;
    side.position.x = sx * (width / 2 - 0.005);
    spin.add(side);
  }

  cylX(spin, radius * 0.58, width + 0.02, opts.heavy ? G.M.metalDark : G.M.chrome, 0, 0, 0, 10);
  const sideSign = x >= 0 ? 1 : -1;
  const faceX = sideSign * (width / 2 + 0.025);

  const spokeCount = opts.heavy ? 6 : 5;
  if (opts.spokes !== false) {
    for (let i = 0; i < spokeCount; i += 1) {
      const spoke = b(spin, 0.035, radius * 0.95, opts.heavy ? 0.1 : 0.07, G.M.chrome, faceX, 0, 0);
      spoke.rotation.x = (i / spokeCount) * Math.PI;
    }
  }
  cylX(spin, radius * 0.2, width + 0.09, G.M.chrome, 0, 0, 0, 10);

  // Болты вокруг втулки.
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * TAU;
    b(spin, 0.03, 0.04, 0.04, G.M.metalDark, faceX, Math.cos(a) * radius * 0.32, Math.sin(a) * radius * 0.32);
  }
  if (opts.caliper) {
    b(spin, 0.06, radius * 0.32, radius * 0.24, G.M.filterRed, -sideSign * (width * 0.18), radius * 0.12, 0);
  }

  hiDetail.add(pivot);
  wheels.push(spin);
  if (isFront) frontPivots.push(pivot);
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
  const x = halfW - 0.02;
  if (zF != null) {
    addWheel(hiDetail, wheels, frontPivots, -x, zF, radius, width, true, { ...opts, caliper: true });
    addWheel(hiDetail, wheels, frontPivots, x, zF, radius, width, true, { ...opts, caliper: true });
  }
  const rearZ = Array.isArray(zR) ? zR : [zR];
  for (const z of rearZ) {
    if (opts.dualRear) {
      addWheel(hiDetail, wheels, frontPivots, -x, z, radius, width, false, opts);
      addWheel(hiDetail, wheels, frontPivots, x, z, radius, width, false, opts);
      addWheel(hiDetail, wheels, frontPivots, -(x - width - 0.06), z, radius, width, false, opts);
      addWheel(hiDetail, wheels, frontPivots, x - width - 0.06, z, radius, width, false, opts);
    } else {
      addWheel(hiDetail, wheels, frontPivots, -x, z, radius, width, false, opts);
      addWheel(hiDetail, wheels, frontPivots, x, z, radius, width, false, opts);
    }
  }
}

export function addArch(
  parent: THREE.Object3D,
  side: number,
  halfW: number,
  z: number,
  radius: number,
  bodyMat: THREE.Material,
  blackPlastic = false
): void {
  const x = side * (halfW + 0.005);
  const trim = blackPlastic ? G.M.mattePlastic : bodyMat;
  // Внутренняя арка: тёмный свод, чтобы из-под крыла не просвечивал фон.
  b(parent, 0.07, radius * 1.45, radius * 2.05, G.M.mattePlastic, side * (halfW - 0.12), radius, z);
  // Внешняя накладка по контуру арки.
  b(parent, 0.07, 0.08, radius * 2.12, trim, x, radius * 1.5, z);
  b(parent, 0.07, radius * 0.9, 0.09, trim, x, radius * 1.3, z - radius * 0.98);
  b(parent, 0.07, radius * 0.9, 0.09, trim, x, radius * 1.3, z + radius * 0.98);
  // Брызговик за аркой.
  b(parent, 0.06, 0.24, 0.1, G.M.mattePlastic, x, radius * 0.85, z + radius + 0.08);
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
  if (opts.step) {
    b(parent, 0.5, 0.07, 0.55, G.M.metalDark, side * (halfW - 0.18), y - height / 2 - 0.16, z);
    b(parent, 0.06, 0.16, 0.6, G.M.metalDark, side * (halfW - 0.42), y - height / 2 - 0.05, z);
  }
}

export function addMirror(
  parent: THREE.Object3D,
  side: number,
  x: number,
  y: number,
  z: number,
  bodyMat: THREE.Material,
  big = false
): void {
  const s = side;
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

export function addHeadlight(parent: THREE.Object3D, x: number, y: number, z: number, w: number, h: number): void {
  b(parent, w + 0.06, h + 0.06, 0.05, G.M.chrome, x, y, z + 0.02);
  b(parent, w, h, 0.07, headMat, x, y, z);
  b(parent, w * 0.84, h * 0.28, 0.025, drlMat, x, y + h * 0.26, z - 0.035);
  const glare = new THREE.Sprite(getHeadGlowMat());
  glare.position.set(x, y, z - 0.07);
  glare.scale.set(0.95, 0.95, 1);
  glare.userData.headGlow = true;
  glare.userData.baseGlowScale = [glare.scale.x, glare.scale.y];
  parent.add(glare);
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

/* =========================================================================
 * КОНСТРУКЦИИ: 3D-МОДЕЛИ ЭСТАКАД, КОРОТКИХ ТОННЕЛЕЙ И VOXEL-ТРАМПЛИНОВ
 * -------------------------------------------------------------------------
 * Все общие материалы кешируются один раз, геометрия коробок берётся из
 * общего кеша box(), неподвижные детали склеиваются через mergeStatic.
 * ========================================================================= */
import * as THREE from 'three';
import type { RoadAnchor } from '../game-state.js';
import { box } from '../geom.js';
import { mergeStatic } from '../mergeStatic.js';
import { createCanvasTexture } from '../render/canvasTexture.js';
import { G } from '../state.js';

interface DecoCar {
  mesh: THREE.Group;
  dir: 1 | -1;
}

export interface MegaUserData {
  type: 'bridge' | 'tunnel';
  s: number;
  anchor: RoadAnchor | null;
  decoCars?: DecoCar[];
  length?: number;
}

function addBox(
  parent: THREE.Object3D,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  shadow?: 'cast' | 'both',
  rx = 0,
  ry = 0
): THREE.Mesh {
  const m = new THREE.Mesh(box(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx || ry) m.rotation.set(rx, ry, 0);
  if (shadow) m.castShadow = true;
  if (shadow === 'both') m.receiveShadow = true;
  parent.add(m);
  return m;
}

let overpassHeightSignMaterial: THREE.MeshStandardMaterial | null = null;
let overpassClearanceMaterial: THREE.MeshStandardMaterial | null = null;
let overpassMarkingsMaterial: THREE.MeshStandardMaterial | null = null;
let overpassAmberMaterial: THREE.MeshStandardMaterial | null = null;
let overpassDecoCarMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] | null = null;
let tunnelBulbMaterial: THREE.MeshStandardMaterial | null = null;

function sharedOverpassMats(): {
  markings: THREE.MeshStandardMaterial;
  amber: THREE.MeshStandardMaterial;
  decoCars: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
} {
  if (!overpassMarkingsMaterial) {
    overpassMarkingsMaterial = new THREE.MeshStandardMaterial({ color: 0xd8d9d4, roughness: 0.82 });
  }
  if (!overpassAmberMaterial) {
    overpassAmberMaterial = new THREE.MeshStandardMaterial({ color: 0xa77b35, roughness: 0.7, metalness: 0.18 });
  }
  if (!overpassDecoCarMats) {
    overpassDecoCarMats = [
      new THREE.MeshStandardMaterial({ color: 0x9b713b, roughness: 0.48, metalness: 0.28 }),
      new THREE.MeshStandardMaterial({ color: 0x496b83, roughness: 0.48, metalness: 0.28 }),
    ];
  }
  return { markings: overpassMarkingsMaterial, amber: overpassAmberMaterial, decoCars: overpassDecoCarMats };
}

function heightSignMaterial(): THREE.MeshStandardMaterial {
  if (!overpassHeightSignMaterial) {
    const texture = createCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 119, 0, Math.PI * 2);
      ctx.fillStyle = '#f5f4ef';
      ctx.fill();
      ctx.lineWidth = 19;
      ctx.strokeStyle = '#b52d32';
      ctx.stroke();
      ctx.fillStyle = '#20242b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 66px Arial';
      ctx.fillText('5,0', w / 2, h / 2 - 9);
      ctx.font = '700 27px Arial';
      ctx.fillText('м', w / 2, h / 2 + 54);
    });
    overpassHeightSignMaterial = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.68,
      metalness: 0.04,
      side: THREE.DoubleSide,
      emissive: 0x171717,
    });
  }
  return overpassHeightSignMaterial;
}

function clearanceBarMaterial(): THREE.MeshStandardMaterial {
  if (!overpassClearanceMaterial) {
    const texture = createCanvasTexture(512, 96, (ctx, w, h) => {
      ctx.fillStyle = '#d8d8d2';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#a83235';
      ctx.lineWidth = 34;
      for (let x = -h; x < w + h; x += 92) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + h, 0);
        ctx.stroke();
      }
      ctx.strokeStyle = '#343b45';
      ctx.lineWidth = 5;
      ctx.strokeRect(3, 3, w - 6, h - 6);
    });
    overpassClearanceMaterial = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.78,
      metalness: 0.08,
    });
  }
  return overpassClearanceMaterial;
}

export function createOverpassStructure(): THREE.Group {
  const g = new THREE.Group();
  const concrete = G.M.concrete;
  const steel = G.M.bridgeSteel;
  const road = G.M.road;
  const chrome = G.M.chrome;
  const { markings, amber, decoCars: decoCarMats } = sharedOverpassMats();
  const signMat = heightSignMaterial();
  const clearanceMat = clearanceBarMaterial();

  // Четыре массивные опоры с фундаментами, капителями и обслуживаемыми стыками.
  for (const px of [-14.2, -10.3, 10.3, 14.2]) {
    addBox(g, concrete, 2.9, 0.7, 3.8, px, 0.35, 0, 'both');
    addBox(g, concrete, 1.4, 8.8, 2.6, px, 4.4, 0, 'both');
    addBox(g, concrete, 2.25, 0.62, 3.35, px, 8.12, 0, 'both');
    addBox(g, steel, 1.72, 0.16, 2.9, px, 8.48, 0);
    for (const side of [-1, 1]) {
      addBox(g, steel, 0.12, 6.9, 0.12, px - 0.42, 4.4, side * 1.34);
      addBox(g, steel, 0.12, 6.9, 0.12, px + 0.42, 4.4, side * 1.34);
      addBox(g, amber, 0.9, 0.12, 0.035, px, 0.92, side * 1.33);
    }
    for (const dx of [-0.62, 0.62]) {
      addBox(g, chrome, 0.16, 0.12, 0.16, px + dx, 8.59, 0.95);
      addBox(g, chrome, 0.16, 0.12, 0.16, px + dx, 8.59, -0.95);
    }
  }

  // Несущая плита, боковые рёбра жёсткости и продольные стальные балки снизу.
  addBox(g, concrete, 44, 1.35, 10.5, 0, 9.2, 0, 'both');
  addBox(g, steel, 44, 0.65, 11.1, 0, 8.35, 0);
  for (const z of [-4.25, -2.15, 0, 2.15, 4.25]) {
    addBox(g, steel, 43.2, 0.42, 0.34, 0, 7.78, z);
  }
  for (let x = -19.2; x <= 19.2; x += 4.8) {
    addBox(g, steel, 0.28, 0.42, 11.25, x, 7.55, 0);
  }
  for (const z of [-5.34, 5.34]) {
    addBox(g, concrete, 44, 0.72, 0.28, 0, 8.92, z);
    addBox(g, steel, 43.5, 0.12, 0.12, 0, 8.48, z);
  }

  // Верхний проезд: асфальт, разделительная линия, краевые линии и деформационные швы.
  addBox(g, road, 43.7, 0.12, 9.7, 0, 9.93, 0);
  for (let x = -19.5; x <= 19.5; x += 4.6) {
    addBox(g, markings, 2.35, 0.025, 0.13, x, 10.005, 0);
  }
  for (const z of [-4.35, 4.35]) {
    addBox(g, markings, 43.3, 0.025, 0.11, 0, 10.005, z);
  }
  for (const x of [-20.4, 20.4]) {
    addBox(g, steel, 0.12, 0.035, 9.25, x, 10.01, 0);
  }

  // Бетонные парапеты и двухуровневые стальные перила по краям верхней дороги.
  for (const side of [-1, 1]) {
    const z = side * 4.92;
    addBox(g, concrete, 43.8, 0.56, 0.46, 0, 10.24, z, 'both');
    addBox(g, steel, 43.8, 0.16, 0.18, 0, 10.67, z);
    addBox(g, steel, 43.8, 0.13, 0.14, 0, 11.12, z);
    for (let x = -20.5; x <= 20.5; x += 2.55) {
      addBox(g, steel, 0.14, 1.02, 0.16, x, 10.76, z);
      addBox(g, amber, 0.34, 0.12, 0.035, x, 10.34, z - side * 0.245);
    }
  }

  // Съезды и боковые консоли.
  for (const side of [-1, 1]) {
    addBox(g, concrete, 5.2, 0.45, 28, side * 16.5, 4.4, side * 8, undefined, side * 0.28, side * 0.35);
    addBox(g, steel, 0.18, 0.2, 26.5, side * 18.9, 4.85, side * 8, undefined, side * 0.28, side * 0.35);
  }

  // Ограничитель габарита: нижняя кромка планки на отметке 5,0 м.
  for (const side of [-1, 1]) {
    const z = side * 5.58;
    for (const x of [-7.8, 7.8]) {
      addBox(g, steel, 0.2, 2.68, 0.22, x, 6.7, z);
      addBox(g, chrome, 0.34, 0.16, 0.34, x, 8.02, z);
    }
    addBox(g, clearanceMat, 15.8, 0.3, 0.42, 0, 5.18, z);
    addBox(g, steel, 15.9, 0.1, 0.5, 0, 5.38, z);
    const sign = new THREE.Mesh(new THREE.CircleGeometry(0.62, 40), signMat);
    sign.position.set(0, 6.08, z + side * 0.28);
    if (side < 0) sign.rotation.y = Math.PI;
    g.add(sign);
    addBox(g, steel, 0.16, 0.5, 0.18, 0, 5.53, z + side * 0.28);
  }

  // Пара анимируемых машинок на верхнем полотне.
  const decoCars: DecoCar[] = ([0, 1] as const).map((c) => {
    const dc = new THREE.Group();
    const bodyMat = decoCarMats[c];
    addBox(dc, bodyMat, 3.8, 1.1, 1.9, 0, 0.65, 0);
    addBox(dc, G.M.glass, 2.0, 0.7, 1.55, 0.05, 1.48, 0);
    addBox(dc, bodyMat, 1.55, 0.14, 1.65, 0.05, 1.9, 0);
    for (const x of [-1.12, 1.12]) {
      for (const z of [-0.91, 0.91]) {
        addBox(dc, G.M.rubberDark, 0.68, 0.44, 0.18, x, 0.25, z);
      }
    }
    for (const z of [-0.62, 0.62]) {
      addBox(dc, G.M.chrome, 0.16, 0.22, 0.18, 1.84, 0.62, z);
      addBox(dc, G.M.chrome, 0.16, 0.22, 0.18, -1.84, 0.62, z);
    }
    addBox(dc, G.M.headlightMat, 0.08, 0.22, 0.42, 1.91, 0.72, 0);
    addBox(dc, amber, 0.08, 0.18, 0.28, -1.91, 0.7, 0);
    if (c === 1) dc.rotation.y = Math.PI;
    dc.position.set(c === 0 ? -12 : 12, 9.99, c === 0 ? -2.2 : 2.2);
    g.add(dc);
    mergeStatic(dc);
    return { mesh: dc, dir: c === 0 ? 1 : -1 };
  });

  g.userData = { type: 'bridge', s: NaN, anchor: null, decoCars } satisfies MegaUserData;
  mergeStatic(g, { keep: decoCars.map((c) => c.mesh) });
  return g;
}

export function createShortTunnelStructure(): THREE.Group {
  const g = new THREE.Group();
  const len = 36;
  for (const sx of [-13.4, 13.4]) addBox(g, G.M.concrete, 1.6, 8.6, len, sx, 4.3, 0, 'cast');
  addBox(g, G.M.concrete, 28.4, 1.5, len, 0, 8.9, 0, 'both');

  if (!tunnelBulbMaterial) {
    tunnelBulbMaterial = new THREE.MeshStandardMaterial({
      color: 0xffe57f,
      emissive: 0xffab00,
      emissiveIntensity: 2.2,
    });
  }
  const bulbMat = tunnelBulbMaterial;
  for (let z = -len / 2 + 4; z <= len / 2 - 4; z += 7) {
    for (const lx of [-4.5, 4.5]) addBox(g, bulbMat, 0.9, 0.18, 1.8, lx, 8.05, z);
  }
  g.userData = { type: 'tunnel', s: NaN, anchor: null, length: len } satisfies MegaUserData;
  mergeStatic(g);
  return g;
}

export function createVoxelRampMesh(rampDeckMat: THREE.Material, rampWoodMat: THREE.Material) {
  const g = new THREE.Group();
  const width = 3.55;
  const length = 6.8;
  const height = 1.08;
  const steps = 7;
  const sd = length / steps;

  for (let i = 0; i < steps; i++) {
    const sh = height * ((i + 1) / steps);
    addBox(
      g,
      i % 2 === 0 ? G.M.bridgeSteel : rampWoodMat,
      width - 0.16,
      sh,
      sd + 0.04,
      0,
      sh * 0.5,
      length * 0.5 - (i + 0.5) * sd,
      'both'
    );
  }

  const slopeLen = Math.hypot(length, height);
  const slopeAngle = Math.atan2(height, length);
  addBox(g, rampDeckMat, width, 0.1, slopeLen, 0, height * 0.5 + 0.04, 0, 'both', slopeAngle);
  for (const side of [-1, 1]) {
    addBox(
      g,
      G.M.neonCyan,
      0.14,
      0.16,
      slopeLen,
      side * (width * 0.5 + 0.04),
      height * 0.5 + 0.12,
      0,
      undefined,
      slopeAngle
    );
    addBox(g, G.M.neonYellow, 0.24, 0.36, 0.24, side * (width * 0.5), height + 0.18, -length * 0.46);
  }

  mergeStatic(g);
  return { group: g, width, length, height };
}

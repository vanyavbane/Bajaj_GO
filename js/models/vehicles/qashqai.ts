/* =========================================================================
 * Nissan Qashqai — «бажажемобиль» (трафик)
 * -------------------------------------------------------------------------
 * Процедурная low-poly модель кроссовера с 3 вариантами брендированной
 * ливреи (CanvasTexture/меши, без картинок). Материалы/текстуры кэшируются
 * по варианту, чтобы не плодить ресурсы на каждый спавн.
 * ========================================================================= */
import * as THREE from 'three';
import { box } from '../../geom.js';
import { G } from '../../state.js';
import { beam, profile, type Yz } from '../shapes.js';
import {
  addBlinker,
  addBody,
  addDoor,
  addHeadGlow,
  addMirror,
  addPlate,
  addPlateLight,
  addWheelSet,
  amberMat,
  b,
  cabDoor,
  carGlassMat,
  drlMat,
  headMat,
  reverseMat,
  tailMat,
  type VehicleBounds,
  type VehicleKit,
} from './kit.js';

type Livery = 'A' | 'B' | 'C';
const LIVERIES: readonly Livery[] = ['A', 'B', 'C'];

interface LiveryMats {
  body: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  /** Общий атлас ливреи (борта + корма): 1 текстура и 1 draw call на машину. */
  livery: THREE.MeshStandardMaterial;
}

const liveryCache = new Map<Livery, LiveryMats>();

function canvasTex(
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  w = 256,
  h = 128
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function mat(
  color: number,
  opts: { rough?: number; metal?: number; emissive?: number; emissiveIntensity?: number } = {}
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.rough ?? 0.45,
    metalness: opts.metal ?? 0.2,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
  });
}

function label(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  font = 'Arial Black, Arial, sans-serif',
  align: CanvasTextAlign = 'left'
): void {
  ctx.fillStyle = color;
  ctx.font = `bold ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawSideA(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  // White base with orange rear fade.
  ctx.fillStyle = '#f2f2ef';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(w * 0.45, 0, w, 0);
  g.addColorStop(0, 'rgba(242,140,40,0)');
  g.addColorStop(0.35, 'rgba(242,140,40,0.85)');
  g.addColorStop(1, 'rgba(242,140,40,1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Teal-green front-door stripe.
  ctx.fillStyle = '#2f9a8c';
  roundRect(ctx, w * 0.18, h * 0.28, w * 0.34, h * 0.28, 10);
  ctx.fill();
  label(ctx, 'бажажемобиль', w * 0.2, h * 0.42, Math.floor(h * 0.16), '#121212');
  // Small technical stickers.
  ctx.fillStyle = 'rgba(20,20,20,0.72)';
  for (let i = 0; i < 4; i++) ctx.fillRect(w * 0.2 + i * 34, h * 0.64, 26, 10);
}

function drawSideB(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#f2f2ef';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(w * 0.55, 0, w, 0);
  g.addColorStop(0, 'rgba(242,140,40,0)');
  g.addColorStop(1, 'rgba(242,140,40,0.95)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // "-80% скидка" plaque.
  ctx.fillStyle = '#6a4bc3';
  roundRect(ctx, w * 0.16, h * 0.2, w * 0.2, h * 0.16, 8);
  ctx.fill();
  label(ctx, '-80% скидка', w * 0.175, h * 0.28, Math.floor(h * 0.085), '#ffffff');
  // "бажажемобиль" plaque.
  ctx.fillStyle = '#2ea36b';
  roundRect(ctx, w * 0.18, h * 0.4, w * 0.2, h * 0.14, 8);
  ctx.fill();
  label(ctx, 'бажажемобиль', w * 0.195, h * 0.47, Math.floor(h * 0.075), '#102010');
  // Big "бажажДРАЙВ".
  label(ctx, 'бажаж', w * 0.42, h * 0.48, Math.floor(h * 0.17), '#1a1a1a');
  label(ctx, 'ДРАЙВ', w * 0.6, h * 0.48, Math.floor(h * 0.17), '#2ea36b');
  // Green geometric pattern on rear door.
  ctx.strokeStyle = '#2ea36b';
  ctx.lineWidth = 4;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(w * 0.68 + i * 18, h * 0.72);
    ctx.lineTo(w * 0.76 + i * 18, h * 0.56);
    ctx.lineTo(w * 0.84 + i * 18, h * 0.72);
    ctx.stroke();
  }
  // Orange circle badge.
  ctx.fillStyle = '#f08a2a';
  ctx.beginPath();
  ctx.arc(w * 0.82, h * 0.42, 14, 0, Math.PI * 2);
  ctx.fill();
  // Small orange stripe near front fender.
  ctx.fillStyle = '#f08a2a';
  ctx.fillRect(w * 0.1, h * 0.52, w * 0.06, h * 0.06);
}

function drawSideC(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#f2f2ef';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(w * 0.45, 0, w, 0);
  g.addColorStop(0, 'rgba(242,140,40,0)');
  g.addColorStop(0.3, 'rgba(242,140,40,0.9)');
  g.addColorStop(1, 'rgba(242,140,40,1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Rear side green element.
  ctx.fillStyle = '#35a46e';
  ctx.beginPath();
  ctx.moveTo(w * 0.62, h * 0.72);
  ctx.lineTo(w * 0.74, h * 0.45);
  ctx.lineTo(w * 0.84, h * 0.72);
  ctx.closePath();
  ctx.fill();
  // Partial purple text.
  label(ctx, 'бажаж', w * 0.66, h * 0.36, Math.floor(h * 0.11), '#6a4bc3');
  // Small logo stickers placeholder.
  ctx.fillStyle = 'rgba(30,30,30,0.6)';
  for (let i = 0; i < 3; i++) {
    roundRect(ctx, w * 0.2 + i * 30, h * 0.68, 22, 12, 4);
    ctx.fill();
  }
}

function drawRear(ctx: CanvasRenderingContext2D, w: number, h: number, livery: Livery): void {
  ctx.fillStyle = '#f28c28';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h * 0.45);
  label(
    ctx,
    'бажажДРАЙВ',
    w * 0.5,
    h * 0.2,
    Math.floor(h * 0.14),
    '#2ea36b',
    'Arial Black, Arial, sans-serif',
    'center'
  );
  ctx.fillStyle = 'rgba(20,20,20,0.65)';
  for (let i = 0; i < 4; i++) {
    roundRect(ctx, w * 0.28 + i * 28, h * 0.62, 20, 10, 3);
    ctx.fill();
  }
  if (livery === 'C') {
    ctx.fillStyle = '#35a46e';
    ctx.fillRect(w * 0.08, h * 0.58, 28, 8);
  }
}

const ATLAS_W = 512;
const ATLAS_H = 320;
const SIDE_H = 192;
const REAR_W = 256;
const REAR_H = 128;

function liveryMats(livery: Livery): LiveryMats {
  const cached = liveryCache.get(livery);
  if (cached) return cached;
  const drawSide = livery === 'A' ? drawSideA : livery === 'B' ? drawSideB : drawSideC;
  const atlasTex = canvasTex(
    (ctx) => {
      ctx.save();
      drawSide(ctx, ATLAS_W, SIDE_H);
      ctx.restore();
      ctx.save();
      ctx.translate(0, SIDE_H);
      drawRear(ctx, REAR_W, REAR_H, livery);
      ctx.restore();
    },
    ATLAS_W,
    ATLAS_H
  );
  const liveryMat = mat(0xffffff, { rough: 0.42, metal: 0.18 });
  liveryMat.map = atlasTex;
  const body = mat(0xf2f2ef, { rough: 0.38, metal: 0.25 });
  const accent = mat(0xf08a2a, { rough: 0.4, metal: 0.2 });
  const out = { body, accent, livery: liveryMat };
  liveryCache.set(livery, out);
  return out;
}

function atlasPlane(w: number, h: number, u0: number, v0: number, u1: number, v1: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  }
  uv.needsUpdate = true;
  return geo;
}

let cachedSideRGeo: THREE.PlaneGeometry | null = null;
let cachedSideLGeo: THREE.PlaneGeometry | null = null;
let cachedRearGeo: THREE.PlaneGeometry | null = null;

function addVGrille(parent: THREE.Object3D, z: number, y: number, w: number): void {
  const dark = G.M.mattePlastic;
  const chrome = G.M.chrome;
  b(parent, w, 0.34, 0.06, dark, 0, y, z);
  const barGeo = box(w * 0.46, 0.035, 0.03);
  for (const side of [-1, 1]) {
    const bar = new THREE.Mesh(barGeo, chrome);
    bar.position.set(side * w * 0.16, y, z - 0.035);
    bar.rotation.z = side * -0.42;
    parent.add(bar);
  }
  b(parent, w * 0.2, 0.03, 0.03, chrome, 0, y - 0.1, z - 0.04);
  b(parent, w * 0.82, 0.2, 0.03, G.M.metalDark, 0, y - 0.02, z + 0.005);
}

function addRearLights(parent: THREE.Object3D, hw: number, y: number, z: number): void {
  const dark = G.M.mattePlastic;
  for (const side of [-1, 1]) {
    const x = side * (hw * 0.62);
    b(parent, 0.46, 0.18, 0.08, dark, x, y, z + 0.01);
    b(parent, 0.06, 0.18, 0.18, dark, side * (hw - 0.03), y, z + 0.09);
    // Красная линза должна лежать СНАРУЖИ чёрной подложки по оси Z:
    // раньше она была утоплена за подложку, поэтому сзади оставались чёрные «дыры».
    b(parent, 0.36, 0.12, 0.05, tailMat, x, y + 0.01, z + 0.06);
    b(parent, 0.05, 0.12, 0.12, tailMat, side * (hw - 0.04), y + 0.01, z + 0.14);
    b(parent, 0.1, 0.08, 0.02, reverseMat, x - side * 0.08, y - 0.01, z + 0.09);
    b(parent, 0.08, 0.08, 0.02, amberMat, x + side * 0.1, y - 0.01, z + 0.09);
  }
}

function addFrontLights(parent: THREE.Object3D, hw: number, y: number, z: number, blinkers: THREE.Object3D[]): void {
  const dark = G.M.mattePlastic;
  for (const side of [-1, 1]) {
    const x = side * (hw * 0.66);
    b(parent, 0.5, 0.18, 0.08, dark, x, y, z - 0.01);
    b(parent, 0.42, 0.12, 0.05, G.M.metalDark, x, y, z - 0.04);
    b(parent, 0.18, 0.1, 0.03, headMat, x - side * 0.06, y, z - 0.06);
    b(parent, 0.38, 0.025, 0.02, drlMat, x, y - 0.055, z - 0.065);
    addHeadGlow(parent, x, y, z - 0.1, 0.95);
    addBlinker(parent, blinkers, x + side * 0.2, y - 0.01, z - 0.06, 0.08, 0.07);
  }
}

export function buildQashqai({ hiDetail, loDetail, wheels, frontPivots, blinkers, idx }: VehicleKit): VehicleBounds {
  const livery = LIVERIES[Math.abs(idx | 0) % LIVERIES.length] ?? 'A';
  const lm = liveryMats(livery);
  const dark = G.M.mattePlastic;
  const silver = G.M.chrome;

  const L = 4.48;
  const w = 1.86;
  const hw = w / 2;
  const hl = L / 2;
  const floor = 0.3;
  const belt = 1.08;
  const roof = 1.68;
  const r = 0.38;
  const ww = 0.25;
  const zF = -1.36;
  const zR = 1.36;

  addBody(hiDetail, lm.body, {
    w,
    bottom: floor,
    // Контур идёт строго от передней части к задней: без обратного
    // скачка по Z, который самопересекал боковой профиль у багажника.
    top: [
      [belt, -hl],
      [belt, 1.28],
      [belt - 0.03, hl],
    ],
    wheelR: r,
    wheelW: ww,
    wheels: [zF, zR],
    trim: dark,
  });

  // Black plastic cladding and bumpers.
  b(hiDetail, w + 0.06, 0.18, L - 0.2, dark, 0, floor + 0.07, 0);
  b(hiDetail, w + 0.08, 0.42, 0.34, dark, 0, 0.42, -hl + 0.06);
  b(hiDetail, w + 0.08, 0.48, 0.36, dark, 0, 0.45, hl - 0.06);
  b(hiDetail, w * 0.62, 0.08, 0.03, silver, 0, 0.26, hl + 0.14);

  // Hood / front wedge.
  b(hiDetail, w * 0.92, 0.12, 1.25, lm.body, 0, belt - 0.1, -hl + 0.72);
  b(hiDetail, w * 0.84, 0.08, 0.9, lm.body, 0, belt + 0.02, -hl + 1.0);

  // Cabin / sloping roofline.
  const cabinPts: Yz[] = [
    [belt, -0.92],
    [roof, -0.42],
    [roof - 0.04, 0.72],
    [belt + 0.08, 1.28],
  ];
  profile(hiDetail, lm.body, cabinPts, -hw + 0.08, hw - 0.08);
  b(hiDetail, w - 0.28, 0.06, 1.28, lm.body, 0, roof, 0.12);
  // Rear spoiler.
  b(hiDetail, w - 0.34, 0.06, 0.24, dark, 0, roof - 0.1, 1.18);
  b(hiDetail, w - 0.4, 0.04, 0.18, lm.body, 0, roof - 0.06, 1.14);

  // Orange roof/rear accent.
  b(hiDetail, w - 0.26, 0.05, 0.72, lm.accent, 0, roof + 0.01, 0.72);
  b(hiDetail, w + 0.02, 0.34, 0.06, lm.accent, 0, belt + 0.2, hl - 0.18);

  // Side livery panels (общий атлас ливреи — склеиваются с задней панелью в один меш).
  const vSplit = REAR_H / ATLAS_H;
  if (!cachedSideRGeo) cachedSideRGeo = atlasPlane(L * 0.86, 0.72, 0, vSplit, 1, 1);
  if (!cachedSideLGeo) cachedSideLGeo = atlasPlane(L * 0.86, 0.72, 1, vSplit, 0, 1);
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(side > 0 ? cachedSideRGeo : cachedSideLGeo, lm.livery);
    panel.position.set(side * (hw + 0.015), floor + 0.62, 0.12);
    panel.rotation.y = (side * Math.PI) / 2;
    hiDetail.add(panel);
  }

  // Наклонная крышка багажника: панель повторяет реальный скос
  // от нижней кромки задка к основанию заднего стекла.
  const hatchBottom: Yz = [belt - 0.03, hl];
  const hatchTop: Yz = [belt + 0.08, 1.28];
  const hatchDy = hatchTop[0] - hatchBottom[0];
  const hatchDz = hatchTop[1] - hatchBottom[1];
  const hatchLength = Math.hypot(hatchDy, hatchDz);
  if (!cachedRearGeo) cachedRearGeo = atlasPlane(w * 0.78, hatchLength * 0.82, 0, 0, REAR_W / ATLAS_W, vSplit);
  const rearPanel = new THREE.Mesh(cachedRearGeo, lm.livery);
  rearPanel.position.set(0, (hatchBottom[0] + hatchTop[0]) / 2, (hatchBottom[1] + hatchTop[1]) / 2);
  rearPanel.rotation.x = Math.atan2(hatchDz, hatchDy);
  hiDetail.add(rearPanel);

  // Glass.
  beam(hiDetail, carGlassMat, w * 0.84, 0.06, 0, [belt - 0.02, -0.94], [roof - 0.06, -0.44]);
  beam(hiDetail, carGlassMat, w * 0.8, 0.06, 0, [roof - 0.08, 0.7], [belt + 0.1, 1.22]);
  b(hiDetail, 0.03, 0.42, 1.2, carGlassMat, -hw + 0.05, belt + 0.3, 0.05);
  b(hiDetail, 0.03, 0.42, 1.2, carGlassMat, hw - 0.05, belt + 0.3, 0.05);

  // Doors, side stampings, mirrors.
  for (const side of [-1, 1]) {
    addDoor(hiDetail, side, hw, -0.45, 0.86, 0.72, floor + 0.42, lm.body);
    addDoor(hiDetail, side, hw, 0.52, 0.82, 0.72, floor + 0.42, lm.body);
    b(hiDetail, 0.02, 0.025, 1.5, G.M.paintShadow, side * (hw + 0.01), floor + 0.52, 0.0);
    b(hiDetail, 0.02, 0.025, 0.9, G.M.paintShadow, side * (hw + 0.01), floor + 0.74, -0.1);
    addMirror(hiDetail, side, hw, belt - 0.06, -0.62, lm.body);
  }

  // Wheel-arch cladding.
  for (const side of [-1, 1]) {
    for (const z of [zF, zR]) {
      b(hiDetail, 0.06, 0.2, 0.72, dark, side * (hw + 0.02), floor + 0.28, z);
    }
  }

  addWheelSet(hiDetail, wheels, frontPivots, hw, zF, zR, r, ww);

  // Roof rails.
  for (const side of [-1, 1]) {
    b(hiDetail, 0.05, 0.04, 1.5, silver, side * (w * 0.28), roof + 0.08, 0.1);
    b(hiDetail, 0.04, 0.1, 0.04, silver, side * (w * 0.28), roof + 0.04, -0.58);
    b(hiDetail, 0.04, 0.1, 0.04, silver, side * (w * 0.28), roof + 0.04, 0.78);
  }

  // Front face.
  addVGrille(hiDetail, -hl - 0.02, 0.68, w * 0.56);
  addFrontLights(hiDetail, hw, 0.84, -hl - 0.01, blinkers);
  // Fog lights.
  for (const side of [-1, 1]) {
    b(hiDetail, 0.16, 0.1, 0.06, dark, side * (hw * 0.58), 0.34, -hl - 0.08);
    b(hiDetail, 0.1, 0.06, 0.03, drlMat, side * (hw * 0.58), 0.34, -hl - 0.11);
  }

  // Rear.
  addRearLights(hiDetail, hw, 0.92, hl + 0.02);
  addPlate(hiDetail, idx, 0, 0.7, hl + 0.16, false);
  addPlateLight(hiDetail, 0, 0.84, hl + 0.15);
  b(hiDetail, w * 0.52, 0.03, 0.02, G.M.paintShadow, 0, 0.92, hl + 0.14);
  b(hiDetail, w * 0.7, 0.08, 0.9, dark, 0, belt - 0.18, -0.05);

  // LOD (огни дальней модели добавляет createVehicleModel в index.ts).
  b(loDetail, w, belt - floor, L, lm.body, 0, floor + (belt - floor) / 2, 0);
  b(loDetail, w - 0.24, roof - belt, L * 0.62, lm.body, 0, belt + (roof - belt) / 2, 0.1);
  b(loDetail, w + 0.04, 0.16, L - 0.2, dark, 0, floor + 0.08, 0);

  return {
    halfWidth: hw,
    halfLength: hl,
    roofHeight: roof,
    wheelRadius: r,
    door: cabDoor(-0.45, 0.86, floor + 0.08, belt - 0.04),
  };
}

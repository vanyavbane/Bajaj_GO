/* =========================================================================
 * ДЕКОР НАБЕРЕЖНОЙ: ТЕКСТУРЫ ФАСАДОВ, МАТЕРИАЛЫ, ПУЛЫ И НОЧНОЕ СВЕЧЕНИЕ
 * -------------------------------------------------------------------------
 * 19 однотонных пулов делят один непрозрачный MeshLambertMaterial через
 * instanceColor (без лишних transparent-материалов и дублей программ).
 * ========================================================================= */
import * as THREE from 'three';
import { smooth01 } from '../engine/road/profile.js';
import { quayWeight } from '../engine/road/shoulder.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import { nightGlowLevel } from '../environment/sky.js';
import { box, cylinder } from '../geom.js';
import { createCanvasTexture } from '../render/canvasTexture.js';
import { getRenderFocus } from '../render/focus.js';
import { playerInTunnel } from '../roads/roof.js';
import { G } from '../state.js';
import { defineKind } from './instanced.js';
import { waterTexture } from './waterTexture.js';
import { broadleafCanopyGeometry } from './vegetationGeometry.js';

export const EMBANKMENT = biomeIndexOf('embankment');
/** Река, дальний берег и мосты видны дальше остального декора. */
const FAR_VIEW_M = 700;

let quayLampMat: THREE.MeshLambertMaterial;
let facades: THREE.MeshLambertMaterial[];
let waterTex: THREE.Texture;

function forEachWindow(
  w: number,
  h: number,
  rows: number,
  fn: (r: number, c: number, x: number, y: number, ww: number, wh: number) => void
): void {
  const cols = 4;
  const cw = (w - 40) / cols;
  const ch = (h - 70) / rows;
  const ww = cw * 0.64;
  const wh = ch * 0.62;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      fn(r, c, 20 + c * cw + cw * 0.18, 34 + r * ch + ch * 0.16, ww, wh);
    }
  }
}

function facadeTexture(base: string, trim: string, wins: number): THREE.CanvasTexture {
  return createCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      // Рустовка: горизонтальные швы и вертикальные поля.
      ctx.strokeStyle = 'rgba(0,0,0,0.10)';
      ctx.lineWidth = 2;
      for (let y = 0; y < h; y += 22) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.06)';
      for (let x = 0; x < w; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      forEachWindow(w, h, wins, (_r, _c, x, y, ww, wh) => {
        ctx.fillStyle = trim;
        ctx.fillRect(x - 6, y - 8, ww + 12, wh + 16);
        ctx.fillStyle = '#1e2c34';
        ctx.fillRect(x, y, ww, wh);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(x, y, ww, wh * 0.28);
        ctx.fillStyle = trim;
        ctx.fillRect(x - 6, y + wh + 8, ww + 12, 6);
      });
      ctx.fillStyle = trim;
      ctx.fillRect(0, 0, w, 16);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, h - 30, w, 30);
    },
    1,
    1
  );
}

function facadeWindowEmissiveTexture(wins: number): THREE.CanvasTexture {
  return createCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      forEachWindow(w, h, wins, (r, c, x, y, ww, wh) => {
        if ((r * 7 + c * 13) % 5 === 0) return;
        ctx.fillStyle = '#ffd978';
        ctx.fillRect(x + 2, y + 2, ww - 4, wh - 4);
        ctx.fillStyle = 'rgba(255,220,140,0.35)';
        ctx.fillRect(x - 2, y - 2, ww + 4, wh + 4);
      });
    },
    1,
    1
  );
}

/** Регистрирует текстуры, материалы и все InstancedMesh-пулы набережной. */
export function registerEmbankmentKinds(): void {
  const texTurq = facadeTexture('#8fbfb2', '#e8f0ea', 5);
  const texBeige = facadeTexture('#d9c69c', '#f2e8d4', 5);
  const texYellow = facadeTexture('#e0d0a0', '#f6efdd', 4);
  const winEmissive5 = facadeWindowEmissiveTexture(5);
  const winEmissive4 = facadeWindowEmissiveTexture(4);

  waterTex = waterTexture('#1d3a5c', '150,200,240', 6, 6);

  const sharedMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const facadeMat = (map: THREE.Texture, emissiveMap: THREE.Texture) =>
    new THREE.MeshLambertMaterial({
      map,
      emissive: new THREE.Color(0xffc96b),
      emissiveMap,
      emissiveIntensity: 0,
    });
  const mats = {
    turq: facadeMat(texTurq, winEmissive5),
    beige: facadeMat(texBeige, winEmissive5),
    yellow: facadeMat(texYellow, winEmissive4),
  };
  facades = [mats.turq, mats.beige, mats.yellow];
  quayLampMat = new THREE.MeshLambertMaterial({
    color: 0xfff2c8,
    flatShading: true,
    emissive: 0xffd98a,
    emissiveIntensity: 0.9,
  });

  const unitBox = box(1, 1, 1);
  const plane = new THREE.PlaneGeometry(1, 1);
  defineKind('emb:turq', unitBox, mats.turq, { castShadow: true, max: 600 });
  defineKind('emb:beige', unitBox, mats.beige, { castShadow: true, max: 600 });
  defineKind('emb:yellow', unitBox, mats.yellow, { castShadow: true, max: 400 });
  defineKind('emb:parapet', unitBox, G.M.concrete, { max: 1400 });
  defineKind('emb:ramp', unitBox, G.M.concrete, { max: 800 });
  defineKind('emb:facadeBase', unitBox, sharedMat, { color: 0xd0c8b7, max: 1200 });
  defineKind('emb:facadeCornice', unitBox, sharedMat, { color: 0xe4ddce, max: 1200 });
  defineKind('emb:facadePilaster', unitBox, sharedMat, { color: 0xe1d9ca, max: 1800 });
  defineKind('emb:railPost', unitBox, sharedMat, { color: 0x858b8e, max: 1400 });
  defineKind('emb:railCap', unitBox, sharedMat, { color: 0x9a9da0, max: 1400 });
  defineKind('emb:benchSeat', unitBox, sharedMat, { color: 0x49372c, max: 180 });
  defineKind('emb:benchBack', unitBox, sharedMat, { color: 0x5a4030, max: 180 });
  defineKind('emb:benchLeg', unitBox, sharedMat, { color: 0x252a30, max: 360 });
  defineKind('emb:planter', unitBox, sharedMat, { color: 0x777a76, max: 120 });
  defineKind('emb:treeTrunk', cylinder(0.1, 0.16, 1, 6), sharedMat, { color: 0x554536, max: 120 });
  defineKind('emb:treeCrown', broadleafCanopyGeometry(), sharedMat, { color: 0x3f694b, max: 120 });
  defineKind('emb:quayBollard', cylinder(0.12, 0.16, 1, 8), sharedMat, { color: 0x292d32, max: 420 });
  defineKind('emb:lampPole', cylinder(0.09, 0.13, 1, 6), sharedMat, { color: 0x1c2026, castShadow: true, max: 1000 });
  defineKind('emb:lampArm', unitBox, sharedMat, { color: 0x1c2026, max: 1000 });
  defineKind('emb:lampHead', new THREE.IcosahedronGeometry(0.28, 0), quayLampMat, { max: 1000 });
  defineKind('emb:signPole', cylinder(0.05, 0.06, 1, 5), sharedMat, { color: 0x1c2026, max: 500 });
  defineKind('emb:signBoard', unitBox, sharedMat, { color: 0x1565c0, max: 500 });
  defineKind('emb:pedTorso', unitBox, sharedMat, { color: 0xffffff, max: 900 });
  defineKind('emb:pedHead', unitBox, sharedMat, { color: 0xe0ac69, max: 900 });
  defineKind('emb:boatHull', unitBox, sharedMat, { color: 0xf2f5f7, max: 120, view: FAR_VIEW_M });
  defineKind('emb:boatCabin', unitBox, sharedMat, { color: 0x1e5fa8, max: 120, view: FAR_VIEW_M });
  defineKind('emb:bank', unitBox, sharedMat, { color: 0x3d4650, max: 1400, view: FAR_VIEW_M });
  defineKind('emb:bridge', unitBox, G.M.rustedMetal, { max: 160, view: FAR_VIEW_M });
  defineKind(
    'emb:river',
    plane,
    new THREE.MeshLambertMaterial({ map: waterTex, color: 0x2a5a8a, transparent: true, opacity: 0.94 }),
    { max: 300, view: FAR_VIEW_M }
  );
  defineKind('emb:cobble', plane, G.M.quayPaving, { max: 300 });
}

/** Окна и фонари светятся ночью по весу набережной под фокусом (райдером), река рябит. */
export function updateEmbankment(dt: number): void {
  const w = EMBANKMENT >= 0 ? G.roads.weights(getRenderFocus().s)[EMBANKMENT] || 0 : 0;
  const op = quayWeight(w);
  const visK = smooth01(w / 0.35);
  const nightGlow = playerInTunnel ? 1 : nightGlowLevel;
  const winGlow = nightGlow * visK * 1.15;
  for (const mat of facades) mat.emissiveIntensity = winGlow;
  quayLampMat.emissiveIntensity = (0.25 + 0.9 * nightGlow) * Math.max(op, visK, 0.3);
  waterTex.offset.x += dt * 0.012;
  waterTex.offset.y += dt * 0.02;
}

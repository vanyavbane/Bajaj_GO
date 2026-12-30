/* =========================================================================
 * ДЕКОР: НАБЕРЕЖНАЯ
 * -------------------------------------------------------------------------
 * Вдоль каждой дороги с биомом «Набережная»: слева классицистические фасады,
 * справа брусчатая пешеходная зона, гранитный парапет, пандус к воде,
 * старинные фонари, синие знаки, пешеходы, тёмная река с рябью и катерами,
 * мосты через реку и силуэты противоположного берега. Кусками дороги,
 * экземплярами (decor/instanced.js). Ночь и вес биома под байком красят
 * окна и фонари (updateEmbankment).
 * ========================================================================= */
import * as THREE from 'three';
import { makeRandom } from '../engine/random.js';
import { smooth01 } from '../engine/road/profile.js';
import { quayWeight } from '../engine/road/shoulder.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import { box, cylinder } from '../geom.js';
import { type DecorBuilder, decorBuilders } from './builders.js';
import { G } from '../state.js';
import { defineKind } from './instanced.js';
import { waterTexture } from './waterTexture.js';
import { hash01 } from './place.js';
import { createCanvasTexture } from '../render/canvasTexture.js';
import { getRenderFocus } from '../render/focus.js';
import { playerInTunnel } from '../roads/roof.js';
import { nightGlowLevel } from '../sky.js';

let quayLampMat: THREE.MeshLambertMaterial;
let facades: THREE.MeshLambertMaterial[];
let waterTex: THREE.Texture;

const CFG = {
  CHUNK_M: 50,
  FACADE_DEPTH: 15,
  FACADE_W: 16,
  FACADE_H_MIN: 16,
  FACADE_H_MAX: 26,
  PARAPET_DEPTH: 17,
  WATER_Y: -6,
  RIVER_LAT: 136,
  LAMP_STEP: 14,
  SIGN_STEP: 30,
  PED_COUNT: 26,
  BRIDGE_EVERY: 800,
  BANK_LAT: 130,
};

const EMBANKMENT = biomeIndexOf('embankment');
/** Река, дальний берег и мосты видны дальше остального декора. */
const FAR_VIEW_M = 700;
/** Дома дальнего берега не ближе этого к любой другой дороге, метры. */
const BANK_CLEAR_M = 40;
/** Мост через реку: настил, опоры, башни и арки — блоки одного материала. */
const BRIDGE_BLOCKS: ReadonlyArray<[number, number, number, number, number, number]> = [
  [150, 1.2, 9, 0, -1.5, 0],
  [6, 6, 8, -55, -4.5, 0],
  [6, 6, 8, 0, -4.5, 0],
  [6, 6, 8, 55, -4.5, 0],
  [4, 14, 10, -70, 2, 0],
  [20, 1.4, 9, -35, -0.5, 0],
  [4, 14, 10, 70, 2, 0],
  [20, 1.4, 9, 35, -0.5, 0],
];

function embK(rp: { mix: (s: number) => { from: number; to: number; t: number } }, s: number): number {
  if (EMBANKMENT < 0) return 0;
  const mix = rp.mix(s);
  const w = (mix.from === EMBANKMENT ? 1 - mix.t : 0) + (mix.to === EMBANKMENT ? mix.t : 0);
  return quayWeight(w);
}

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

const dummy = new THREE.Object3D();
const local = new THREE.Object3D();
const m = new THREE.Matrix4();
const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

/** Декор куска дороги [from, to]. */
const buildEmbankment: DecorBuilder = function* ({ rp, from, to, put: sink }) {
  if (Math.max(embK(rp, from), embK(rp, (from + to) / 2), embK(rp, to)) < 0.02) return;
  const start = rp.road.pose(from);
  const rng = makeRandom(Math.floor(hash01(Math.round(start.x), Math.round(start.z), 0xe1) * 4294967296));
  const len = to - from;

  const put = (kind: string, s: number, lat: number, yOff: number, sx: number, sy: number, sz: number, yaw = 0) => {
    rp.place(dummy, s, lat, yOff, yaw);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    sink(kind, m.copy(dummy.matrix));
  };
  /** Береговые объекты опираются на профиль земли, а не на отметку мостового полотна. */
  const putGround = (
    kind: string,
    s: number,
    lat: number,
    yOff: number,
    sx: number,
    sy: number,
    sz: number,
    yaw = 0
  ) => {
    put(kind, s, lat, rp.ground(s, lat) + yOff, sx, sy, sz, yaw);
  };

  const putFlat = (kind: string, s: number, depth: number, y: number, width: number, length: number) => {
    const flank = rp.flank(s, 1, depth);
    if (!flank) return;
    rp.place(dummy, s, flank.lat, 0);
    dummy.position.y = y;
    dummy.quaternion.multiply(flat);
    dummy.scale.set(width, length, 1);
    dummy.updateMatrix();
    sink(kind, m.copy(dummy.matrix));
  };
  const putLamp = (s: number, side: 1 | -1, headOff: number, poleOff: number, k: number, h: number) => {
    const flank = rp.flank(s, side, headOff * k);
    if (!flank) return;
    const pole = flank.edge + side * poleOff * k;
    put('emb:lampPole', s, pole, h * 0.5, k, h, k);
    put('emb:lampArm', s, pole, h + 0.1, 1.6 * k, 0.16 * k, 0.16 * k);
    put('emb:lampHead', s, flank.lat, h - 0.15, k, k, k);
  };

  // Фасады слева: непрерывная линия классицизма с вариациями.
  for (let d = 0; d < len; d += CFG.FACADE_W) {
    yield;
    const s = from + d + CFG.FACADE_W * 0.5;
    const k = embK(rp, s);
    if (k < 0.03) continue;
    const h = (CFG.FACADE_H_MIN + rng() * (CFG.FACADE_H_MAX - CFG.FACADE_H_MIN)) * k;
    const w = CFG.FACADE_W * (0.96 + rng() * 0.08);
    const dep = (10 + rng() * 3) * k;
    const yaw = (rng() - 0.5) * 0.03;
    const roll = rng();
    const kind = roll < 0.4 ? 'emb:turq' : roll < 0.75 ? 'emb:beige' : 'emb:yellow';
    const flank = rp.flank(s, -1, CFG.FACADE_DEPTH, dep * 0.5 + 2.0, w * 0.5);
    if (flank) {
      put(kind, s, flank.lat, rp.ground(s, flank.lat) + h * 0.5, w, h, dep, yaw);
      // Выступающий цоколь, верхний карниз и вертикальные лопатки дробят фасад.
      put('emb:facadeBase', s, flank.lat, 0.55 * k, w + 0.45 * k, 1.1 * k, dep + 0.3 * k, yaw);
      put('emb:facadeCornice', s, flank.lat, h - 0.35 * k, w + 0.8 * k, 0.7 * k, dep + 0.65 * k, yaw);
      for (const x of [-0.42, -0.21, 0, 0.21, 0.42]) {
        put('emb:facadePilaster', s + x * w, flank.lat, h * 0.52, 0.34 * k, h * 0.88, dep + 0.18 * k, yaw);
      }
    }
  }

  // Парапет и пандус справа.
  for (let d = 0; d < len; d += 8) {
    yield;
    const s = from + d;
    const k = embK(rp, s);
    if (k < 0.03) continue;
    const flank = rp.flank(s, 1, CFG.PARAPET_DEPTH, 1.5, 4);
    if (flank) putGround('emb:parapet', s, flank.lat, 0.55 * k, 8, 1.1 * k, 0.7 * k);
  }
  for (let d = 0; d < len; d += 16) {
    yield;
    const s = from + d + 8;
    const k = embK(rp, s);
    if (k < 0.03) continue;
    for (let step = 0; step < 5; step++) {
      const flank = rp.flank(s, 1, CFG.PARAPET_DEPTH + 1 + step * 1.6);
      if (flank) putGround('emb:ramp', s, flank.lat, (-0.4 - step * 1.1) * k, 4, 0.5, 1.6);
    }
  }

  // Каменные стойки и широкая накрывная плита делают парапет гранитным.
  for (let d = 0; d < len; d += 4) {
    yield;
    const s = from + d + 2;
    const k = embK(rp, s);
    if (k < 0.03) continue;
    const flank = rp.flank(s, 1, CFG.PARAPET_DEPTH, 1.2, 1.8);
    if (!flank) continue;
    putGround('emb:railPost', s, flank.lat, 1.25 * k, 0.48 * k, 1.9 * k, 0.48 * k);
    putGround('emb:railCap', s, flank.lat, 1.98 * k, 4.2 * k, 0.24 * k, 1.0 * k);
  }

  // Фонари вдоль набережной.
  for (let d = 0; d < len; d += CFG.LAMP_STEP) {
    yield;
    const s = from + d;
    const k = embK(rp, s);
    if (k < 0.03) continue;
    const h = 5.2 * k;
    putLamp(s, 1, 16.1, 15.5, k, h);
    if (rng() < 0.5) putLamp(s + 7, -1, 13.1, 12.5, k, h);
  }

  // Синие знаки вдоль пешеходной зоны.
  for (let d = 0; d < len; d += CFG.SIGN_STEP) {
    yield;
    const s = from + d;
    const k = embK(rp, s);
    if (k < 0.03) continue;
    const flank = rp.flank(s, 1, 13 * k);
    if (!flank) continue;
    putGround('emb:signPole', s, flank.lat, 1.4 * k, k, 2.8 * k, k);
    putGround('emb:signBoard', s, flank.lat, 2.9 * k, 1.2 * k, 0.8 * k, 0.1 * k);
  }

  // Скамейки на прогулочной полосе: сиденье, спинка и ножки — общие пулы.
  for (let d = 18; d < len; d += 36) {
    yield;
    const s = from + d;
    const k = embK(rp, s);
    if (k < 0.05) continue;
    const flank = rp.flank(s, 1, 10.5);
    if (!flank) continue;
    putGround('emb:benchSeat', s, flank.lat, 0.62 * k, 2.4 * k, 0.18 * k, 0.62 * k);
    putGround('emb:benchBack', s, flank.lat, 1.12 * k, 2.4 * k, 0.82 * k, 0.16 * k);
    for (const x of [-0.88, 0.88]) {
      putGround('emb:benchLeg', s + x * k, flank.lat, 0.3 * k, 0.16 * k, 0.6 * k, 0.52 * k);
    }
  }

  // Каменные вазоны с небольшими деревьями вдоль фасадной стороны.
  for (let d = 24; d < len; d += 48) {
    yield;
    const s = from + d;
    const k = embK(rp, s);
    if (k < 0.05) continue;
    const flank = rp.flank(s, -1, 9.5);
    if (!flank) continue;
    put('emb:planter', s, flank.lat, 0.42 * k, 2.2 * k, 0.84 * k, 1.8 * k);
    put('emb:treeTrunk', s, flank.lat, 2.1 * k, 0.24 * k, 3.2 * k, 0.24 * k);
    put('emb:treeCrown', s, flank.lat, 4.0 * k, 2.0 * k, 2.2 * k, 2.0 * k);
  }

  // Низкие чугунные тумбы вдоль прогулочной зоны.
  for (let d = 10; d < len; d += 8) {
    yield;
    const s = from + d;
    const k = embK(rp, s);
    if (k < 0.03) continue;
    const flank = rp.flank(s, 1, 14.5);
    if (flank) putGround('emb:quayBollard', s, flank.lat, 0.55 * k, 0.34 * k, 1.1 * k, 0.34 * k);
  }

  // Силуэты противоположного берега.
  for (let d = 0; d < len; d += 22) {
    yield;
    const s = from + d;
    const k = embK(rp, s);
    if (k < 0.05) continue;
    const depth = CFG.BANK_LAT + rng() * 50;
    const h = (12 + rng() * 22) * k;
    const w = 16 + rng() * 14;
    // Дальний берег — фон: рядом с другой дорогой развязки это была бы глухая коробка у обочины.
    const flank = rp.flank(s, 1, depth, BANK_CLEAR_M, w / 2);
    if (flank) put('emb:bank', s, flank.lat, rp.ground(s, flank.lat) + h * 0.5 - 2, w, h, 14);
  }

  // Река и брусчатка: по сегменту на полкуска, внахлёст.
  for (let d = 0; d < len; d += CFG.CHUNK_M) {
    yield;
    const s = from + d + CFG.CHUNK_M * 0.5;
    const k = embK(rp, s);
    if (k <= 0.02) continue;
    const flatLen = CFG.CHUNK_M * 1.08 * k;
    putFlat('emb:river', s, CFG.RIVER_LAT, CFG.WATER_Y, 220 * k, flatLen);
    putFlat('emb:cobble', s, 13, 0.06, 9 * k, flatLen);
  }

  // Пешеходы и катера.
  for (let i = 0; i < CFG.PED_COUNT * (len / CFG.CHUNK_M); i++) {
    const s = from + rng() * len;
    const k = embK(rp, s);
    if (k < 0.05) continue;
    const left = rng() < 0.55;
    const depth = (11 + rng() * 3.5) * k;
    const h = (1.7 + rng() * 0.25) * k;
    const yaw = rng() * Math.PI * 2;
    const flank = rp.flank(s, left ? -1 : 1, depth);
    if (!flank) continue;
    put('emb:pedTorso', s, flank.lat, h * 0.62, 0.46 * k, 0.72 * k, 0.28 * k, yaw);
    put('emb:pedHead', s, flank.lat, h * 1.08, 0.3 * k, 0.3 * k, 0.3 * k, yaw);
  }
  if (rng() < 0.5) {
    const s = from + rng() * len;
    const k = embK(rp, s);
    const flank = k >= 0.05 ? rp.flank(s, 1, (40 + rng() * 25) * k) : null;
    if (flank) {
      const yaw = rng() * Math.PI * 2;
      put('emb:boatHull', s, flank.lat, CFG.WATER_Y + 0.5 * k, 7 * k, 1.2 * k, 2.6 * k, yaw);
      put('emb:boatCabin', s, flank.lat, CFG.WATER_Y + 1.4 * k, 3.4 * k, 1.1 * k, 2.0 * k, yaw);
    }
  }

  // Мосты через реку — через каждые BRIDGE_EVERY метров s дороги.
  for (let s = Math.ceil((from - 400) / CFG.BRIDGE_EVERY) * CFG.BRIDGE_EVERY + 400; s < to; s += CFG.BRIDGE_EVERY) {
    if (s < from) continue;
    const k = embK(rp, s);
    if (k < 0.03) continue;
    const flank = rp.flank(s, 1, CFG.RIVER_LAT);
    if (!flank) continue;
    rp.place(dummy, s, flank.lat, 0);
    dummy.scale.setScalar(k);
    dummy.updateMatrix();
    for (const [w, h, dz, x, y, z] of BRIDGE_BLOCKS) {
      local.position.set(x, y, z);
      local.scale.set(w, h, dz);
      local.quaternion.identity();
      local.updateMatrix();
      sink('emb:bridge', m.multiplyMatrices(dummy.matrix, local.matrix));
    }
  }
};

export function initEmbankmentDecor(): void {
  /* ---------- Текстуры ---------- */
  const facadeTexture = (base: string, trim: string, wins: number) =>
    createCanvasTexture(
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

  const facadeWindowEmissiveTexture = (wins: number) =>
    createCanvasTexture(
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

  const texTurq = facadeTexture('#8fbfb2', '#e8f0ea', 5);
  const texBeige = facadeTexture('#d9c69c', '#f2e8d4', 5);
  const texYellow = facadeTexture('#e0d0a0', '#f6efdd', 4);
  const winEmissive5 = facadeWindowEmissiveTexture(5);
  const winEmissive4 = facadeWindowEmissiveTexture(4);

  waterTex = waterTexture('#1d3a5c', '150,200,240', 6, 6);

  /* ---------- Материалы и виды экземпляров ---------- */
  const M = (color: number, extra?: THREE.MeshLambertMaterialParameters) =>
    new THREE.MeshLambertMaterial({ color, flatShading: true, transparent: true, ...extra });
  const facadeMat = (map: THREE.Texture, emissiveMap: THREE.Texture) =>
    new THREE.MeshLambertMaterial({
      map,
      emissive: new THREE.Color(0xffc96b),
      emissiveMap,
      emissiveIntensity: 0,
      transparent: true,
    });
  const mats = {
    turq: facadeMat(texTurq, winEmissive5),
    beige: facadeMat(texBeige, winEmissive5),
    yellow: facadeMat(texYellow, winEmissive4),
  };
  facades = [mats.turq, mats.beige, mats.yellow];
  quayLampMat = M(0xfff2c8, { emissive: 0xffd98a, emissiveIntensity: 0.9 });

  const unitBox = box(1, 1, 1);
  const plane = new THREE.PlaneGeometry(1, 1);
  defineKind('emb:turq', unitBox, mats.turq, { castShadow: true, max: 600 });
  defineKind('emb:beige', unitBox, mats.beige, { castShadow: true, max: 600 });
  defineKind('emb:yellow', unitBox, mats.yellow, { castShadow: true, max: 400 });
  defineKind('emb:parapet', unitBox, G.M.concrete, { max: 1400 });
  defineKind('emb:ramp', unitBox, G.M.concrete, { max: 800 });
  defineKind('emb:facadeBase', unitBox, M(0xd0c8b7), { max: 1200 });
  defineKind('emb:facadeCornice', unitBox, M(0xe4ddce), { max: 1200 });
  defineKind('emb:facadePilaster', unitBox, M(0xe1d9ca), { max: 1800 });
  defineKind('emb:railPost', unitBox, M(0x858b8e), { max: 1400 });
  defineKind('emb:railCap', unitBox, M(0x9a9da0), { max: 1400 });
  defineKind('emb:benchSeat', unitBox, M(0x49372c), { max: 180 });
  defineKind('emb:benchBack', unitBox, M(0x5a4030), { max: 180 });
  defineKind('emb:benchLeg', unitBox, M(0x252a30), { max: 360 });
  defineKind('emb:planter', unitBox, M(0x777a76), { max: 120 });
  defineKind('emb:treeTrunk', cylinder(0.1, 0.16, 1, 6), M(0x554536), { max: 120 });
  defineKind('emb:treeCrown', new THREE.IcosahedronGeometry(1, 1), M(0x3f694b), { max: 120 });
  defineKind('emb:quayBollard', cylinder(0.12, 0.16, 1, 8), M(0x292d32), { max: 420 });
  defineKind('emb:lampPole', cylinder(0.09, 0.13, 1, 6), M(0x1c2026), { castShadow: true, max: 1000 });
  defineKind('emb:lampArm', unitBox, M(0x1c2026), { max: 1000 });
  defineKind('emb:lampHead', new THREE.IcosahedronGeometry(0.28, 0), quayLampMat, { max: 1000 });
  defineKind('emb:signPole', cylinder(0.05, 0.06, 1, 5), M(0x1c2026), { max: 500 });
  defineKind('emb:signBoard', unitBox, M(0x1565c0), { max: 500 });
  defineKind('emb:pedTorso', unitBox, M(0xffffff), { max: 900 });
  defineKind('emb:pedHead', unitBox, M(0xe0ac69), { max: 900 });
  defineKind('emb:boatHull', unitBox, M(0xf2f5f7), { max: 120, view: FAR_VIEW_M });
  defineKind('emb:boatCabin', unitBox, M(0x1e5fa8), { max: 120, view: FAR_VIEW_M });
  defineKind('emb:bank', unitBox, M(0x3d4650), { max: 1400, view: FAR_VIEW_M });
  defineKind('emb:bridge', unitBox, G.M.rustedMetal, { max: 160, view: FAR_VIEW_M });
  defineKind(
    'emb:river',
    plane,
    new THREE.MeshLambertMaterial({ map: waterTex, color: 0x2a5a8a, transparent: true, opacity: 0.94 }),
    { max: 300, view: FAR_VIEW_M }
  );
  defineKind('emb:cobble', plane, G.M.quayPaving, { max: 300 });

  decorBuilders.push(buildEmbankment);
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

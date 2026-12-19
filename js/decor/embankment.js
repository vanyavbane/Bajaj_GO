/* =========================================================================
 * ДЕКОР: НАБЕРЕЖНАЯ
 * -------------------------------------------------------------------------
 * Вдоль каждой дороги с биомом «Набережная»: слева классицистические фасады,
 * справа брусчатая пешеходная зона, гранитный парапет, пандус к воде,
 * старинные фонари, синие знаки, пешеходы, тёмная река с рябью и катерами,
 * мосты через реку и силуэты противоположного берега. Кусками дороги,
 * экземплярами (decor/instanced.js): река, берег и мосты видны на всю
 * дальность кусков, остальное — как весь декор. Всё повёрнуто по курсу
 * дороги (раньше — по осям мира, и после съезда фасады вставали поперёк).
 * Ночь и вес биома под байком красят окна и фонари (G.updateEmbankment).
 * ========================================================================= */
import * as THREE from 'three';
import { smooth01 } from '../engine/road/profile.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import { box, cylinder } from '../geom.js';
import { decorBuilders } from '../roadSurface/chunk.js';
import { G } from '../state.js';
import { defineKind } from './instanced.js';
import { hash01 } from './place.js';

export const EMBANKMENT_CFG = {
  CHUNK_M: 50,
  VIEW_AHEAD: 1800,
  VIEW_BEHIND: 260,
  FACADE_DEPTH: 15,
  FACADE_W: 16,
  FACADE_H_MIN: 16,
  FACADE_H_MAX: 26,
  PARAPET_DEPTH: 17,
  WATER_DEPTH: 24,
  WATER_Y: -6,
  RIVER_LAT: 136,
  LAMP_STEP: 14,
  SIGN_STEP: 30,
  PED_COUNT: 26,
  BRIDGE_EVERY: 800,
  BANK_LAT: 130,
  CAR_GAP: 1
};

function makeRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EMBANKMENT = biomeIndexOf('embankment');
/** Река, дальний берег и мосты видны дальше остального декора. */
const FAR_VIEW_M = 700;
/** Мост через реку: настил, опоры, башни и арки — блоки одного материала. */
const BRIDGE_BLOCKS = [
  [150, 1.2, 9, 0, -1.5, 0],
  [6, 6, 8, -55, -4.5, 0], [6, 6, 8, 0, -4.5, 0], [6, 6, 8, 55, -4.5, 0],
  [4, 14, 10, -70, 2, 0], [20, 1.4, 9, -35, -0.5, 0],
  [4, 14, 10, 70, 2, 0], [20, 1.4, 9, 35, -0.5, 0],
];

function embK(rp, s) {
  if (EMBANKMENT < 0) return 0;
  const mix = rp.mix(s);
  const w = (mix.from === EMBANKMENT ? 1 - mix.t : 0) + (mix.to === EMBANKMENT ? mix.t : 0);
  return smooth01((w - 0.02) / 0.4);
}

export function initEmbankmentDecor() {
  const CFG = EMBANKMENT_CFG;
  /* ---------- Текстуры ---------- */
  function facadeTexture(base, trim, wins) {
    return G.createCanvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      // Рустовка: горизонтальные швы и вертикальные поля.
      ctx.strokeStyle = 'rgba(0,0,0,0.10)';
      ctx.lineWidth = 2;
      for (let y = 0; y < h; y += 22) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.06)';
      for (let x = 0; x < w; x += 64) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      // Окна с белыми наличниками и карнизаками.
      const cols = 4, rows = wins;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cw = (w - 40) / cols;
          const ch = (h - 70) / rows;
          const x = 20 + c * cw + cw * 0.18;
          const y = 34 + r * ch + ch * 0.16;
          const ww = cw * 0.64;
          const wh = ch * 0.62;
          ctx.fillStyle = trim;
          ctx.fillRect(x - 6, y - 8, ww + 12, wh + 16);
          ctx.fillStyle = '#1e2c34';
          ctx.fillRect(x, y, ww, wh);
          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          ctx.fillRect(x, y, ww, wh * 0.28);
          ctx.fillStyle = trim;
          ctx.fillRect(x - 6, y + wh + 8, ww + 12, 6);
        }
      }
      // Карниз и цоколь.
      ctx.fillStyle = trim;
      ctx.fillRect(0, 0, w, 16);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, h - 30, w, 30);
    }, 1, 1);
  }

  function facadeWindowEmissiveTexture(wins) {
    return G.createCanvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cols = 4, rows = wins;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cw = (w - 40) / cols;
          const ch = (h - 70) / rows;
          const x = 20 + c * cw + cw * 0.18;
          const y = 34 + r * ch + ch * 0.16;
          const ww = cw * 0.64;
          const wh = ch * 0.62;
          // Не все окна горят — детерминированный паттерн.
          const lit = ((r * 7 + c * 13) % 5) !== 0;
          if (!lit) continue;
          ctx.fillStyle = '#ffd978';
          ctx.fillRect(x + 2, y + 2, ww - 4, wh - 4);
          // Тёплый отблеск в раме.
          ctx.fillStyle = 'rgba(255,220,140,0.35)';
          ctx.fillRect(x - 2, y - 2, ww + 4, wh + 4);
        }
      }
    }, 1, 1);
  }

  const texTurq = facadeTexture('#8fbfb2', '#e8f0ea', 5);
  const texBeige = facadeTexture('#d9c69c', '#f2e8d4', 5);
  const texYellow = facadeTexture('#e0d0a0', '#f6efdd', 4);
  const winEmissive5 = facadeWindowEmissiveTexture(5);
  const winEmissive4 = facadeWindowEmissiveTexture(4);

  const waterTex = G.createCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1d3a5c';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const y = Math.random() * h;
      const x = Math.random() * w;
      const len = 8 + Math.random() * 30;
      ctx.strokeStyle = `rgba(150,200,240,${0.05 + Math.random() * 0.16})`;
      ctx.lineWidth = 1 + Math.random() * 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y + (Math.random() - 0.5) * 3); ctx.stroke();
    }
  }, 6, 6);
  waterTex.wrapS = THREE.RepeatWrapping;
  waterTex.wrapT = THREE.RepeatWrapping;

  const cobbleTex = G.createCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#8d9298';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      for (let x = 0; x < w; x += 24) {
        const off = (y / 16) % 2 === 0 ? 0 : 12;
        ctx.fillStyle = `rgb(${120 + Math.random() * 30},${124 + Math.random() * 30},${130 + Math.random() * 30})`;
        ctx.fillRect(x + off, y + 1, 22, 14);
      }
    }
  }, 4, 20);
  cobbleTex.wrapS = THREE.RepeatWrapping;
  cobbleTex.wrapT = THREE.RepeatWrapping;

  /* ---------- Материалы ---------- */
  const M = (color, extra) => new THREE.MeshLambertMaterial(Object.assign({ color, flatShading: true, transparent: true }, extra));
  const facade = (map, emissiveMap) => new THREE.MeshLambertMaterial({ map, emissive: new THREE.Color(0xffc96b), emissiveMap, emissiveIntensity: 0, transparent: true });
  const mats = {
    turq: facade(texTurq, winEmissive5),
    beige: facade(texBeige, winEmissive5),
    yellow: facade(texYellow, winEmissive4),
    lampGlow: M(0xfff2c8, { emissive: 0xffd98a, emissiveIntensity: 0.9 }),
  };
  G.quayLampMat = mats.lampGlow;

  /* ---------- Виды экземпляров ---------- */
  const unitBox = box(1, 1, 1);
  const plane = new THREE.PlaneGeometry(1, 1);
  defineKind('emb:turq', unitBox, mats.turq, { castShadow: true, max: 600 });
  defineKind('emb:beige', unitBox, mats.beige, { castShadow: true, max: 600 });
  defineKind('emb:yellow', unitBox, mats.yellow, { castShadow: true, max: 400 });
  defineKind('emb:parapet', unitBox, M(0x7d8288), { max: 1400 });
  defineKind('emb:ramp', unitBox, M(0x5f646a), { max: 800 });
  defineKind('emb:lampPole', cylinder(0.09, 0.13, 1, 6), M(0x1c2026), { castShadow: true, max: 1000 });
  defineKind('emb:lampArm', unitBox, M(0x1c2026), { max: 1000 });
  defineKind('emb:lampHead', new THREE.IcosahedronGeometry(0.28, 0), mats.lampGlow, { max: 1000 });
  defineKind('emb:signPole', cylinder(0.05, 0.06, 1, 5), M(0x1c2026), { max: 500 });
  defineKind('emb:signBoard', unitBox, M(0x1565c0), { max: 500 });
  defineKind('emb:pedTorso', unitBox, M(0xffffff), { max: 900 });
  defineKind('emb:pedHead', unitBox, M(0xe0ac69), { max: 900 });
  defineKind('emb:boatHull', unitBox, M(0xf2f5f7), { max: 120, view: FAR_VIEW_M });
  defineKind('emb:boatCabin', unitBox, M(0x1e5fa8), { max: 120, view: FAR_VIEW_M });
  defineKind('emb:bank', unitBox, M(0x3d4650), { max: 1400, view: FAR_VIEW_M });
  defineKind('emb:bridge', unitBox, M(0x6a7076), { max: 160, view: FAR_VIEW_M });
  defineKind('emb:river', plane, new THREE.MeshLambertMaterial({ map: waterTex, color: 0x2a5a8a, transparent: true, opacity: 0.94 }), { max: 300, view: FAR_VIEW_M });
  defineKind('emb:cobble', plane, new THREE.MeshLambertMaterial({ map: cobbleTex, transparent: true }), { max: 300 });

  const dummy = new THREE.Object3D();
  const local = new THREE.Object3D();
  const m = new THREE.Matrix4();
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

  decorBuilders.push(({ rp, from, to, put: sink }) => {
    if (Math.max(embK(rp, from), embK(rp, (from + to) / 2), embK(rp, to)) < 0.02) return;
    const start = rp.road.pose(from);
    const seed = Math.floor(hash01(Math.round(start.x), Math.round(start.z), 0xe1) * 4294967296);
    const rng = makeRandom(seed);
    const len = to - from;

    /** Блок у дороги: подъём над полотном, поворот вокруг вертикали — от курса дороги. */
    const put = (kind, s, lat, yOff, sx, sy, sz, yaw = 0) => {
      rp.place(dummy, s, lat, yOff, yaw);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      sink(kind, m.copy(dummy.matrix));
    };
    /** Полотно (река, брусчатка) на абсолютной высоте y, вдоль дороги. */
    const putFlat = (kind, s, depth, y, width, length) => {
      const flank = rp.flank(s, 1, depth);
      if (!flank) return;
      rp.place(dummy, s, flank.lat, 0);
      dummy.position.y = y;
      dummy.quaternion.multiply(flat);
      dummy.scale.set(width, length, 1);
      dummy.updateMatrix();
      sink(kind, m.copy(dummy.matrix));
    };

    // Фасады слева: непрерывная линия классицизма с вариациями.
    for (let d = 0; d < len; d += CFG.FACADE_W) {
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
      if (flank) put(kind, s, flank.lat, h * 0.5, w, h, dep, yaw);
    }

    // Парапет и пандус справа.
    for (let d = 0; d < len; d += 8) {
      const s = from + d;
      const k = embK(rp, s);
      if (k < 0.03) continue;
      const flank = rp.flank(s, 1, CFG.PARAPET_DEPTH, 1.5, 4);
      if (flank) put('emb:parapet', s, flank.lat, 0.55 * k, 8, 1.1 * k, 0.7 * k);
    }
    for (let d = 0; d < len; d += 16) {
      const s = from + d + 8;
      const k = embK(rp, s);
      if (k < 0.03) continue;
      for (let step = 0; step < 5; step++) {
        const flank = rp.flank(s, 1, CFG.PARAPET_DEPTH + 1 + step * 1.6);
        if (flank) put('emb:ramp', s, flank.lat, (-0.4 - step * 1.1) * k, 4, 0.5, 1.6);
      }
    }

    // Фонари вдоль набережной.
    for (let d = 0; d < len; d += CFG.LAMP_STEP) {
      const s = from + d;
      const k = embK(rp, s);
      if (k < 0.03) continue;
      const h = 5.2 * k;
      const right = rp.flank(s, 1, 16.1 * k);
      if (right) {
        const pole = right.edge + 15.5 * k;
        put('emb:lampPole', s, pole, h * 0.5, k, h, k);
        put('emb:lampArm', s, pole, h + 0.1, 1.6 * k, 0.16 * k, 0.16 * k);
        put('emb:lampHead', s, right.lat, h - 0.15, k, k, k);
      }
      if (rng() < 0.5) {
        const left = rp.flank(s + 7, -1, 13.1 * k);
        if (left) {
          const pole = left.edge - 12.5 * k;
          put('emb:lampPole', s + 7, pole, h * 0.5, k, h, k);
          put('emb:lampArm', s + 7, pole, h + 0.1, 1.6 * k, 0.16 * k, 0.16 * k);
          put('emb:lampHead', s + 7, left.lat, h - 0.15, k, k, k);
        }
      }
    }

    // Синие знаки вдоль пешеходной зоны.
    for (let d = 0; d < len; d += CFG.SIGN_STEP) {
      const s = from + d;
      const k = embK(rp, s);
      if (k < 0.03) continue;
      const flank = rp.flank(s, 1, 13 * k);
      if (!flank) continue;
      put('emb:signPole', s, flank.lat, 1.4 * k, k, 2.8 * k, k);
      put('emb:signBoard', s, flank.lat, 2.9 * k, 1.2 * k, 0.8 * k, 0.1 * k);
    }

    // Силуэты противоположного берега.
    for (let d = 0; d < len; d += 22) {
      const s = from + d;
      const k = embK(rp, s);
      if (k < 0.05) continue;
      const depth = CFG.BANK_LAT + rng() * 50;
      const h = (12 + rng() * 22) * k;
      const w = 16 + rng() * 14;
      const flank = rp.flank(s, 1, depth);
      if (flank) put('emb:bank', s, flank.lat, h * 0.5 - 2, w, h, 14);
    }

    // Река и брусчатка: по сегменту на полкуска, внахлёст, чтобы не было щелей.
    // Длина убывает с весом биома: полотно обрывается на границе биома.
    for (let d = 0; d < len; d += CFG.CHUNK_M) {
      const s = from + d + CFG.CHUNK_M * 0.5;
      const k = embK(rp, s);
      if (k <= 0.02) continue;
      const flatLen = CFG.CHUNK_M * 1.08 * k;
      putFlat('emb:river', s, CFG.RIVER_LAT, CFG.WATER_Y, 220 * k, flatLen);
      putFlat('emb:cobble', s, 13, 0.06, 9 * k, flatLen);
    }

    // Пешеходы на тротуаре и пешеходной зоне, катера на реке.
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
  });

  /** Окна и фонари светятся ночью по весу набережной под байком, река рябит. */
  G.updateEmbankment = (dt = 0) => {
    const w = EMBANKMENT >= 0 ? (G.roads.weights(G.playerS)[EMBANKMENT] || 0) : 0;
    const op = smooth01((w - 0.02) / 0.4);
    const visK = smooth01(w / 0.35);
    const nightGlow = G.inTunnel ? 1 : (G.nightGlow || 0);
    const winGlow = nightGlow * visK * 1.15;
    mats.turq.emissiveIntensity = winGlow;
    mats.beige.emissiveIntensity = winGlow;
    mats.yellow.emissiveIntensity = winGlow;
    mats.lampGlow.emissiveIntensity = (0.25 + 0.9 * nightGlow) * Math.max(op, visK, 0.3);
    waterTex.offset.x += dt * 0.012;
    waterTex.offset.y += dt * 0.02;
  };
}

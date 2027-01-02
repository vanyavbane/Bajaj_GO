/* =========================================================================
 * ДЕКОР: ЛЕС — БЕРЁЗЫ, ЕЛИ, СОСНЫ, КУСТЫ
 * -------------------------------------------------------------------------
 * Лес стеной по обе стороны каждой дороги, у которой биом «Лес», и не на
 * чужом асфальте. Ставится кусками дороги, экземплярами (decor/instanced.ts):
 * весь лес на экране — восемь вызовов отрисовки. Плотность, типы, высоты и
 * разброс — FOREST_CFG. Случайность — от места в мире: одна и та же дорога
 * даёт один и тот же лес при любом маршруте.
 * ========================================================================= */
import * as THREE from 'three';
import { smooth01 } from '../engine/road/profile.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import { cylinder } from '../geom.js';
import { decorBuilders } from './builders.js';
import { defineKind } from './instanced.js';
import { hash01 } from './place.js';
import { makeRandom } from '../engine/random.js';
import { createCanvasTexture } from '../render/canvasTexture.js';
import { pocketWidthAt } from '../roadSurface/pockets.js';
import {
  broadleafCanopyGeometry,
  coniferCrownGeometry,
  foliageClumpGeometry,
  shrubGeometry,
} from './vegetationGeometry.js';

const FOREST_CFG = {
  FOREST_TREE_DENSITY: 0.72, // деревьев на метр дороги с каждой стороны
  FOREST_BUSH_DENSITY: 1.45, // кустов на метр дороги с каждой стороны
  TREE_TYPE_RATIO: { birch: 0.35, spruce: 0.35, pine: 0.3 },
  TREE_SCALE_MIN: 0.55,
  TREE_SCALE_MAX: 1.7,
  BUSH_SCALE_MIN: 0.5,
  BUSH_SCALE_MAX: 1.7,
  TREE_MIN_SPACING: 3.4, // ячейка: не больше одного ствола
  JITTER_AMOUNT: 2.0, // случайное смещение внутри ячейки
  TILT_MAX: 0.09, // наклон, радианы
  ROAD_MARGIN: 3.6, // зазор от кромки асфальта
  TREE_DEPTH: 120, // насколько глубоко сажаем лес
  BUSH_DEPTH: 46,
  BUSH_CELL: 2.4,
};

const FOREST = biomeIndexOf('forest');

type ForestPlantType = 'birch' | 'spruce' | 'pine' | 'bushTall' | 'bushLow';

export function initForestDecor(): void {
  const CFG = FOREST_CFG;
  const texRandom = makeRandom(0x1b2c3d4e);
  const birchTex = createCanvasTexture(
    64,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#e9e6dd';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#2c2a26';
      for (let i = 0; i < 30; i++) {
        const y = texRandom() * h;
        const wide = 5 + texRandom() * 22;
        ctx.fillRect(texRandom() * w, y, wide, 2 + texRandom() * 4);
      }
    },
    1,
    2
  );
  const mat = (o: THREE.MeshLambertMaterialParameters) => new THREE.MeshLambertMaterial(o);
  const trunkGeo = cylinder(0.1, 0.16, 1, 6);
  const crownGeo = broadleafCanopyGeometry();
  const coneGeo = coniferCrownGeometry();
  const shrubGeo = shrubGeometry();
  const lowFoliageGeo = foliageClumpGeometry();
  defineKind('birchTrunk', trunkGeo, mat({ map: birchTex }), { castShadow: true, max: 1500 });
  // Листва остаётся процедурно-зелёной; forest_leaves предназначена для грунта биома.
  defineKind('birchCrown', crownGeo, mat({ color: 0x3f7544, flatShading: true }), { castShadow: true, max: 4500 });
  defineKind('spruceTrunk', trunkGeo, mat({ color: 0x4b382a, flatShading: true }), { castShadow: true, max: 1500 });
  defineKind('spruceCone', coneGeo, mat({ color: 0x28593a, flatShading: true }), { castShadow: true, max: 4500 });
  defineKind('pineTrunk', trunkGeo, mat({ color: 0x5a4632, flatShading: true }), { castShadow: true, max: 1500 });
  defineKind('pineCrown', coneGeo, mat({ color: 0x2f6b3a, flatShading: true }), { castShadow: true, max: 3000 });
  defineKind('bushTall', shrubGeo, mat({ color: 0x356b3d, flatShading: true }), { max: 3500 });
  defineKind('bushLow', lowFoliageGeo, mat({ color: 0x427b43, flatShading: true }), { max: 3500 });

  const dummy = new THREE.Object3D();
  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const up = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const qYaw = new THREE.Quaternion();
  const qTilt = new THREE.Quaternion();
  const eul = new THREE.Euler();
  const UP = new THREE.Vector3(0, 1, 0);

  decorBuilders.push(function* ({ rp, from, to, put }) {
    const weightAt = (s: number): number => {
      const mix = rp.mix(s);
      const w = (mix.from === FOREST ? 1 - mix.t : 0) + (mix.to === FOREST ? mix.t : 0);
      return smooth01((w - 0.03) / 0.45);
    };
    // Леса в куске нет — не тратим время на ячейки.
    if (FOREST < 0 || Math.max(weightAt(from), weightAt((from + to) / 2), weightAt(to)) < 0.02) return;
    const add = (kind: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): void => {
      pos.set(x, y, z);
      scl.set(sx, sy, sz);
      m.compose(pos, q, scl);
      put(kind, m);
    };
    let rng: () => number = texRandom;
    /** Ставит дерево или куст: место по правилам полосы, земля по профилю. */
    const plant = (
      s: number,
      depth: number,
      side: -1 | 1,
      type: ForestPlantType,
      scale: number,
      yaw: number,
      tiltX: number,
      tiltZ: number
    ): void => {
      const k = weightAt(s);
      // Кроны и кусты не должны нависать над POI-карманом и закрывать его въезд.
      // Проверяем весь продольный габарит растения, а не только точку ствола.
      if ([-8, -6, -4, -2, 0, 2, 4, 6, 8].some((offset) => pocketWidthAt(rp.road, s + offset, side) > 0.02)) return;
      // Опушка редеет и мельчает, но карликов нет.
      if (rng() > k) return;
      // Центр растения отодвигаем на радиус кроны: иначе ствол снаружи,
      // а широкая крона всё равно нависает над асфальтом кармана.
      const radius =
        type === 'birch'
          ? 2.7 * scale
          : type === 'spruce'
            ? 2.65 * scale
            : type === 'pine'
              ? 3.0 * scale
              : type === 'bushTall'
                ? 1.5 * scale
                : 1.7 * scale;
      const safeDepth = depth + radius + 0.8;
      if (!rp.decorWild(s, side, safeDepth)) return;
      const flank = rp.flank(s, side, safeDepth, 1.5, radius);
      if (!flank) return;
      rp.place(dummy, s, flank.lat, rp.ground(s, flank.lat));
      const bx = dummy.position.x;
      const by = dummy.position.y;
      const bz = dummy.position.z;
      qYaw.setFromAxisAngle(UP, yaw);
      eul.set(tiltX, 0, tiltZ);
      qTilt.setFromEuler(eul);
      q.copy(dummy.quaternion).multiply(qYaw).multiply(qTilt);
      up.copy(UP).applyQuaternion(q);
      const sc = scale * (0.55 + 0.45 * k);
      if (type === 'birch') {
        const H = 9.0 * sc;
        add('birchTrunk', bx, by + H * 0.5, bz, sc, H, sc);
        const crowns: Array<[number, number, number, number, number, number]> = [
          [0, 0.8, 0, 2.7, 2.2, 2.7],
          [1.0, 0.98, 0.5, 2.0, 1.7, 2.0],
          [-0.8, 1.1, -0.4, 1.5, 1.3, 1.5],
        ];
        for (const b of crowns) {
          add(
            'birchCrown',
            bx + up.x * H * b[1] + b[0] * sc,
            by + up.y * H * b[1],
            bz + up.z * H * b[1] + b[2] * sc,
            b[3] * sc,
            b[4] * sc,
            b[5] * sc
          );
        }
      } else if (type === 'spruce') {
        const H = 11.0 * sc;
        const trunkH = H * 0.35;
        add('spruceTrunk', bx, by + trunkH * 0.5, bz, sc, trunkH, sc);
        add('spruceCone', bx, by + H * 0.61, bz, 2.65 * sc, H * 0.76, 2.65 * sc);
      } else if (type === 'pine') {
        const H = 12.0 * sc;
        const trunkH = H * 0.75;
        add('pineTrunk', bx, by + trunkH * 0.5, bz, sc, trunkH, sc);
        add('pineCrown', bx, by + H * 0.82, bz, 3.0 * sc, H * 0.78, 3.0 * sc);
      } else if (type === 'bushTall') {
        add('bushTall', bx, by + 0.55 * sc, bz, 1.5 * sc, 1.15 * sc, 1.5 * sc);
      } else {
        add('bushLow', bx, by + 0.28 * sc, bz, 1.7 * sc, 0.65 * sc, 1.7 * sc);
      }
    };

    for (const side of [-1, 1] as const) {
      // Зерно — место начала куска в мире и сторона.
      const start = rp.road.pose(from);
      rng = makeRandom(Math.floor(hash01(Math.round(start.x), Math.round(start.z), side) * 4294967296));
      const len = to - from;
      const cellsS = Math.ceil(len / CFG.TREE_MIN_SPACING);
      const cellsD = Math.ceil(CFG.TREE_DEPTH / CFG.TREE_MIN_SPACING);
      const pTree = (CFG.FOREST_TREE_DENSITY * CFG.TREE_MIN_SPACING * CFG.TREE_MIN_SPACING) / CFG.TREE_DEPTH;
      for (let i = 0; i < cellsS; i++) {
        yield;
        for (let j = 0; j < cellsD; j++) {
          if (rng() > pTree) continue;
          const s = from + (i + 0.5) * CFG.TREE_MIN_SPACING + (rng() - 0.5) * CFG.JITTER_AMOUNT;
          const depth = CFG.ROAD_MARGIN + (j + 0.5) * CFG.TREE_MIN_SPACING + (rng() - 0.5) * CFG.JITTER_AMOUNT;
          const tr = rng();
          const type: ForestPlantType =
            tr < CFG.TREE_TYPE_RATIO.birch
              ? 'birch'
              : tr < CFG.TREE_TYPE_RATIO.birch + CFG.TREE_TYPE_RATIO.spruce
                ? 'spruce'
                : 'pine';
          const scale = CFG.TREE_SCALE_MIN + rng() * (CFG.TREE_SCALE_MAX - CFG.TREE_SCALE_MIN);
          const yaw = rng() * Math.PI * 2;
          const tiltX = (rng() - 0.5) * 2 * CFG.TILT_MAX;
          const tiltZ = (rng() - 0.5) * 2 * CFG.TILT_MAX;
          if (s >= from && s < to) plant(s, depth, side, type, scale, yaw, tiltX, tiltZ);
        }
      }
      const bCellsS = Math.ceil(len / CFG.BUSH_CELL);
      const bCellsD = Math.ceil(CFG.BUSH_DEPTH / CFG.BUSH_CELL);
      const pBush = (CFG.FOREST_BUSH_DENSITY * CFG.BUSH_CELL * CFG.BUSH_CELL) / CFG.BUSH_DEPTH;
      for (let i = 0; i < bCellsS; i++) {
        yield;
        for (let j = 0; j < bCellsD; j++) {
          if (rng() > pBush) continue;
          const s = from + (i + 0.5) * CFG.BUSH_CELL + (rng() - 0.5) * CFG.JITTER_AMOUNT * 0.8;
          const depth = CFG.ROAD_MARGIN * 0.7 + (j + 0.5) * CFG.BUSH_CELL + (rng() - 0.5) * CFG.JITTER_AMOUNT * 0.8;
          const tall = rng() < 0.5;
          const scale = CFG.BUSH_SCALE_MIN + rng() * (CFG.BUSH_SCALE_MAX - CFG.BUSH_SCALE_MIN);
          const yaw = rng() * Math.PI * 2;
          if (s >= from && s < to) plant(s, depth, side, tall ? 'bushTall' : 'bushLow', scale, yaw, 0, 0);
        }
      }
    }
  });
}

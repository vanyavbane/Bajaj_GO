/* =========================================================================
 * ДЕКОР: ГОРЫ — СКАЛЫ, ПОДПОРНЫЕ СТЕНЫ, РАСТИТЕЛЬНОСТЬ, МАШИНКИ
 * -------------------------------------------------------------------------
 * Вдоль каждой дороги с биомом «Горы»: скальные стены с внутренней стороны
 * поворота (кривизна самой дороги), подпорные стены с внешней, ели, кусты и
 * трава на склонах, крошечные машинки для масштаба. Кусками дороги,
 * экземплярами (decor/instanced.ts). Случайность — от места в мире.
 * ========================================================================= */
import * as THREE from 'three';
import { smooth01 } from '../engine/road/profile.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import type { Steps } from '../engine/steps.js';
import { box, cylinder } from '../geom.js';
import { decorBuilders } from '../roadSurface/chunk.js';
import { defineKind } from './instanced.js';
import { hash01, type roadPlace } from './place.js';
import { makeRandom } from '../engine/random.js';

type RoadPlace = ReturnType<typeof roadPlace>;
type PutFn = (
  kind: string,
  rp: RoadPlace,
  s: number,
  lat: number,
  yOff: number,
  sx: number,
  sy: number,
  sz: number,
  yaw: number
) => void;

const MOUNTAIN_CFG = {
  WALL_STEP: 7,
  WALL_AHEAD: 520,
  WALL_BEHIND: 100,
  ROAD_MARGIN: 4.6,
  ROCK_MIN_H: 7,
  ROCK_MAX_H: 21,
  WALL_H: 2.8,
  VEG_DENSITY: 0.42,
  VEG_DEPTH: 72,
  VEG_CELL: 4.2,
  CAR_STEP: 95,
  CHUNK_M: 50,
};

const SIDES: ReadonlyArray<-1 | 1> = [-1, 1];
const MOUNTAIN = biomeIndexOf('mountain');

function mountainK(rp: RoadPlace, s: number): number {
  if (MOUNTAIN < 0) return 0;
  const mix = rp.mix(s);
  const w = (mix.from === MOUNTAIN ? 1 - mix.t : 0) + (mix.to === MOUNTAIN ? mix.t : 0);
  return smooth01((w - 0.03) / 0.45);
}

export function initMountainDecor(): void {
  const CFG = MOUNTAIN_CFG;
  const lambert = (color: number) => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const rockGeo = box(1, 1, 1);
  const trunkGeo = cylinder(0.1, 0.16, 1, 6);
  const crownGeo = new THREE.ConeGeometry(1, 1, 7);
  const bushGeo = new THREE.IcosahedronGeometry(1, 0);
  defineKind('mtn:rock', rockGeo, lambert(0x6d7078), { castShadow: true, max: 1600 });
  defineKind('mtn:rockDark', rockGeo, lambert(0x525761), { castShadow: true, max: 1000 });
  defineKind('mtn:wall', rockGeo, lambert(0x7d848d), { castShadow: true, max: 1000 });
  defineKind('mtn:pineTrunk', trunkGeo, lambert(0x4b382a), { castShadow: true, max: 700 });
  defineKind('mtn:pineCrown', crownGeo, lambert(0x2f6b3a), { castShadow: true, max: 1400 });
  defineKind('mtn:bush', bushGeo, lambert(0x3f7440), { max: 1200 });
  defineKind('mtn:grass', bushGeo, lambert(0x4a7a3a), { max: 1000 });
  defineKind('mtn:carPaint', rockGeo, lambert(0xb8c0c8), { max: 160 });
  defineKind('mtn:carGlass', rockGeo, lambert(0x2a3a4a), { max: 160 });

  const dummy = new THREE.Object3D();
  const qYaw = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const m = new THREE.Matrix4();

  /** Блок у дороги: земля по профилю + подъём, поворот вокруг вертикали. */
  function placer(sink: (kind: string, matrix: THREE.Matrix4) => void): PutFn {
    return (kind, rp, s, lat, yOff, sx, sy, sz, yaw) => {
      rp.place(dummy, s, lat, rp.ground(s, lat) + yOff);
      qYaw.setFromAxisAngle(UP, yaw);
      dummy.quaternion.multiply(qYaw);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      m.copy(dummy.matrix);
      sink(kind, m);
    };
  }

  /** Скала/стена вдоль дороги. inside — сторона, куда поворачивает дорога. */
  function* buildWalls(rp: RoadPlace, startS: number, len: number, rng: () => number, put: PutFn): Steps<void> {
    for (let d = 0; d < len; d += CFG.WALL_STEP) {
      yield;
      const s = startS + d;
      const k = mountainK(rp, s);
      if (k < 0.03) continue;
      const curv = rp.road.pose(s).curvature;
      const inside = curv > 0.0006 ? 1 : curv < -0.0006 ? -1 : 0;
      for (const side of SIDES) {
        const isInside = inside !== 0 && side === inside;
        if (isInside) {
          // Скальная стена: 2–3 блока наращиваются вверх и вглубь. Повёрнутый
          // блок выдаётся поперёк на hypot(w/2, dep/2) — depth считаем после
          // размеров, иначе скала заходит на полотно.
          const h = (CFG.ROCK_MIN_H + rng() * (CFG.ROCK_MAX_H - CFG.ROCK_MIN_H)) * k;
          const w = (5 + rng() * 5) * k;
          const dep = (4 + rng() * 4) * k;
          const yaw = rng() * Math.PI;
          const reach = Math.hypot(w * 0.5, dep * 0.5) + 0.4;
          const depth = Math.max(CFG.ROAD_MARGIN + 1.2 + rng() * 3.5, reach);
          if (!rp.decorWild(s, side, depth)) continue;
          const flank = rp.flank(s, side, depth);
          if (!flank) continue;
          put('mtn:rock', rp, s, flank.lat, h * 0.5, w, h, dep, yaw);
          if (rng() < 0.6 && rp.decorWild(s + 2.5, side, depth + 1.5)) {
            const further = rp.flank(s + 2.5, side, depth + 1.5);
            if (further) {
              const h2 = h * (0.4 + rng() * 0.4);
              put('mtn:rockDark', rp, s + 2.5, further.lat, h2 * 0.5, w * 0.7, h2, dep * 0.8, yaw + 0.4);
            }
          }
        } else {
          // Внешняя сторона: массивная подпорная стена и обрыв за ней.
          const depth = CFG.ROAD_MARGIN + 0.4 + rng() * 1.2;
          if (!rp.decorWild(s, side, depth)) continue;
          const flank = rp.flank(s, side, depth);
          if (!flank) continue;
          const h = CFG.WALL_H * (0.8 + rng() * 0.5) * k;
          const w = CFG.WALL_STEP * (0.9 + rng() * 0.3);
          put('mtn:wall', rp, s, flank.lat, h * 0.5, w, h, 1.6, 0);
          if (rng() < 0.35 && rp.decorWild(s + 3, side, depth + 6)) {
            const drop = rp.flank(s + 3, side, depth + 6);
            if (drop) {
              const h2 = h * 1.6;
              put('mtn:rockDark', rp, s + 3, drop.lat, h2 * 0.5, 6 * k, h2, 5 * k, rng() * Math.PI);
            }
          }
        }
      }
    }
  }

  /** Растительность на склонах: ели, кусты и трава, не на проезжей части. */
  function* buildVeg(rp: RoadPlace, startS: number, len: number, rng: () => number, put: PutFn): Steps<void> {
    const cellsS = Math.ceil(len / CFG.VEG_CELL);
    const cellsD = Math.ceil(CFG.VEG_DEPTH / CFG.VEG_CELL);
    const p = (CFG.VEG_DENSITY * CFG.VEG_CELL * CFG.VEG_CELL) / CFG.VEG_DEPTH;
    for (const side of SIDES) {
      for (let i = 0; i < cellsS; i++) {
        yield;
        for (let j = 0; j < cellsD; j++) {
          if (rng() > p) continue;
          const s = startS + (i + 0.5) * CFG.VEG_CELL + (rng() - 0.5) * 2.5;
          if (s < startS || s >= startS + len) continue;
          const k = mountainK(rp, s);
          if (k < 0.04) continue;
          const depth = CFG.ROAD_MARGIN + 2 + (j + 0.5) * CFG.VEG_CELL + (rng() - 0.5) * 2.5;
          if (!rp.decorWild(s, side, depth)) continue;
          const flank = rp.flank(s, side, depth);
          if (!flank) continue;
          const roll = rng();
          if (roll < 0.38) {
            const h = (7 + rng() * 7) * k;
            put('mtn:pineTrunk', rp, s, flank.lat, h * 0.5, k, h, k, rng() * Math.PI);
            const cr = (2.4 + rng() * 1.4) * k;
            put('mtn:pineCrown', rp, s, flank.lat, h * 0.86, cr, h * 0.5, cr, rng() * Math.PI);
            if (rng() < 0.5) {
              put('mtn:pineCrown', rp, s, flank.lat, h * 1.02, cr * 0.7, h * 0.35, cr * 0.7, rng() * Math.PI);
            }
          } else if (roll < 0.68) {
            const sc = (0.8 + rng() * 1.2) * k;
            put('mtn:bush', rp, s, flank.lat, sc * 0.5, sc * 1.4, sc, sc * 1.4, rng() * Math.PI);
          } else {
            const sc = (1.4 + rng() * 2.2) * k;
            put('mtn:grass', rp, s, flank.lat, sc * 0.25, sc * 2.4, sc * 0.4, sc * 2.4, rng() * Math.PI);
          }
        }
      }
    }
  }

  /** Крошечные машинки у дороги подчёркивают масштаб гор. */
  function buildCars(rp: RoadPlace, startS: number, len: number, rng: () => number, put: PutFn): void {
    for (let d = 0; d < len; d += CFG.CHUNK_M) {
      if (rng() < 0.45) continue;
      const s = startS + d + rng() * 20;
      const k = mountainK(rp, s);
      if (k < 0.05) continue;
      const side: -1 | 1 = rng() < 0.5 ? -1 : 1;
      const depth = CFG.ROAD_MARGIN + 1.6 + rng() * 2.5;
      if (!rp.decorWild(s, side, depth)) continue;
      const flank = rp.flank(s, side, depth);
      if (!flank) continue;
      const sc = 0.75 * k;
      const yaw = (rng() - 0.5) * 0.6 + (side > 0 ? 0 : Math.PI);
      put('mtn:carPaint', rp, s, flank.lat, 0.45 * sc, 3.6 * sc, 0.7 * sc, 1.7 * sc, yaw);
      put('mtn:carGlass', rp, s, flank.lat, 1.05 * sc, 2.0 * sc, 0.55 * sc, 1.5 * sc, yaw);
    }
  }

  decorBuilders.push(function* ({ rp, from, to, put: sink }) {
    if (Math.max(mountainK(rp, from), mountainK(rp, (from + to) / 2), mountainK(rp, to)) < 0.03) return;
    const start = rp.road.pose(from);
    const seed = Math.floor(hash01(Math.round(start.x), Math.round(start.z), 0x6d) * 4294967296);
    const put = placer(sink);
    const len = to - from;
    yield* buildWalls(rp, from, len, makeRandom(seed ^ 0x27d4eb2f), put);
    yield* buildVeg(rp, from, len, makeRandom(seed ^ 0x7654321), put);
    buildCars(rp, from, len, makeRandom(seed ^ 0x1234567), put);
  });
}

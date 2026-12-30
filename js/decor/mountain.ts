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
import { decorBuilders } from './builders.js';
import { defineKind } from './instanced.js';
import { hash01, type roadPlace } from './place.js';
import { makeRandom } from '../engine/random.js';
import { applyDiffuseMap, applyPbrMaps, MOUNTAIN_PBR } from '../render/pbrTextures.js';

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
  yaw: number,
  tilt?: number
) => void;

const MOUNTAIN_CFG = {
  WALL_STEP: 10,
  RIDGE_STEP: 28,
  WALL_AHEAD: 520,
  WALL_BEHIND: 100,
  ROAD_MARGIN: 4.6,
  ROCK_MIN_H: 10,
  ROCK_MAX_H: 26,
  RIDGE_MIN_H: 42,
  RIDGE_MAX_H: 92,
  WALL_H: 2.8,
  VEG_DENSITY: 0.62,
  VEG_DEPTH: 72,
  VEG_CELL: 4.2,
  ROAD_BUSH_STEP: 2.4,
  CAR_STEP: 70,
};

/** Разноцветные кузова для миниатюрных машинок. */
const CAR_BODIES: ReadonlyArray<readonly [string, number]> = [
  ['mtn:carRed', 0xb2342c],
  ['mtn:carBlue', 0x2c5faa],
  ['mtn:carWhite', 0xe8eaec],
  ['mtn:carYellow', 0xd9b23c],
  ['mtn:carGreen', 0x3e7d4c],
];

const SIDES: ReadonlyArray<-1 | 1> = [-1, 1];
const MOUNTAIN = biomeIndexOf('mountain');

/**
 * Снежные пятна строятся прямо по верхним треугольным граням массива.
 * Граница каждого пятна повторяет скальный силуэт, а не образует конус.
 */
function mountainSnowGeometry(seed: number): THREE.BufferGeometry {
  const segments = 10;
  const jitter = (i: number, salt: number): number =>
    0.88 + 0.12 * Math.abs(Math.sin((i + 1) * 12.9898 + seed * 0.017 + salt * 78.233));
  const upper = Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2;
    const r = 0.25 * jitter(i, 3);
    return new THREE.Vector3(Math.cos(a) * r, 0.2, Math.sin(a) * r);
  });
  const peaks = [
    new THREE.Vector3(-0.2, 0.5, -0.08),
    new THREE.Vector3(0.12, 0.41, 0.13),
    new THREE.Vector3(0.3, 0.34, -0.2),
  ];
  const positions: number[] = [];
  for (let i = 0; i < segments; i++) {
    const peak = peaks[Math.floor((i / segments) * peaks.length)]!;
    const a = peak.clone();
    const b = peak.clone().lerp(upper[i]!, 0.64);
    const c = peak.clone().lerp(upper[(i + 1) % segments]!, 0.64);
    const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    if (normal.y < 0) normal.negate();
    for (const point of [a, b, c]) {
      point.addScaledVector(normal, 0.004);
      positions.push(point.x, point.y, point.z);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Гранёный массив с несколькими пиками. Ломаные уступы и острые вершины
 * сохраняют воксельный язык игры, но дают силуэт настоящего горного хребта.
 */
function mountainMassifGeometry(seed: number): THREE.BufferGeometry {
  const segments = 10;
  const jitter = (i: number, salt: number): number =>
    0.88 + 0.12 * Math.abs(Math.sin((i + 1) * 12.9898 + seed * 0.017 + salt * 78.233));
  const ring = (radius: number, y: number, salt: number): THREE.Vector3[] =>
    Array.from({ length: segments }, (_, i) => {
      const a = (i / segments) * Math.PI * 2;
      const r = radius * jitter(i, salt);
      return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    });
  const base = ring(0.5, -0.5, 1);
  const shoulder = ring(0.43, -0.16, 2);
  const upper = ring(0.25, 0.2, 3);
  const peaks = [
    new THREE.Vector3(-0.2, 0.5, -0.08),
    new THREE.Vector3(0.12, 0.41, 0.13),
    new THREE.Vector3(0.3, 0.34, -0.2),
  ];
  const positions: number[] = [];
  const uvs: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3): void => {
    for (const p of [a, b, d]) {
      positions.push(p.x, p.y, p.z);
      uvs.push(p.x + 0.5, p.z + 0.5);
    }
  };
  for (let i = 0; i < segments; i++) {
    const n = (i + 1) % segments;
    tri(base[i]!, shoulder[n]!, base[n]!);
    tri(base[i]!, shoulder[i]!, shoulder[n]!);
    tri(shoulder[i]!, upper[n]!, shoulder[n]!);
    tri(shoulder[i]!, upper[i]!, upper[n]!);
    tri(upper[i]!, peaks[Math.floor((i / segments) * peaks.length)]!, upper[n]!);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function mountainK(rp: RoadPlace, s: number): number {
  if (MOUNTAIN < 0) return 0;
  const mix = rp.mix(s);
  const w = (mix.from === MOUNTAIN ? 1 - mix.t : 0) + (mix.to === MOUNTAIN ? mix.t : 0);
  return smooth01((w - 0.03) / 0.45);
}

/**
 * Проверяет полный горизонтальный габарит массива, а не только его центр.
 * Это особенно важно у развилок: соседний съезд может подойти к скале сбоку.
 */
function mountainFlank(
  rp: RoadPlace,
  s: number,
  side: -1 | 1,
  depth: number,
  width: number,
  depthSize: number,
  yaw: number,
  safety = 1.2
): ReturnType<RoadPlace['flank']> {
  const c = Math.abs(Math.cos(yaw));
  const n = Math.abs(Math.sin(yaw));
  const halfAlong = (width * c + depthSize * n) * 0.5 + safety;
  const halfAcross = (width * n + depthSize * c) * 0.5 + safety;
  return rp.flank(s, side, depth, halfAcross, halfAlong);
}

export function initMountainDecor(): void {
  const CFG = MOUNTAIN_CFG;
  const lambert = (color: number) => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const carGeo = box(1, 1, 1);
  const rockGeo = mountainMassifGeometry(11);
  const darkRockGeo = mountainMassifGeometry(37);
  const alternateRockGeo = mountainMassifGeometry(83);
  // Снег повторяет верхние грани конкретного массива, а не накрывает его отдельным конусом.
  const snowGeo = mountainSnowGeometry(11);
  const snowAltGeo = mountainSnowGeometry(83);
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xdce5ec,
    roughness: 0.96,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const wallGeo = mountainMassifGeometry(119);
  const trunkGeo = cylinder(0.1, 0.16, 1, 6);
  const crownGeo = new THREE.ConeGeometry(1, 1, 7);
  const bushGeo = new THREE.IcosahedronGeometry(1, 0);
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 8).rotateX(Math.PI / 2);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const darkRockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const cliffMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  applyPbrMaps(rockMat, MOUNTAIN_PBR.rock, { repeat: 1.5, normalScale: 0.7 });
  applyPbrMaps(darkRockMat, MOUNTAIN_PBR.rockDark, { repeat: 1.5, normalScale: 0.7 });
  applyPbrMaps(cliffMat, MOUNTAIN_PBR.cliff, { repeat: 1.5, normalScale: 0.7 });
  defineKind('mtn:rock', rockGeo, rockMat, { castShadow: true, max: 1600 });
  defineKind('mtn:rockDark', darkRockGeo, darkRockMat, { castShadow: true, max: 1000 });
  defineKind('mtn:rockAlt', alternateRockGeo, rockMat, { castShadow: true, max: 700 });
  defineKind('mtn:snowCap', snowGeo, snowMat, { castShadow: true, max: 360 });
  defineKind('mtn:snowCapAlt', snowAltGeo, snowMat, { castShadow: true, max: 360 });
  defineKind('mtn:wall', wallGeo, cliffMat, { castShadow: true, max: 1000 });
  defineKind('mtn:pineTrunk', trunkGeo, lambert(0x4b382a), { castShadow: true, max: 700 });
  defineKind('mtn:pineCrown', crownGeo, lambert(0x2f6b3a), { castShadow: true, max: 1400 });
  defineKind('mtn:pineCrownDark', crownGeo, lambert(0x24512f), { castShadow: true, max: 1400 });
  defineKind('mtn:broadTrunk', trunkGeo, lambert(0x5a4630), { castShadow: true, max: 400 });
  const leafMat = lambert(0xffffff);
  applyDiffuseMap(
    leafMat,
    new URL('../../assets/textures/forest_leaves/forest_leaves_02_diffuse_1k.jpg', import.meta.url).href,
    2
  );
  defineKind('mtn:broadCrown', bushGeo, leafMat, { castShadow: true, max: 600 });
  defineKind('mtn:bush', bushGeo, leafMat, { max: 1200 });
  defineKind('mtn:bushLight', bushGeo, leafMat, { max: 1400 });
  defineKind('mtn:grass', bushGeo, lambert(0x4a7a3a), { max: 1000 });
  defineKind('mtn:grassDry', bushGeo, lambert(0x9a9450), { max: 1000 });
  for (const [name, color] of CAR_BODIES) defineKind(name, carGeo, lambert(color), { max: 260 });
  defineKind('mtn:carGlass', carGeo, lambert(0x2a3a4a), { max: 420 });
  defineKind('mtn:carWheel', wheelGeo, lambert(0x14151a), { max: 1680 });

  const dummy = new THREE.Object3D();
  const qYaw = new THREE.Quaternion();
  const qTilt = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const TILT_AXIS = new THREE.Vector3(1, 0, 0);
  const m = new THREE.Matrix4();

  /** Блок у дороги: земля по профилю + подъём, поворот вокруг вертикали. */
  function placer(sink: (kind: string, matrix: THREE.Matrix4) => void): PutFn {
    return (kind, rp, s, lat, yOff, sx, sy, sz, yaw, tilt = 0) => {
      rp.place(dummy, s, lat, rp.ground(s, lat) + yOff);
      qYaw.setFromAxisAngle(UP, yaw);
      dummy.quaternion.multiply(qYaw);
      if (tilt !== 0) {
        qTilt.setFromAxisAngle(TILT_AXIS, tilt);
        dummy.quaternion.multiply(qTilt);
      }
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
          // Скальный уступ: гранёный массив ставится основанием на профиль земли.
          // Габарит проверяется до размещения, чтобы скала не заходила на полотно.
          const h = (CFG.ROCK_MIN_H + rng() * (CFG.ROCK_MAX_H - CFG.ROCK_MIN_H)) * k;
          const w = (5 + rng() * 5) * k;
          const dep = (4 + rng() * 4) * k;
          const yaw = rng() * Math.PI;
          const reach = Math.hypot(w * 0.5, dep * 0.5) + 0.4;
          const depth = Math.max(CFG.ROAD_MARGIN + 1.2 + rng() * 3.5, reach);
          if (!rp.decorWild(s, side, depth)) continue;
          const flank = mountainFlank(rp, s, side, depth, w, dep, yaw);
          if (!flank) continue;
          put('mtn:rock', rp, s, flank.lat, h * 0.5, w, h, dep, yaw);
          let h2 = 0;
          let s2 = s;
          let flank2 = flank;
          if (rng() < 0.6 && rp.decorWild(s + 2.5, side, depth + 1.5)) {
            const furtherYaw = yaw + 0.4;
            const further = mountainFlank(rp, s + 2.5, side, depth + 1.5, w * 0.7, dep * 0.8, furtherYaw);
            if (further) {
              h2 = h * (0.4 + rng() * 0.4);
              s2 = s + 2.5;
              flank2 = further;
              put('mtn:rockDark', rp, s2, further.lat, h2 * 0.5, w * 0.7, h2, dep * 0.8, furtherYaw);
            }
          }
          // Уступы и вершины блоков: деревья и кусты прямо на скале.
          if (rng() < 0.55 * k) {
            const onTop = h2 > 0 && rng() < 0.45;
            const topY = onTop ? h2 : h;
            const plantS = onTop ? s2 : s;
            const plantLat = onTop ? flank2.lat : flank.lat;
            const th = (2.6 + rng() * 3.2) * k;
            const cr = (1.5 + rng() * 1.1) * k;
            const dark = rng() < 0.5;
            put('mtn:pineTrunk', rp, plantS, plantLat, topY + th * 0.4 - 0.18, k * 0.55, th * 0.8, k * 0.55, rng() * Math.PI);
            put(
              dark ? 'mtn:pineCrownDark' : 'mtn:pineCrown',
              rp,
              plantS,
              plantLat,
              topY + th * 0.95,
              cr,
              th,
              cr,
              rng() * Math.PI
            );
          }
          if (rng() < 0.35 * k) {
            const bs = (0.5 + rng() * 0.8) * k;
            put(
              'mtn:bushLight',
              rp,
              s + (rng() - 0.5) * 1.4,
              flank.lat,
              bs * 0.4,
              bs * 1.4,
              bs,
              bs * 1.4,
              rng() * Math.PI
            );
          }
        } else {
          // Внешняя сторона: массивная подпорная стена и обрыв за ней.
          const depth = CFG.ROAD_MARGIN + 0.4 + rng() * 1.2;
          if (!rp.decorWild(s, side, depth)) continue;
          const h = CFG.WALL_H * (0.8 + rng() * 0.5) * k;
          const w = CFG.WALL_STEP * (0.9 + rng() * 0.3);
          const flank = mountainFlank(rp, s, side, depth, w, 1.6, 0);
          if (!flank) continue;
          put('mtn:wall', rp, s, flank.lat, h * 0.5, w, h, 1.6, 0);
          // Швы между блоками подпорной стены: кусты пробиваются наружу.
          if (rng() < 0.45 * k) {
            const bs = (0.5 + rng() * 0.9) * k;
            put(
              'mtn:bushLight',
              rp,
              s + CFG.WALL_STEP * 0.5,
              flank.lat,
              bs * 0.4,
              bs * 1.3,
              bs,
              bs * 1.3,
              rng() * Math.PI
            );
          }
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

  /**
   * Дальние и средние хребты Кавказского типа. Несколько массивов
   * перекрываются по силуэту, формируя непрерывную гряду с высокими вершинами.
   */
  function* buildRidges(rp: RoadPlace, startS: number, len: number, rng: () => number, put: PutFn): Steps<void> {
    for (let d = 0; d < len; d += CFG.RIDGE_STEP) {
      yield;
      const s = startS + d + (rng() - 0.5) * 9;
      const k = mountainK(rp, s);
      if (k < 0.08) continue;
      for (const side of SIDES) {
        if (rng() < 0.12) continue;
        const height = (CFG.RIDGE_MIN_H + rng() * (CFG.RIDGE_MAX_H - CFG.RIDGE_MIN_H)) * k;
        const width = (25 + rng() * 22) * k;
        const depthSize = (18 + rng() * 15) * k;
        const depth = CFG.ROAD_MARGIN + 18 + rng() * 24;
        if (!rp.decorWild(s, side, depth)) continue;
        const yaw = (rng() - 0.5) * 0.7;
        const flank = mountainFlank(rp, s, side, depth, width, depthSize, yaw);
        if (!flank) continue;
        const useAlternateRidge = rng() < 0.5;
        const ridgeKind = useAlternateRidge ? 'mtn:rockAlt' : 'mtn:rock';
        put(ridgeKind, rp, s, flank.lat, height * 0.5, width, height, depthSize, yaw);
        if (height > 68 * k && rng() < 0.34) {
          const snowKind = useAlternateRidge ? 'mtn:snowCapAlt' : 'mtn:snowCap';
          put(snowKind, rp, s, flank.lat, height * 0.5, width, height, depthSize, yaw);
        }
        if (rng() < 0.78) {
          const s2 = s + (rng() - 0.5) * width * 0.42;
          const depth2 = depth + depthSize * (0.18 + rng() * 0.25);
          if (rp.decorWild(s2, side, depth2)) {
            const yaw2 = yaw + 0.55;
            const flank2 = mountainFlank(rp, s2, side, depth2, width * 0.62, depthSize * 0.72, yaw2);
            if (flank2) {
              const h2 = height * (0.48 + rng() * 0.34);
              put('mtn:rockDark', rp, s2, flank2.lat, h2 * 0.5, width * 0.62, h2, depthSize * 0.72, yaw2);
            }
          }
        }
        if (rng() < 0.72) {
          const s3 = s + (rng() - 0.5) * width * 0.6;
          const depth3 = depth - depthSize * 0.28;
          if (rp.decorWild(s3, side, depth3)) {
            const yaw3 = yaw - 0.35;
            const flank3 = mountainFlank(rp, s3, side, depth3, width * 0.48, depthSize * 0.46, yaw3);
            if (flank3) {
              const h3 = height * (0.2 + rng() * 0.18);
              put('mtn:rockDark', rp, s3, flank3.lat, h3 * 0.5, width * 0.48, h3, depthSize * 0.46, yaw3);
            }
          }
        }
      }
    }
  }

  /** Растительность на склонах: ели, лиственные, кусты и трава, не на проезжей части. */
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
          if (roll < 0.34) {
            // Хвойная ель/сосна: тёмно-зелёная хвоя двух оттенков.
            const h = (6.5 + rng() * 7.5) * k;
            // Ствол вертикальный, корень слегка утоплен в склон.
            const rootSink = Math.min(0.28, h * 0.025);
            const dark = rng() < 0.48;
            const crownKind = dark ? 'mtn:pineCrownDark' : 'mtn:pineCrown';
            put(
              'mtn:pineTrunk',
              rp,
              s,
              flank.lat,
              h * 0.5 - rootSink,
              k * 0.9,
              h,
              k * 0.9,
              rng() * Math.PI
            );
            const cr = (2.3 + rng() * 1.3) * k;
            put(crownKind, rp, s, flank.lat, h * 0.84, cr, h * 0.52, cr, rng() * Math.PI);
            if (rng() < 0.55) {
              put(crownKind, rp, s, flank.lat, h * 1.06, cr * 0.66, h * 0.4, cr * 0.66, rng() * Math.PI);
            }
          } else if (roll < 0.5) {
            // Широколиственное дерево: светлее ели, округлая крона.
            const h = (4.5 + rng() * 4) * k;
            put('mtn:broadTrunk', rp, s, flank.lat, h * 0.5 - 0.18, k, h, k, rng() * Math.PI);
            const cr = (1.8 + rng() * 1.2) * k;
            put('mtn:broadCrown', rp, s, flank.lat, h * 0.88, cr, cr * 0.8, cr, rng() * Math.PI);
            if (rng() < 0.5) {
              put(
                'mtn:broadCrown',
                rp,
                s + (rng() - 0.5) * 1.5,
                flank.lat,
                h * 0.7,
                cr * 0.7,
                cr * 0.6,
                cr * 0.7,
                rng() * Math.PI
              );
            }
          } else if (roll < 0.76) {
            // Плотная группа светлой зелени у основания скал.
            const n = 2 + Math.floor(rng() * 2);
            for (let t = 0; t < n; t++) {
              const sc = (0.7 + rng() * 1.1) * k;
              put(
                'mtn:bushLight',
                rp,
                s + (rng() - 0.5) * 2.2,
                flank.lat,
                sc * 0.5,
                sc * 1.5,
                sc,
                sc * 1.5,
                rng() * Math.PI
              );
            }
          } else if (roll < 0.93) {
            // Желтовато-зелёная трава пятнами на осыпях, не сплошным ковром.
            const n = 2 + Math.floor(rng() * 3);
            for (let t = 0; t < n; t++) {
              const sc = (1 + rng() * 1.6) * k;
              put(
                'mtn:grassDry',
                rp,
                s + (rng() - 0.5) * 2.6,
                flank.lat,
                sc * 0.18,
                sc * 2.2,
                sc * 0.26,
                sc * 2.2,
                rng() * Math.PI
              );
            }
          } else {
            // Одиночная тёмная ель как акцент силуэта.
            const h = (8 + rng() * 6) * k;
            const dark = rng() < 0.7;
            put('mtn:pineTrunk', rp, s, flank.lat, h * 0.5 - 0.18, k, h, k, rng() * Math.PI);
            const cr = (2.6 + rng() * 1.4) * k;
            put(
              dark ? 'mtn:pineCrownDark' : 'mtn:pineCrown',
              rp,
              s,
              flank.lat,
              h * 0.85,
              cr,
              h * 0.55,
              cr,
              rng() * Math.PI
            );
          }
        }
      }
    }

    // Отдельная придорожная полоса: кусты и небольшие деревья ближе к асфальту.
    for (const side of SIDES) {
      for (let d = 2.4; d < len; d += CFG.ROAD_BUSH_STEP) {
        yield;
        const s = startS + d + (rng() - 0.5) * 2.2;
        const k = mountainK(rp, s);
        if (k < 0.08) continue;
        const depth = CFG.ROAD_MARGIN + 2.4 + rng() * 7.5;
        if (!rp.decorWild(s, side, depth)) continue;
        const flank = rp.flank(s, side, depth);
        if (!flank) continue;
        if (rng() < 0.9) {
          const count = 2 + Math.floor(rng() * 3);
          for (let n = 0; n < count; n++) {
            const sc = (0.85 + rng() * 0.85) * k;
            const bushS = s + (rng() - 0.5) * 2.8;
            const bushDepth = depth + (rng() - 0.5) * 2.4;
            if (!rp.decorWild(bushS, side, bushDepth)) continue;
            const bushFlank = rp.flank(bushS, side, bushDepth);
            if (!bushFlank) continue;
            put(
              'mtn:bushLight',
              rp,
              bushS,
              bushFlank.lat,
              sc * 0.42,
              sc * 1.55,
              sc * 0.9,
              sc * 1.45,
              rng() * Math.PI
            );
          }
        }
        if (rng() < 0.28) {
          const h = (4.2 + rng() * 3.2) * k;
          const cr = (1.7 + rng() * 0.9) * k;
          const dark = rng() < 0.55;
          put(
            'mtn:pineTrunk',
            rp,
            s,
            flank.lat,
            h * 0.48 - 0.18,
            k * 0.72,
            h,
            k * 0.72,
            rng() * Math.PI
          );
          put(dark ? 'mtn:pineCrownDark' : 'mtn:pineCrown', rp, s, flank.lat, h * 0.82, cr, h * 0.58, cr, rng() * Math.PI);
        }
      }
    }
  }

  /**
   * Крошечные статичные машинки: в безопасных прямых карманах строго за
   * проезжей частью и на видимых нижних ярусах серпантина — контраст размеров
   * подчёркивает масштаб скал. В шпильки не ставим.
   */
  function buildCars(rp: RoadPlace, startS: number, len: number, rng: () => number, put: PutFn): void {
    const placeCar = (s: number, side: -1 | 1, depth: number, scale: number): void => {
      if (!rp.decorWild(s, side, depth)) return;
      const flank = rp.flank(s, side, depth);
      if (!flank) return;
      const body = CAR_BODIES[Math.floor(rng() * CAR_BODIES.length)]![0];
      const yaw = (rng() - 0.5) * 0.5 + (side > 0 ? 0 : Math.PI);
      const carLen = 3.6 * scale;
      const carWid = 1.7 * scale;
      put(body, rp, s, flank.lat, 0.55 * scale, carLen, 0.62 * scale, carWid, yaw);
      put('mtn:carGlass', rp, s, flank.lat, 1.05 * scale, 1.9 * scale, 0.5 * scale, carWid * 0.82, yaw);
      for (const off of [-carLen * 0.32, carLen * 0.32]) {
        put('mtn:carWheel', rp, s + off, flank.lat, 0.18 * scale, 0.62 * scale, 0.36 * scale, 0.24 * scale, yaw);
      }
    };
    for (let d = 0; d < len; d += CFG.CAR_STEP) {
      if (rng() < 0.4) continue;
      const s = startS + d + rng() * 14;
      const k = mountainK(rp, s);
      if (k < 0.05) continue;
      // Прямой безопасный участок: кривизна мала, машинки не в шпильках.
      if (Math.abs(rp.road.pose(s).curvature) > 0.0012) continue;
      const side: -1 | 1 = rng() < 0.5 ? -1 : 1;
      // Придорожный карман: строго за пределами проезжей части.
      placeCar(s, side, CFG.ROAD_MARGIN + 2.2 + rng() * 3, (0.8 + rng() * 0.25) * k);
      // Видимый нижний ярус серпантина: дальше за подпорной стеной, мельче.
      if (rng() < 0.5) {
        placeCar(s + (rng() - 0.5) * 6, side, CFG.ROAD_MARGIN + 10 + rng() * 8, (0.6 + rng() * 0.3) * k);
      }
    }
  }

  decorBuilders.push(function* ({ rp, from, to, put: sink }) {
    if (Math.max(mountainK(rp, from), mountainK(rp, (from + to) / 2), mountainK(rp, to)) < 0.03) return;
    const start = rp.road.pose(from);
    const seed = Math.floor(hash01(Math.round(start.x), Math.round(start.z), 0x6d) * 4294967296);
    const put = placer(sink);
    const len = to - from;
    yield* buildRidges(rp, from, len, makeRandom(seed ^ 0x4c3a9b17), put);
    yield* buildWalls(rp, from, len, makeRandom(seed ^ 0x27d4eb2f), put);
    yield* buildVeg(rp, from, len, makeRandom(seed ^ 0x7654321), put);
    buildCars(rp, from, len, makeRandom(seed ^ 0x1234567), put);
  });
}

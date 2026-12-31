/* =========================================================================
 * ДЕКОР ГОР: ПРОЦЕДУРНАЯ ГЕОМЕТРИЯ МАССИВОВ, СНЕЖНЫХ ШАПОК И ГАБАРИТОВ
 * -------------------------------------------------------------------------
 * Чистые построители BufferGeometry, конфиг плотности и геометрические
 * проверки отступа от дороги для js/decor/mountain.ts.
 * ========================================================================= */
import * as THREE from 'three';
import { smooth01 } from '../engine/road/profile.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import type { roadPlace } from './place.js';

export type RoadPlace = ReturnType<typeof roadPlace>;

export const MOUNTAIN_CFG = {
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
export const CAR_BODIES: ReadonlyArray<readonly [string, number]> = [
  ['mtn:carRed', 0xb2342c],
  ['mtn:carBlue', 0x2c5faa],
  ['mtn:carWhite', 0xe8eaec],
  ['mtn:carYellow', 0xd9b23c],
  ['mtn:carGreen', 0x3e7d4c],
];

const MOUNTAIN = biomeIndexOf('mountain');

/**
 * Снежные пятна строятся прямо по верхним треугольным граням массива.
 * Граница каждого пятна повторяет скальный силуэт, а не образует конус.
 */
export function mountainSnowGeometry(seed: number): THREE.BufferGeometry {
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
export function mountainMassifGeometry(seed: number): THREE.BufferGeometry {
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

export function mountainK(rp: RoadPlace, s: number): number {
  if (MOUNTAIN < 0) return 0;
  const mix = rp.mix(s);
  const w = (mix.from === MOUNTAIN ? 1 - mix.t : 0) + (mix.to === MOUNTAIN ? mix.t : 0);
  return smooth01((w - 0.03) / 0.45);
}

/**
 * Проверяет полный горизонтальный габарит массива, а не только его центр.
 * Это особенно важно у развилок: соседний съезд может подойти к скале сбоку.
 */
export function mountainFlank(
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

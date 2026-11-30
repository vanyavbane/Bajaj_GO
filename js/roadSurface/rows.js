/* =========================================================================
 * ПОЛОТНО: РЯДЫ МАРШРУТА
 * -------------------------------------------------------------------------
 * Ленты маршрута строятся по рядам одометра вокруг байка: 350 м, 113 рядов,
 * 28 м позади. Ряд — сечение дороги маршрута в этой точке (G.roads.section).
 * Здесь выборка рядов и общая геометрия лент: стык, схлопывание, нормали.
 * ========================================================================= */
import * as THREE from 'three';
import { SPAN_MARGIN_M } from '../engine/road/junction.js';
import { markingsOf } from '../engine/road/marking.js';
import { G } from '../state.js';

export const RIBBON_LEN = 350;
export const RIBBON_SEGS = 112;
export const RIBBON_BEHIND = 28;
export const ROW = RIBBON_SEGS + 1;

export const sampleS = new Float32Array(ROW);
export const sampleY = new Float32Array(ROW);
export const sampleCity = new Float32Array(ROW);
/** Дорога маршрута в ряду: смена — стык, линии на нём рвутся. */
const sampleRoad = new Array(ROW).fill(null);
/** Ряд под пролётом моста: откосов нет, под ним видна нижняя дорога. */
export const sampleBridge = new Uint8Array(ROW);
/** Сечение дороги маршрута в ряду. */
export const sections = new Array(ROW).fill(null);
/** Разметка ряда (marking.ts): линии, ось, клин. */
export const rowMarks = new Array(ROW).fill(null);

/** lat линии разметки ряда с этим ключом, или null. */
export function rowLine(r, key) {
  for (const line of rowMarks[r].lines) if (line.key === key) return line.lat;
  return null;
}

/** Общий пустой объект для матриц инстансов. */
export const dummy = new THREE.Object3D();

const _laneDir = new THREE.Vector3();
const _laneRight = new THREE.Vector3();
const _laneUp = new THREE.Vector3();
const _laneZ = new THREE.Vector3();
const _laneBasis = new THREE.Matrix4();
const _laneQuat = new THREE.Quaternion();

/** Ряд начинает новую дорогу маршрута. */
export function seamAt(r) {
  return r > 0 && sampleRoad[r] !== sampleRoad[r - 1];
}

/** Кромка асфальта ряда: левая (side < 0) или правая. */
export function rowEdge(r, side) {
  const sec = sections[r];
  return side < 0 ? sec.left : sec.right;
}

/** Предыдущий ряд схлопывается в точку: лента на стыке не тянется через чужой асфальт. */
export function pinchRow(pos, row, verts) {
  if (row < 1) return;
  const base = (row - 1) * verts;
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < verts; i++) {
    x += pos.getX(base + i);
    y += pos.getY(base + i);
    z += pos.getZ(base + i);
  }
  x /= verts;
  y /= verts;
  z /= verts;
  for (let i = 0; i < verts; i++) pos.setXYZ(base + i, x, y, z);
}

/** Кладёт плоский объект вдоль курса в точке s. */
export function placeAlongLane(obj, s, lat, yOffset) {
  const pose = G.roads.embed(s, lat);
  const dy = G.roads.slope(s);
  _laneDir.set(pose.fx, dy, pose.fz);
  if (_laneDir.lengthSq() < 1e-8) _laneDir.set(0, 0, -1);
  else _laneDir.normalize();
  _laneRight.set(-_laneDir.z, 0, _laneDir.x);
  if (_laneRight.lengthSq() < 1e-8) _laneRight.set(1, 0, 0);
  else _laneRight.normalize();
  _laneUp.crossVectors(_laneRight, _laneDir).normalize();
  _laneZ.copy(_laneDir).negate();
  _laneBasis.makeBasis(_laneRight, _laneUp, _laneZ);
  _laneQuat.setFromRotationMatrix(_laneBasis);
  obj.quaternion.copy(_laneQuat);
  obj.position.set(pose.x, pose.y + yOffset, pose.z);
}

/** Полоса между двумя точками асфальта. Длина — расстояние между кромками. */
export function placeEdgeToEdge(obj, a, b, yOffset) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.4) return false;
  _laneRight.set(dx / len, 0, dz / len);
  _laneUp.set(0, 1, 0);
  _laneZ.set(-_laneRight.z, 0, _laneRight.x);
  _laneBasis.makeBasis(_laneRight, _laneUp, _laneZ);
  _laneQuat.setFromRotationMatrix(_laneBasis);
  obj.quaternion.copy(_laneQuat);
  obj.position.set((a.x + b.x) * 0.5, (a.y + b.y) * 0.5 + yOffset, (a.z + b.z) * 0.5);
  obj.scale.set(len, 1, 1);
  return true;
}

/** Пролёт моста на дороге маршрута: ряды, под которыми проходит нижняя дорога. */
function underBridge(s) {
  const at = G.roads.locate(s);
  return at.road.overpassAt(at.s, SPAN_MARGIN_M) != null;
}

export function sampleCenterline(playerS) {
  for (let r = 0; r < ROW; r++) {
    const frac = r / RIBBON_SEGS;
    const s = playerS - RIBBON_BEHIND + (1 - frac) * RIBBON_LEN;
    sampleS[r] = s;
    sampleY[r] = G.roads.y(s);
    sampleCity[r] = G.roads.cityWeight(s);
    sampleRoad[r] = G.roads.locate(s).road;
    // Под пролётом развязки видна нижняя дорога, под вантовым мостом — вода: откосов нет.
    sampleBridge[r] = underBridge(s) || G.roads.onBridge(s) ? 1 : 0;
    sections[r] = G.roads.section(s);
    rowMarks[r] = markingsOf(sections[r]);
  }
}

/* ---------------- Геометрия лент ---------------- */

/** Плоская лента на ROW рядов по две вершины. Вершины ставит хозяин каждый кадр. */
export function makeRibbon(width, mat) {
  const geo = new THREE.PlaneGeometry(width, RIBBON_LEN, 1, RIBBON_SEGS);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  G.scene.add(mesh);
  return mesh;
}

/** Нормали ленты из двух вершин на ряд. */
export function shadeStrip(geo) {
  const pos = geo.attributes.position.array;
  const norm = geo.attributes.normal.array;
  for (let r = 0; r < ROW; r++) {
    const ahead = r < ROW - 1;
    const r2 = ahead ? r + 1 : r - 1;
    const sign = ahead ? 1 : -1;
    const a = r * 6;
    const b = r2 * 6;
    const ax = ((pos[b] + pos[b + 3]) * 0.5 - (pos[a] + pos[a + 3]) * 0.5) * sign;
    const ay = ((pos[b + 1] + pos[b + 4]) * 0.5 - (pos[a + 1] + pos[a + 4]) * 0.5) * sign;
    const az = ((pos[b + 2] + pos[b + 5]) * 0.5 - (pos[a + 2] + pos[a + 5]) * 0.5) * sign;
    const bx = pos[a + 3] - pos[a];
    const bz = pos[a + 5] - pos[a + 2];
    let nx = ay * bz;
    let ny = az * bx - ax * bz;
    let nz = -ay * bx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const o = r * 6;
    norm[o] = nx; norm[o + 1] = ny; norm[o + 2] = nz;
    norm[o + 3] = nx; norm[o + 4] = ny; norm[o + 5] = nz;
  }
  geo.attributes.normal.needsUpdate = true;
}

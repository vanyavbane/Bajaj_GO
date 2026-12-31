/* =========================================================================
 * КОНСТРУКЦИИ: МОСТЫ, ЭСТАКАДЫ, КОРОТКИЕ ТОННЕЛИ, ТРАМПЛИНЫ И РАЗРУШЕНИЯ
 * -------------------------------------------------------------------------
 * Единая точка жизненного цикла (initStructures / resetStructures /
 * stepStructures) + пулы megaStructures и rampsPool.
 * ========================================================================= */
import * as THREE from 'three';
import { runStream } from '../engine/random.js';
import { overpassFrom, overpassKind, overpassS } from '../engine/world/overpass.js';
import type { RampItem } from '../game-state.js';
import { createCanvasTexture } from '../render/canvasTexture.js';
import { trackAnchor } from '../roads/anchor.js';
import { overpassAt } from '../roads/overpass.js';
import { G } from '../state.js';
import {
  checkAirborneStructureContact,
  clearStructureDebris,
  initStructureDebris,
  resetStructureDebris,
  updateStructureDebris,
} from './destruction.js';
import {
  createOverpassStructure,
  createShortTunnelStructure,
  createVoxelRampMesh,
  type MegaUserData,
} from './models.js';

/** Случайность подсистемы «structures»: свой поток от зерна заезда. */
const structuresRandom = runStream('structures');

/** Трамплин вне маршрута: одометр далеко позади, игра его не видит. */
const OFF_ROUTE_S = -1e9;
/** За сколько метров до входа в тоннель (и после выхода) запрещён трамплин: с запасом на длину прыжка. */
const TUNNEL_APPROACH_OFFSETS = [-35, 0, 35, 70, 105, 140] as const;

let rampsSeeded = false;

/** Мосты, эстакады и короткие тоннели над маршрутом. */
export const megaStructures: THREE.Object3D[] = [];
export const rampsPool: RampItem[] = [];

/** Мосты и тоннели вместе с машинками на их настиле. */
export const megaNodes = (): THREE.Object3D[] =>
  megaStructures.flatMap((ms) => [ms, ...(megaData(ms).decoCars ?? []).map((car) => car.mesh)]);

const megaData = (ms: THREE.Object3D): MegaUserData => ms.userData as MegaUserData;

/** True, если точка лежит в тоннеле, на подъезде к порталу тоннеля (140 м) или на самом выезде (35 м). */
function inTunnelZone(s: number): boolean {
  for (const offset of TUNNEL_APPROACH_OFFSETS) {
    if (G.roads.roof(s + offset) > 0.02) return true;
  }
  return false;
}

/** True, если точка пересекается с эстакадой или подъездом к короткому тоннелю. */
function hitsMegaStructure(s: number): number | null {
  for (const ms of megaStructures) {
    const d = megaData(ms);
    if (!Number.isFinite(d.s)) continue;
    const before = d.type === 'tunnel' ? 95 : 55;
    const after = d.type === 'tunnel' ? 45 : 55;
    if (s >= d.s - before && s <= d.s + after) return d.s + after + 15;
  }
  return null;
}

function isSafeRampS(s: number): boolean {
  if (G.roads.onBridge(s) || G.roads.nearJunction(s, 40) || inTunnelZone(s)) return false;
  return hitsMegaStructure(s) === null;
}

function findSafeRampS(candidateS: number): number | null {
  let s = candidateS;
  for (let attempt = 0; attempt < 16; attempt++) {
    let conflict = false;
    if (G.roads.onBridge(s)) {
      conflict = true;
      s += 140;
    }
    if (G.roads.nearJunction(s, 40)) {
      conflict = true;
      s += 140;
    }
    if (inTunnelZone(s)) {
      conflict = true;
      s += 140;
    }
    const pastMega = hitsMegaStructure(s);
    if (pastMega !== null) {
      conflict = true;
      s = Math.max(s + 20, pastMega);
    }
    if (!conflict) break;
  }
  const at = G.roads.locate(s);
  if (at.s > at.road.to - 20) return null;
  return isSafeRampS(s) ? s : null;
}

function unseatRamp(ramp: RampItem): void {
  ramp.anchor = null;
  ramp.s = OFF_ROUTE_S;
  ramp.triggeredThisPass = false;
  ramp.mesh.visible = false;
}

function seatRamp(ramp: RampItem, odo: number): void {
  const s = findSafeRampS(odo);
  if (s === null) {
    unseatRamp(ramp);
    return;
  }
  ramp.anchor = G.roads.anchorAt(s, G.roads.randomWithLane(s));
  ramp.s = s;
  ramp.lateralOffset = ramp.anchor.lat;
  ramp.triggeredThisPass = false;
  ramp.mesh.visible = true;
  G.roads.placeAtAnchor(ramp.mesh, ramp.anchor, 0);
}

/** Трамплины заново вдоль начала маршрута: старт заезда. */
function resetRamps(): void {
  rampsSeeded = true;
  rampsPool.forEach((ramp, i) => seatRamp(ramp, 150 + i * 280));
}

/** Трамплины позади байка (или попавшие на въезд в тоннель) переезжают вперёд. */
function recycleRamps(): void {
  if (!rampsSeeded) resetRamps();
  let maxRampS = G.playerS;
  for (const other of rampsPool) if (other.s > maxRampS) maxRampS = other.s;

  for (const ramp of rampsPool) {
    if (!ramp.anchor) {
      const nextS = maxRampS + 240 + structuresRandom() * 200;
      seatRamp(ramp, nextS);
      if (ramp.s > maxRampS) maxRampS = ramp.s;
      continue;
    }
    const { odo, stale } = trackAnchor(ramp.anchor, 32);
    const unsafe = odo != null && odo > G.playerS + 25 && !isSafeRampS(odo);
    if (stale || unsafe) {
      const nextS = maxRampS + 240 + structuresRandom() * 200;
      seatRamp(ramp, nextS);
      if (ramp.s > maxRampS) maxRampS = ramp.s;
      continue;
    }
    ramp.s = odo == null ? OFF_ROUTE_S : odo;
  }
}

/** Не ближе этого перед байком конструкция не появляется, метры. */
const MEGA_AHEAD_M = 65;
/** Дальше этого следующее место не ищем: дорога там ещё не выбрана. */
const MEGA_LOOK_M = 2000;

function holds(ms: THREE.Object3D, roadId: string, s: number): boolean {
  const { anchor } = megaData(ms);
  return anchor != null && anchor.roadId === roadId && anchor.s === s;
}

function seatMega(ms: THREE.Object3D): void {
  const d = megaData(ms);
  let odo = G.playerS + MEGA_AHEAD_M;
  const last = G.playerS + MEGA_LOOK_M;
  while (odo < last) {
    const at = G.roads.locate(odo);
    const m = overpassFrom(at.s);
    const next = odo + overpassS(m) - at.s;
    const there = G.roads.locate(next);
    if (there.s > there.road.to) return;
    if (there.road !== at.road) {
      odo += 20;
      continue;
    }
    const spot = overpassKind(m) === d.type ? overpassAt(at.road, m) : null;
    if (spot && !megaStructures.some((other) => holds(other, at.road.id, spot.s))) {
      d.anchor = { roadId: at.road.id, s: spot.s, lat: spot.lat };
      if (d.type === 'bridge') ms.userData.destructionBroken = false;
      d.s = next;
      ms.scale.x = spot.widen;
      ms.visible = true;
      G.roads.placeAtAnchor(ms, d.anchor, 0);
      return;
    }
    odo = next + 1;
  }
}

function unseatMega(ms: THREE.Object3D): void {
  const d = megaData(ms);
  clearStructureDebris(ms);
  d.anchor = null;
  d.s = NaN;
  if (d.type === 'bridge') ms.userData.destructionBroken = false;
  ms.visible = false;
}

function updateMegaStructures(dt: number): void {
  for (const ms of megaStructures) {
    const d = megaData(ms);
    if (d.anchor) {
      const { odo, stale } = trackAnchor(d.anchor, MEGA_AHEAD_M);
      if (stale) unseatMega(ms);
      else d.s = odo ?? NaN;
    }
    if (!d.anchor) seatMega(ms);
    if (!d.anchor || !d.decoCars) continue;
    for (const dc of d.decoCars) {
      dc.mesh.position.x += dc.dir * 14 * dt;
      if (dc.mesh.position.x > 20) dc.mesh.position.x = -20;
      if (dc.mesh.position.x < -20) dc.mesh.position.x = 20;
    }
  }
}

/** Сброс эстакад/тоннелей и осколков (например, при смене биома). */
export function resetMegaStructures(): void {
  resetStructureDebris();
  megaStructures.forEach(unseatMega);
  megaStructures.forEach(seatMega);
}

/** Полный сброс всех дорожных конструкций и трамплинов при старте заезда. */
export function resetStructures(): void {
  resetMegaStructures();
  resetRamps();
}

/** Единый шаг кадра для трамплинов, эстакад и их разрушений. */
export function stepStructures(dt: number): void {
  recycleRamps();
  updateMegaStructures(dt);
  checkAirborneStructureContact();
  updateStructureDebris(dt);
}

export function initStructures(): void {
  for (let i = 0; i < 4; i++) {
    const mesh = i === 2 ? createShortTunnelStructure() : createOverpassStructure();
    G.scene.add(mesh);
    megaStructures.push(mesh);
  }
  initStructureDebris(megaStructures);

  const rampStripeTex = createCanvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#263238';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#37474f';
    for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, w, 8);
    ctx.strokeStyle = '#ffca28';
    ctx.lineWidth = 10;
    for (let y = 28; y < h; y += 52) {
      ctx.beginPath();
      ctx.moveTo(22, y + 22);
      ctx.lineTo(w / 2, y);
      ctx.lineTo(w - 22, y + 22);
      ctx.stroke();
    }
  });
  const rampDeckMat = new THREE.MeshStandardMaterial({ map: rampStripeTex, roughness: 0.45, metalness: 0.55 });
  const rampWoodMat = new THREE.MeshStandardMaterial({ color: 0x6d4c41, roughness: 0.8 });
  for (let i = 0; i < 3; i++) {
    const r = createVoxelRampMesh(rampDeckMat, rampWoodMat);
    G.scene.add(r.group);
    rampsPool.push({
      mesh: r.group,
      width: r.width,
      length: r.length,
      height: r.height,
      anchor: null,
      s: OFF_ROUTE_S,
      lateralOffset: 0,
      triggeredThisPass: false,
    });
  }
}

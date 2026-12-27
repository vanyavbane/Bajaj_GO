import * as THREE from 'three';
import { runStream } from './engine/random.js';
import { overpassFrom, overpassKind, overpassS } from './engine/world/overpass.js';
import type { RampItem, RoadAnchor } from './game-state.js';
import { mergeStatic } from './mergeStatic.js';
import { createCanvasTexture } from './render/canvasTexture.js';
import { trackAnchor } from './roads/anchor.js';
import { overpassAt } from './roads/overpass.js';
import { G } from './state.js';

/** Случайность подсистемы «structures»: свой поток от зерна заезда. */
const structuresRandom = runStream('structures');

/** Трамплин вне маршрута: одометр далеко позади, игра его не видит. */
const OFF_ROUTE_S = -1e9;
/** За сколько метров до входа в тоннель (и после выхода) запрещён трамплин: с запасом на длину прыжка. */
const TUNNEL_APPROACH_OFFSETS = [-35, 0, 35, 70, 105, 140] as const;

let rampsSeeded = false;

interface DecoCar {
  mesh: THREE.Group;
  dir: 1 | -1;
}
interface MegaUserData {
  type: 'bridge' | 'tunnel';
  s: number;
  anchor: RoadAnchor | null;
  decoCars?: DecoCar[];
  length?: number;
}

/** Мосты, эстакады и короткие тоннели над маршрутом. */
export const megaStructures: THREE.Object3D[] = [];
export const rampsPool: RampItem[] = [];

/** Мосты и тоннели вместе с машинками на их настиле. */
export const megaNodes = (): THREE.Object3D[] =>
  megaStructures.flatMap((ms) => [ms, ...(megaData(ms).decoCars ?? []).map((car) => car.mesh)]);

const megaData = (ms: THREE.Object3D): MegaUserData => ms.userData as MegaUserData;

function addBox(
  parent: THREE.Object3D,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  shadow?: 'cast' | 'both',
  rx = 0,
  ry = 0
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx || ry) m.rotation.set(rx, ry, 0);
  if (shadow) m.castShadow = true;
  if (shadow === 'both') m.receiveShadow = true;
  parent.add(m);
  return m;
}

function createOverpassStructure(): THREE.Group {
  const g = new THREE.Group();
  for (const px of [-14.2, -10.3, 10.3, 14.2]) {
    addBox(g, G.M.concrete, 1.4, 8.8, 2.6, px, 4.4, 0, 'both');
  }
  addBox(g, G.M.concrete, 44, 1.35, 10.5, 0, 9.2, 0, 'both');
  addBox(g, G.M.bridgeSteel, 44, 0.65, 11.1, 0, 8.35, 0);
  for (const side of [-1, 1]) {
    addBox(g, G.M.concrete, 5.2, 0.45, 28, side * 16.5, 4.4, side * 8, undefined, side * 0.28, side * 0.35);
  }

  const decoCars: DecoCar[] = ([0, 1] as const).map((c) => {
    const dc = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: c === 0 ? 0xffb300 : 0x29b6f6,
      roughness: 0.35,
      metalness: 0.4,
    });
    addBox(dc, mat, 3.8, 1.2, 1.9, 0, 0.7, 0);
    dc.position.set(c === 0 ? -12 : 12, 9.9, c === 0 ? -2.2 : 2.2);
    g.add(dc);
    return { mesh: dc, dir: c === 0 ? 1 : -1 };
  });
  g.userData = { type: 'bridge', s: NaN, anchor: null, decoCars } satisfies MegaUserData;
  // Опоры, настил, балка и съезды неподвижны; машинки на настиле остаются отдельными.
  mergeStatic(g, { keep: decoCars.map((c) => c.mesh) });
  return g;
}

function createShortTunnelStructure(): THREE.Group {
  const g = new THREE.Group();
  const len = 36;
  for (const sx of [-13.4, 13.4]) addBox(g, G.M.concrete, 1.6, 8.6, len, sx, 4.3, 0, 'cast');
  addBox(g, G.M.concrete, 28.4, 1.5, len, 0, 8.9, 0, 'both');

  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe57f, emissive: 0xffab00, emissiveIntensity: 2.2 });
  for (let z = -len / 2 + 4; z <= len / 2 - 4; z += 7) {
    for (const lx of [-4.5, 4.5]) addBox(g, bulbMat, 0.9, 0.18, 1.8, lx, 8.05, z);
  }
  g.userData = { type: 'tunnel', s: NaN, anchor: null, length: len } satisfies MegaUserData;
  mergeStatic(g);
  return g;
}

function createVoxelRampMesh(rampDeckMat: THREE.Material, rampWoodMat: THREE.Material) {
  const g = new THREE.Group();
  const width = 3.55;
  const length = 6.8;
  const height = 1.08;
  const steps = 7;
  const sd = length / steps;

  for (let i = 0; i < steps; i++) {
    const sh = height * ((i + 1) / steps);
    addBox(
      g,
      i % 2 === 0 ? G.M.bridgeSteel : rampWoodMat,
      width - 0.16,
      sh,
      sd + 0.04,
      0,
      sh * 0.5,
      length * 0.5 - (i + 0.5) * sd,
      'both'
    );
  }

  const slopeLen = Math.hypot(length, height);
  const slopeAngle = Math.atan2(height, length);
  addBox(g, rampDeckMat, width, 0.1, slopeLen, 0, height * 0.5 + 0.04, 0, 'both', slopeAngle);
  for (const side of [-1, 1]) {
    addBox(
      g,
      G.M.neonCyan,
      0.14,
      0.16,
      slopeLen,
      side * (width * 0.5 + 0.04),
      height * 0.5 + 0.12,
      0,
      undefined,
      slopeAngle
    );
    addBox(g, G.M.neonYellow, 0.24, 0.36, 0.24, side * (width * 0.5), height + 0.18, -length * 0.46);
  }

  // 12 коробок трамплина → по мешу на материал.
  mergeStatic(g);
  return { group: g, width, length, height };
}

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
    // Вся известная дорога впереди в тоннеле/на мосту/развязке — прячем трамплин, а не ставим перед порталом.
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
export function resetRamps(): void {
  rampsSeeded = true;
  rampsPool.forEach((ramp, i) => seatRamp(ramp, 150 + i * 280));
}

/** Трамплины позади байка (или попавшие на въезд в тоннель) переезжают вперёд. */
export function recycleRamps(): void {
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
    // Если трамплин оказался в зоне тоннеля (после выбора съезда или постановки короткого тоннеля) — убираем.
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

/**
 * Ставит конструкцию на ближайшее свободное место её вида впереди. Места решает дорога
 * (roads/overpass.ts), дома там уже оставили просвет. За концом известной дороги
 * конструкция ждёт, пока сеть дорастёт.
 */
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
    // Маршрут до этого места ушёл на другую дорогу: ищем заново уже по ней.
    if (there.road !== at.road) {
      odo += 20;
      continue;
    }
    const spot = overpassKind(m) === d.type ? overpassAt(at.road, m) : null;
    if (spot && !megaStructures.some((other) => holds(other, at.road.id, spot.s))) {
      d.anchor = { roadId: at.road.id, s: spot.s, lat: spot.lat };
      d.s = next;
      ms.scale.x = spot.widen;
      ms.visible = true;
      G.roads.placeAtAnchor(ms, d.anchor, 0);
      return;
    }
    odo = next + 1;
  }
}

function holds(ms: THREE.Object3D, roadId: string, s: number): boolean {
  const { anchor } = megaData(ms);
  return anchor != null && anchor.roadId === roadId && anchor.s === s;
}

function unseatMega(ms: THREE.Object3D): void {
  const d = megaData(ms);
  d.anchor = null;
  d.s = NaN;
  ms.visible = false;
}

/** Мосты и тоннели над маршрутом: якоря и машинки на настиле. */
export function updateMegaStructures(dt: number): void {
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

export function resetMegaStructures(): void {
  megaStructures.forEach(unseatMega);
  megaStructures.forEach(seatMega);
}

/* =========================================================================
 * 7. МОСТЫ, ЭСТАКАДЫ, ТОННЕЛИ И ТРАМПЛИНЫ (VOXEL-РАМПЫ ДЛЯ ПРЫЖКОВ)
 * ========================================================================= */
export function initStructures(): void {
  for (let i = 0; i < 4; i++) {
    const mesh = i === 2 ? createShortTunnelStructure() : createOverpassStructure();
    G.scene.add(mesh);
    megaStructures.push(mesh);
  }

  // ПУЛ VOXEL-ТРАМПЛИНОВ НА ПОПУТНЫХ ПОЛОСАХ (3 и 4)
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

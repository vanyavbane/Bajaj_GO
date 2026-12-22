import * as THREE from 'three';
import { clamp } from './engine/math.js';
import { runStream } from './engine/random.js';
import { cityWeightOf, mixWeight } from './engine/road/dressing.js';
import { biomeIndexOf } from './engine/world/biomes.js';
import type { RampItem, RoadAnchor } from './game-state.js';
import { mergeStatic } from './mergeStatic.js';
import { G } from './state.js';
import { createCanvasTexture } from './render/canvasTexture.js';

const MKAD = biomeIndexOf('mkad');
/** Случайность подсистемы «structures»: свой поток от зерна заезда. */
const structuresRandom = runStream('structures');

/** Трамплин вне маршрута: одометр далеко позади, игра его не видит. */
const OFF_ROUTE_S = -1e9;
/** Объект вне маршрута дальше этого от байка переезжает вперёд. */
const STRANDED_M = 450;
/** Мосты и тоннели не ближе этого друг к другу, метры. */
const MEGA_GAP_M = 120;
/** Шаг между конструкциями и окно, в котором соседи задают следующее место. */
const MEGA_STEP_M = 320;
const MEGA_NEAR_M = 1280;

interface DecoCar {
  mesh: THREE.Group;
  dir: 1 | -1;
}
interface MegaUserData {
  type: 'bridge' | 'tunnel';
  s: number;
  anchor: RoadAnchor | null;
  baseWidth: number;
  decoCars?: DecoCar[];
  length?: number;
}

/** Мосты, эстакады и короткие тоннели над маршрутом. */
export const megaStructures: THREE.Object3D[] = [];
export const rampsPool: RampItem[] = [];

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

function isStaleAnchor(anchor: RoadAnchor, behindM: number, bike: THREE.Vector3) {
  const odo = G.roads.anchorOdo(anchor);
  const p = G.roads.anchorPoint(anchor);
  const stranded = odo == null && (!p || Math.hypot(p.x - bike.x, p.z - bike.z) > STRANDED_M);
  return { odo, stale: stranded || (odo != null && odo < G.playerS - behindM) };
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
  g.userData = { type: 'bridge', s: NaN, anchor: null, baseWidth: 0, decoCars } satisfies MegaUserData;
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
  g.userData = { type: 'tunnel', s: NaN, anchor: null, baseWidth: 0, length: len } satisfies MegaUserData;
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

function findSafeRampS(candidateS: number): number {
  let s = candidateS;
  for (let attempt = 0; attempt < 6; attempt++) {
    let conflict = false;
    if (G.roads.onBridge(s)) {
      conflict = true;
      s += 140;
    }
    if (G.roads.nearJunction(s, 40)) {
      conflict = true;
      s += 140;
    }
    for (const ms of megaStructures) {
      const msS = megaData(ms).s;
      if (Math.abs(s - msS) < 55) {
        conflict = true;
        s = msS + 68;
        break;
      }
    }
    if (!conflict) break;
  }
  return s;
}

function seatRamp(ramp: RampItem, odo: number): void {
  let s = findSafeRampS(odo);
  // За концом известной дороги трамплин не ставим: ближе, на самой дороге.
  const at = G.roads.locate(s);
  if (at.s > at.road.to) s -= at.s - at.road.to + 30;
  ramp.anchor = G.roads.anchorAt(s, G.roads.randomWithLane(s));
  ramp.s = s;
  ramp.lateralOffset = ramp.anchor.lat;
  ramp.triggeredThisPass = false;
  G.roads.placeAtAnchor(ramp.mesh, ramp.anchor, 0);
}

/** Трамплины заново вдоль начала маршрута: старт заезда. */
export function resetRamps(): void {
  rampsPool.forEach((ramp, i) => seatRamp(ramp, 150 + i * 280));
}

/** Трамплины позади байка переезжают вперёд. */
export function recycleRamps(): void {
  const bike = G.bikeRoot.position;
  if (rampsPool.some((ramp) => !ramp.anchor)) resetRamps();
  for (const ramp of rampsPool) {
    if (!ramp.anchor) continue;
    const { odo, stale } = isStaleAnchor(ramp.anchor, 32, bike);
    if (stale) {
      let maxRampS = G.playerS;
      for (const other of rampsPool) if (other !== ramp && other.s > maxRampS) maxRampS = other.s;
      seatRamp(ramp, maxRampS + 240 + structuresRandom() * 200);
      continue;
    }
    ramp.s = odo == null ? OFF_ROUTE_S : odo;
  }
}

/** Мосты и тоннели не встают в развязку, на съезд и на вантовый мост. */
function clearOfJunction(ms: THREE.Object3D, s0: number): number {
  const crowded = (s: number) =>
    megaStructures.some((other) => other !== ms && Math.abs(megaData(other).s - s) < MEGA_GAP_M);
  let s = s0;
  for (let k = 0; k < 20 && (G.roads.nearJunction(s, 60) || G.roads.onBridge(s) || crowded(s)); k++) s += 60;
  return s;
}

let seated = false;

/**
 * Конструкция встаёт над дорогой маршрута в точке odo и дальше живёт на этой
 * дороге (якорь). За концом известной дороги не встаёт: ждёт роста сети (false).
 */
function seatMega(ms: THREE.Object3D, odo: number): boolean {
  const d = megaData(ms);
  const s = clearOfJunction(ms, odo);
  const at = G.roads.locate(s);
  if (at.s > at.road.to) {
    d.anchor = null;
    d.s = NaN;
    ms.visible = false;
    return false;
  }
  const sec = G.roads.section(s);
  d.anchor = G.roads.anchorAt(s, (sec.left + sec.right) * 0.5);
  d.s = s;
  d.baseWidth = sec.right - sec.left;
  G.roads.placeAtAnchor(ms, d.anchor, 0);
  return true;
}

function nextMegaOdo(ms: THREE.Object3D): number {
  let at = G.playerS + 65;
  for (const other of megaStructures) {
    const s = megaData(other).s;
    if (other !== ms && s < G.playerS + MEGA_NEAR_M) at = Math.max(at, s + MEGA_STEP_M);
  }
  return at;
}

function seatMegaStructures(): void {
  for (const ms of megaStructures) {
    const d = megaData(ms);
    d.anchor = null;
    d.s = NaN;
  }
  megaStructures.forEach((ms, i) => seatMega(ms, 220 + i * MEGA_STEP_M));
}

/** Мосты и тоннели над маршрутом: якоря, масштаб по биому, машинки на настиле. */
export function updateMegaStructures(dt: number): void {
  const bike = G.bikeRoot.position;
  if (!seated) {
    seatMegaStructures();
    seated = true;
  }
  for (const ms of megaStructures) {
    const d = megaData(ms);
    if (!d.anchor && !seatMega(ms, nextMegaOdo(ms))) continue;
    if (!d.anchor) continue;
    const { odo, stale } = isStaleAnchor(d.anchor, 65, bike);
    if (stale) {
      if (!seatMega(ms, nextMegaOdo(ms))) continue;
    } else {
      d.s = odo == null ? NaN : odo;
    }
    // Мосты, эстакады и тоннели — только город и МКАД; масштаб плавно гаснет на стыке зон.
    const road = G.roads.anchorRoad(d.anchor);
    if (!road) continue;
    const mix = road.biome(d.anchor.s);
    const infra = Math.max(cityWeightOf(mix), mixWeight(mix, MKAD));
    let fade = clamp((infra - 0.05) / 0.45, 0, 1);
    fade = fade * fade * (3 - 2 * fade);
    ms.visible = fade > 0.02;
    if (!ms.visible) continue;
    // По ширине конструкция не сжимается, чтобы опоры не уехали на асфальт.
    ms.scale.set(Math.max(1, d.baseWidth / G.roads.nominalWidth), 0.05 + 0.95 * fade, 0.05 + 0.95 * fade);
    if (d.decoCars) {
      for (const dc of d.decoCars) {
        dc.mesh.position.x += dc.dir * 14 * dt;
        if (dc.mesh.position.x > 20) dc.mesh.position.x = -20;
        if (dc.mesh.position.x < -20) dc.mesh.position.x = 20;
      }
    }
  }
}

export function resetMegaStructures(): void {
  seatMegaStructures();
  seated = true;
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

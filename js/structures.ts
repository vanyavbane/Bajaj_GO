import * as THREE from 'three';
import { runStream } from './engine/random.js';
import { overpassFrom, overpassKind, overpassS } from './engine/world/overpass.js';
import type { RampItem, RoadAnchor } from './game-state.js';
import { box } from './geom.js';
import { mergeStatic } from './mergeStatic.js';
import { createCanvasTexture } from './render/canvasTexture.js';
import { trackAnchor } from './roads/anchor.js';
import { overpassAt } from './roads/overpass.js';
import { G } from './state.js';
import { clearStructureDebris, initStructureDebris, resetStructureDebris } from './structure-destruction.js';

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
  const m = new THREE.Mesh(box(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx || ry) m.rotation.set(rx, ry, 0);
  if (shadow) m.castShadow = true;
  if (shadow === 'both') m.receiveShadow = true;
  parent.add(m);
  return m;
}

let overpassHeightSignMaterial: THREE.MeshStandardMaterial | null = null;
let overpassClearanceMaterial: THREE.MeshStandardMaterial | null = null;
let overpassMarkingsMaterial: THREE.MeshStandardMaterial | null = null;
let overpassAmberMaterial: THREE.MeshStandardMaterial | null = null;
let overpassDecoCarMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] | null = null;
let tunnelBulbMaterial: THREE.MeshStandardMaterial | null = null;

function sharedOverpassMats(): {
  markings: THREE.MeshStandardMaterial;
  amber: THREE.MeshStandardMaterial;
  decoCars: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
} {
  if (!overpassMarkingsMaterial) {
    overpassMarkingsMaterial = new THREE.MeshStandardMaterial({ color: 0xd8d9d4, roughness: 0.82 });
  }
  if (!overpassAmberMaterial) {
    overpassAmberMaterial = new THREE.MeshStandardMaterial({ color: 0xa77b35, roughness: 0.7, metalness: 0.18 });
  }
  if (!overpassDecoCarMats) {
    overpassDecoCarMats = [
      new THREE.MeshStandardMaterial({ color: 0x9b713b, roughness: 0.48, metalness: 0.28 }),
      new THREE.MeshStandardMaterial({ color: 0x496b83, roughness: 0.48, metalness: 0.28 }),
    ];
  }
  return { markings: overpassMarkingsMaterial, amber: overpassAmberMaterial, decoCars: overpassDecoCarMats };
}

function heightSignMaterial(): THREE.MeshStandardMaterial {
  if (!overpassHeightSignMaterial) {
    const texture = createCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 119, 0, Math.PI * 2);
      ctx.fillStyle = '#f5f4ef';
      ctx.fill();
      ctx.lineWidth = 19;
      ctx.strokeStyle = '#b52d32';
      ctx.stroke();
      ctx.fillStyle = '#20242b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 66px Arial';
      ctx.fillText('5,0', w / 2, h / 2 - 9);
      ctx.font = '700 27px Arial';
      ctx.fillText('м', w / 2, h / 2 + 54);
    });
    overpassHeightSignMaterial = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.68,
      metalness: 0.04,
      side: THREE.DoubleSide,
      emissive: 0x171717,
    });
  }
  return overpassHeightSignMaterial;
}

function clearanceBarMaterial(): THREE.MeshStandardMaterial {
  if (!overpassClearanceMaterial) {
    const texture = createCanvasTexture(512, 96, (ctx, w, h) => {
      ctx.fillStyle = '#d8d8d2';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#a83235';
      ctx.lineWidth = 34;
      for (let x = -h; x < w + h; x += 92) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + h, 0);
        ctx.stroke();
      }
      ctx.strokeStyle = '#343b45';
      ctx.lineWidth = 5;
      ctx.strokeRect(3, 3, w - 6, h - 6);
    });
    overpassClearanceMaterial = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.78,
      metalness: 0.08,
    });
  }
  return overpassClearanceMaterial;
}

function createOverpassStructure(): THREE.Group {
  const g = new THREE.Group();
  const concrete = G.M.concrete;
  const steel = G.M.bridgeSteel;
  const road = G.M.road;
  const chrome = G.M.chrome;
  const { markings, amber, decoCars: decoCarMats } = sharedOverpassMats();
  const signMat = heightSignMaterial();
  const clearanceMat = clearanceBarMaterial();

  // Четыре массивные опоры с фундаментами, капителями и обслуживаемыми стыками.
  for (const px of [-14.2, -10.3, 10.3, 14.2]) {
    addBox(g, concrete, 2.9, 0.7, 3.8, px, 0.35, 0, 'both');
    addBox(g, concrete, 1.4, 8.8, 2.6, px, 4.4, 0, 'both');
    addBox(g, concrete, 2.25, 0.62, 3.35, px, 8.12, 0, 'both');
    addBox(g, steel, 1.72, 0.16, 2.9, px, 8.48, 0);
    for (const side of [-1, 1]) {
      addBox(g, steel, 0.12, 6.9, 0.12, px - 0.42, 4.4, side * 1.34);
      addBox(g, steel, 0.12, 6.9, 0.12, px + 0.42, 4.4, side * 1.34);
      addBox(g, amber, 0.9, 0.12, 0.035, px, 0.92, side * 1.33);
    }
    for (const dx of [-0.62, 0.62]) {
      addBox(g, chrome, 0.16, 0.12, 0.16, px + dx, 8.59, 0.95);
      addBox(g, chrome, 0.16, 0.12, 0.16, px + dx, 8.59, -0.95);
    }
  }

  // Несущая плита, боковые рёбра жёсткости и продольные стальные балки снизу.
  addBox(g, concrete, 44, 1.35, 10.5, 0, 9.2, 0, 'both');
  addBox(g, steel, 44, 0.65, 11.1, 0, 8.35, 0);
  for (const z of [-4.25, -2.15, 0, 2.15, 4.25]) {
    addBox(g, steel, 43.2, 0.42, 0.34, 0, 7.78, z);
  }
  for (let x = -19.2; x <= 19.2; x += 4.8) {
    addBox(g, steel, 0.28, 0.42, 11.25, x, 7.55, 0);
  }
  // Декоративные торцевые панели закрывают плиту и подчёркивают её толщину.
  for (const z of [-5.34, 5.34]) {
    addBox(g, concrete, 44, 0.72, 0.28, 0, 8.92, z);
    addBox(g, steel, 43.5, 0.12, 0.12, 0, 8.48, z);
  }

  // Верхний проезд: асфальт, разделительная линия, краевые линии и деформационные швы.
  addBox(g, road, 43.7, 0.12, 9.7, 0, 9.93, 0);
  for (let x = -19.5; x <= 19.5; x += 4.6) {
    addBox(g, markings, 2.35, 0.025, 0.13, x, 10.005, 0);
  }
  for (const z of [-4.35, 4.35]) {
    addBox(g, markings, 43.3, 0.025, 0.11, 0, 10.005, z);
  }
  for (const x of [-20.4, 20.4]) {
    addBox(g, steel, 0.12, 0.035, 9.25, x, 10.01, 0);
  }

  // Бетонные парапеты и двухуровневые стальные перила по краям верхней дороги.
  for (const side of [-1, 1]) {
    const z = side * 4.92;
    addBox(g, concrete, 43.8, 0.56, 0.46, 0, 10.24, z, 'both');
    addBox(g, steel, 43.8, 0.16, 0.18, 0, 10.67, z);
    addBox(g, steel, 43.8, 0.13, 0.14, 0, 11.12, z);
    for (let x = -20.5; x <= 20.5; x += 2.55) {
      addBox(g, steel, 0.14, 1.02, 0.16, x, 10.76, z);
      addBox(g, amber, 0.34, 0.12, 0.035, x, 10.34, z - side * 0.245);
    }
  }

  // Съезды и боковые консоли сохраняют исходную геометрию, но получают стальные кромки.
  for (const side of [-1, 1]) {
    addBox(g, concrete, 5.2, 0.45, 28, side * 16.5, 4.4, side * 8, undefined, side * 0.28, side * 0.35);
    addBox(g, steel, 0.18, 0.2, 26.5, side * 18.9, 4.85, side * 8, undefined, side * 0.28, side * 0.35);
  }

  // Ограничитель габарита: нижняя кромка планки ровно на отметке 5,0 м.
  // Две планки предупреждают поток с обоих направлений; подвесы закреплены к плите.
  for (const side of [-1, 1]) {
    const z = side * 5.58;
    for (const x of [-7.8, 7.8]) {
      addBox(g, steel, 0.2, 2.68, 0.22, x, 6.7, z);
      addBox(g, chrome, 0.34, 0.16, 0.34, x, 8.02, z);
    }
    addBox(g, clearanceMat, 15.8, 0.3, 0.42, 0, 5.18, z);
    addBox(g, steel, 15.9, 0.1, 0.5, 0, 5.38, z);
    const sign = new THREE.Mesh(new THREE.CircleGeometry(0.62, 40), signMat);
    sign.position.set(0, 6.08, z + side * 0.28);
    if (side < 0) sign.rotation.y = Math.PI;
    g.add(sign);
    addBox(g, steel, 0.16, 0.5, 0.18, 0, 5.53, z + side * 0.28);
  }

  // Пара небольших машин на верхнем полотне остаётся анимируемой, как и раньше.
  const decoCars: DecoCar[] = ([0, 1] as const).map((c) => {
    const dc = new THREE.Group();
    const bodyMat = decoCarMats[c];
    addBox(dc, bodyMat, 3.8, 1.1, 1.9, 0, 0.65, 0);
    addBox(dc, G.M.glass, 2.0, 0.7, 1.55, 0.05, 1.48, 0);
    addBox(dc, bodyMat, 1.55, 0.14, 1.65, 0.05, 1.9, 0);
    for (const x of [-1.12, 1.12]) {
      for (const z of [-0.91, 0.91]) {
        addBox(dc, G.M.rubberDark, 0.68, 0.44, 0.18, x, 0.25, z);
      }
    }
    for (const z of [-0.62, 0.62]) {
      addBox(dc, G.M.chrome, 0.16, 0.22, 0.18, 1.84, 0.62, z);
      addBox(dc, G.M.chrome, 0.16, 0.22, 0.18, -1.84, 0.62, z);
    }
    addBox(dc, G.M.headlightMat, 0.08, 0.22, 0.42, 1.91, 0.72, 0);
    addBox(dc, amber, 0.08, 0.18, 0.28, -1.91, 0.7, 0);
    if (c === 1) dc.rotation.y = Math.PI;
    dc.position.set(c === 0 ? -12 : 12, 9.99, c === 0 ? -2.2 : 2.2);
    g.add(dc);
    mergeStatic(dc);
    return { mesh: dc, dir: c === 0 ? 1 : -1 };
  });

  g.userData = { type: 'bridge', s: NaN, anchor: null, decoCars } satisfies MegaUserData;
  // Неподвижная геометрия склеивается по материалам; движущиеся машины остаются отдельными.
  mergeStatic(g, { keep: decoCars.map((c) => c.mesh) });
  return g;
}
function createShortTunnelStructure(): THREE.Group {
  const g = new THREE.Group();
  const len = 36;
  for (const sx of [-13.4, 13.4]) addBox(g, G.M.concrete, 1.6, 8.6, len, sx, 4.3, 0, 'cast');
  addBox(g, G.M.concrete, 28.4, 1.5, len, 0, 8.9, 0, 'both');

  if (!tunnelBulbMaterial) {
    tunnelBulbMaterial = new THREE.MeshStandardMaterial({
      color: 0xffe57f,
      emissive: 0xffab00,
      emissiveIntensity: 2.2,
    });
  }
  const bulbMat = tunnelBulbMaterial;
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

function holds(ms: THREE.Object3D, roadId: string, s: number): boolean {
  const { anchor } = megaData(ms);
  return anchor != null && anchor.roadId === roadId && anchor.s === s;
}

function unseatMega(ms: THREE.Object3D): void {
  const d = megaData(ms);
  clearStructureDebris(ms);
  d.anchor = null;
  d.s = NaN;
  if (d.type === 'bridge') ms.userData.destructionBroken = false;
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
  resetStructureDebris();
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
  initStructureDebris(megaStructures);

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

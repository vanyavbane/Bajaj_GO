/* =========================================================================
 * ТРАФИК: ДОРОЖНЫЕ СОБЫТИЯ ВОДИТЕЛЕЙ (МУСОР ИЗ ОКНА И ГИРЯ 15 КГ)
 * -------------------------------------------------------------------------
 * Фиксированный пул воксельных мешей в сцене (без аллокаций геометрии и
 * материалов в игровом цикле). Баллистика и вероятности — в engine/traffic/driver.ts.
 * ========================================================================= */
import * as THREE from 'three';
import { playSfx } from '../audio/sfx.js';
import { pushEvent } from '../effects/feed.js';
import { spawnImpactParticles } from '../effects/particles.js';
import { clamp } from '../engine/math.js';
import {
  classifyProjectileHit,
  createDriverProjectile,
  createTrashDisruptionState,
  type DriverProjectile,
  type DriverProjectileKind,
  resetTrashDisruption,
  rollRoadDriverAction,
  stepDriverProjectile,
  stepTrashDisruption,
  triggerTrashDisruption,
} from '../engine/traffic/driver.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import type { TrafficCar } from '../game-state.d.ts';
import { roadEdgeMax, roadEdgeMin } from '../roads/drive.js';
import { G } from '../state.js';
import { crashGame } from '../ui/runEnd.js';
import { lanesOf } from './spawn.js';
import { say } from './speech.js';

const TRASH_POOL_SIZE = 9;
const KETTLEBELL_POOL_SIZE = 3;
const TRASH_VISUAL_SCALE = 1.6;
const KETTLEBELL_VISUAL_SCALE = 1.45;

interface ProjectileSlot {
  kind: DriverProjectileKind;
  variant: number;
  mesh: THREE.Group;
  proj: DriverProjectile;
}

interface VisorOverlayDom {
  root: HTMLDivElement;
  paper: HTMLDivElement;
  stain: HTMLDivElement;
  wrapper: HTMLDivElement;
}

const slots: ProjectileSlot[] = [];
let poolReady = false;
let trashCursor = 0;
let kettlebellCursor = 0;

/** Состояние перекрытия визора и коротких случайных рывков руля от мусора. */
const trashDisruption = createTrashDisruptionState();
let visorDom: VisorOverlayDom | null = null;
let visorVisible = false;

/** Временный вектор для перевода driverSeat в мировые координаты без аллокаций. */
const _seatWorld = new THREE.Vector3();

function addPart(
  parent: THREE.Group,
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): void {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
}

function makeInactiveProjectile(kind: DriverProjectileKind, variant: number): DriverProjectile {
  const proj = createDriverProjectile({ kind, x: 0, y: -10, z: 0, groundY: 0, dirX: 1, dirZ: 0, variant }, () => 0.5);
  proj.active = false;
  proj.ttl = 0;
  return proj;
}

/** Процедурная текстура яркого мелового пояса «15» вокруг чугунной гири (создаётся один раз). */
function createKettlebellBandTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#f5f8fc';
  ctx.fillRect(0, 0, 128, 64);

  // Тонкая тёмная окантовка сверху и снизу пояса для контраста с чугуном.
  ctx.fillStyle = '#1b2029';
  ctx.fillRect(0, 0, 128, 6);
  ctx.fillRect(0, 58, 128, 6);

  // Крупные читаемые цифры «15».
  ctx.fillStyle = '#12161f';
  ctx.font = '900 44px "Fira Sans Condensed", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('15', 64, 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Лениво создаёт и переиспользует лёгкий DOM-оверлей мусора на визоре (без правки HTML/CSS). */
function ensureVisorOverlay(): VisorOverlayDom | null {
  if (visorDom) return visorDom;
  if (typeof document === 'undefined' || !document.body) return null;

  const root = document.createElement('div');
  root.id = 'driver-visor-debris';
  root.setAttribute('aria-hidden', 'true');
  Object.assign(root.style, {
    position: 'fixed',
    inset: '0',
    zIndex: 'var(--z-fx, 6)',
    pointerEvents: 'none',
    overflow: 'hidden',
    display: 'none',
    opacity: '0',
    willChange: 'opacity, transform',
  });

  const paper = document.createElement('div');
  Object.assign(paper.style, {
    position: 'absolute',
    width: 'clamp(190px, 34vw, 430px)',
    height: 'clamp(145px, 31vh, 300px)',
    clipPath: 'polygon(7% 14%, 32% 3%, 68% 9%, 94% 24%, 87% 63%, 96% 86%, 62% 95%, 24% 89%, 3% 71%, 11% 40%)',
    background:
      'linear-gradient(132deg, rgba(247,244,236,0.92) 0%, rgba(224,218,205,0.88) 46%, rgba(244,240,232,0.93) 50%, rgba(196,188,173,0.86) 100%)',
    boxShadow: 'inset 0 0 28px rgba(42, 34, 24, 0.35)',
    filter: 'drop-shadow(0 8px 18px rgba(0, 0, 0, 0.45))',
  });

  const stain = document.createElement('div');
  Object.assign(stain.style, {
    position: 'absolute',
    width: 'clamp(180px, 32vw, 400px)',
    height: 'clamp(140px, 30vh, 290px)',
    borderRadius: '44% 56% 49% 51% / 53% 42% 58% 47%',
    background:
      'radial-gradient(circle at 38% 42%, rgba(62,34,12,0.88) 0%, rgba(86,49,18,0.8) 44%, rgba(112,68,26,0.48) 70%, rgba(92,52,18,0) 100%), radial-gradient(circle at 74% 68%, rgba(56,30,10,0.82) 0%, rgba(76,42,14,0.45) 45%, rgba(76,42,14,0) 74%)',
    filter: 'drop-shadow(0 4px 12px rgba(24, 12, 4, 0.4))',
  });

  const wrapper = document.createElement('div');
  Object.assign(wrapper.style, {
    position: 'absolute',
    width: 'clamp(155px, 27vw, 350px)',
    height: 'clamp(120px, 24vh, 240px)',
    clipPath: 'polygon(12% 6%, 56% 12%, 91% 4%, 97% 52%, 78% 93%, 34% 87%, 5% 96%, 2% 44%)',
    filter: 'drop-shadow(0 6px 14px rgba(0, 0, 0, 0.38))',
  });

  root.append(stain, paper, wrapper);
  document.body.appendChild(root);
  visorDom = { root, paper, stain, wrapper };
  return visorDom;
}

/** Раскладывает пятна и мусор по центру экрана детерминированно от `splatSeed` и варианта мусора. */
function layoutVisorDebris(variant: number, splatSeed: number): void {
  const dom = ensureVisorOverlay();
  if (!dom) return;

  const s1 = (splatSeed * 7.31) % 1;
  const s2 = (splatSeed * 13.17 + 0.37) % 1;
  const s3 = (splatSeed * 19.73 + 0.61) % 1;

  const paperLeft = 26 + s1 * 14;
  const paperTop = 21 + s2 * 13;
  const paperRot = -18 + s3 * 36;
  dom.paper.style.left = `${paperLeft.toFixed(1)}%`;
  dom.paper.style.top = `${paperTop.toFixed(1)}%`;
  dom.paper.style.transform = `rotate(${paperRot.toFixed(1)}deg)`;

  const stainLeft = 40 + (1 - s2) * 14;
  const stainTop = 27 + s3 * 15;
  const stainRot = -24 + s1 * 48;
  dom.stain.style.left = `${stainLeft.toFixed(1)}%`;
  dom.stain.style.top = `${stainTop.toFixed(1)}%`;
  dom.stain.style.transform = `rotate(${stainRot.toFixed(1)}deg)`;

  const wrapLeft = 29 + s3 * 16;
  const wrapTop = 41 + s1 * 12;
  const wrapRot = -22 + s2 * 44;
  dom.wrapper.style.left = `${wrapLeft.toFixed(1)}%`;
  dom.wrapper.style.top = `${wrapTop.toFixed(1)}%`;
  dom.wrapper.style.transform = `rotate(${wrapRot.toFixed(1)}deg)`;

  if (variant === 1) {
    // Пакет/бутылка: яркий голубой полиэтилен и влажные подтёки.
    dom.wrapper.style.background =
      'linear-gradient(118deg, rgba(44,205,248,0.78) 0%, rgba(235,248,255,0.88) 46%, rgba(36,184,232,0.72) 100%)';
  } else if (variant === 2) {
    // Жестянка/напиток: липкий красно-жёлтый всплеск и этикетка.
    dom.wrapper.style.background =
      'linear-gradient(125deg, rgba(226,56,42,0.84) 0%, rgba(255,212,62,0.86) 48%, rgba(164,34,24,0.82) 100%)';
  } else {
    // Скомканный белый пакет с голубой полосой.
    dom.wrapper.style.background =
      'linear-gradient(142deg, rgba(242,246,252,0.88) 0%, rgba(214,226,238,0.84) 42%, rgba(46,192,244,0.82) 52%, rgba(238,244,250,0.88) 64%)';
  }
}

function applyVisorOpacity(opacity: number): void {
  if (opacity <= 0.001) {
    if (!visorVisible || !visorDom) return;
    visorVisible = false;
    visorDom.root.style.display = 'none';
    visorDom.root.style.opacity = '0';
    visorDom.root.style.transform = 'none';
    return;
  }

  const dom = ensureVisorOverlay();
  if (!dom) return;
  if (!visorVisible) {
    visorVisible = true;
    dom.root.style.display = 'block';
  }
  dom.root.style.opacity = opacity.toFixed(3);
  const slidePx = Math.round((1 - opacity) * 32);
  dom.root.style.transform = slidePx > 0 ? `translate3d(0, ${slidePx}px, 0)` : 'none';
}

function clearTrashEffects(): void {
  resetTrashDisruption(trashDisruption);
  applyVisorOpacity(0);
}

function ensurePool(): void {
  if (poolReady || !G.scene) return;
  poolReady = true;

  // Общие материалы и геометрии: создаются один раз на всю игру.
  // Мягкий emissive делает летящие предметы чётко читаемыми ночью, не сливаясь с асфальтом и ямами.
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x2a303a,
    emissive: 0x181e28,
    emissiveIntensity: 0.55,
    roughness: 0.42,
    metalness: 0.68,
  });
  const ironHandleMat = new THREE.MeshStandardMaterial({
    color: 0x3b4352,
    emissive: 0x222936,
    emissiveIntensity: 0.6,
    roughness: 0.38,
    metalness: 0.72,
  });
  const kbBandTex = createKettlebellBandTexture();
  const ironBandMat = new THREE.MeshStandardMaterial({
    color: kbBandTex ? 0xffffff : 0xf4f7fb,
    map: kbBandTex ?? undefined,
    emissive: kbBandTex ? 0x7b8899 : 0x6b7788,
    emissiveMap: kbBandTex ?? undefined,
    emissiveIntensity: 0.65,
    roughness: 0.62,
    metalness: 0.08,
  });
  const kbBandMats: THREE.Material[] = [ironBandMat, ironBandMat, ironMat, ironMat, ironBandMat, ironBandMat];

  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xf7f8fb,
    emissive: 0x454f5e,
    emissiveIntensity: 0.55,
    roughness: 0.85,
    metalness: 0,
  });
  const paperCreaseMat = new THREE.MeshStandardMaterial({
    color: 0xe3eaf2,
    emissive: 0x333d4a,
    emissiveIntensity: 0.5,
    roughness: 0.88,
    metalness: 0,
  });
  const bagStripeMat = new THREE.MeshStandardMaterial({
    color: 0x2ec4f6,
    emissive: 0x104c68,
    emissiveIntensity: 0.55,
    roughness: 0.55,
    metalness: 0.05,
  });
  const bottleMat = new THREE.MeshStandardMaterial({
    color: 0x2fd4ff,
    emissive: 0x105b78,
    emissiveIntensity: 0.62,
    roughness: 0.22,
    metalness: 0.1,
  });
  const labelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x4a5463,
    emissiveIntensity: 0.55,
    roughness: 0.6,
    metalness: 0,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0x6b1612,
    emissiveIntensity: 0.55,
    roughness: 0.4,
    metalness: 0.05,
  });
  const canMat = new THREE.MeshStandardMaterial({
    color: 0xf2382c,
    emissive: 0x621510,
    emissiveIntensity: 0.58,
    roughness: 0.3,
    metalness: 0.45,
  });
  const canRimMat = new THREE.MeshStandardMaterial({
    color: 0xe8eff7,
    emissive: 0x444f5c,
    emissiveIntensity: 0.52,
    roughness: 0.24,
    metalness: 0.72,
  });
  const canStripeMat = new THREE.MeshStandardMaterial({
    color: 0xffd740,
    emissive: 0x6b5510,
    emissiveIntensity: 0.62,
    roughness: 0.35,
    metalness: 0.2,
  });

  // Геометрии мусора (~1.6x масштабом группы):
  // 0 — белый скомканный пакет/бумага, 1 — ярко-голубая бутылка, 2 — красно-жёлтая банка.
  const paperCoreGeo = new THREE.BoxGeometry(0.21, 0.16, 0.19);
  const paperWadGeo = new THREE.BoxGeometry(0.16, 0.13, 0.15);
  const paperWingGeo = new THREE.BoxGeometry(0.14, 0.11, 0.16);
  const bagStripeGeo = new THREE.BoxGeometry(0.22, 0.045, 0.198);

  const bottleBodyGeo = new THREE.BoxGeometry(0.115, 0.27, 0.115);
  const bottleShoulderGeo = new THREE.BoxGeometry(0.088, 0.055, 0.088);
  const bottleLabelGeo = new THREE.BoxGeometry(0.124, 0.095, 0.124);
  const bottleCapGeo = new THREE.BoxGeometry(0.062, 0.048, 0.062);

  const canBodyGeo = new THREE.BoxGeometry(0.118, 0.22, 0.118);
  const canRimGeo = new THREE.BoxGeometry(0.122, 0.032, 0.122);
  const canStripeGeo = new THREE.BoxGeometry(0.125, 0.072, 0.125);

  // Геометрии 15-килограммовой чугунной гири (~1.45x): массивный корпус + пояс «15» + толстая арочная дужка.
  const kbCoreGeo = new THREE.BoxGeometry(0.3, 0.26, 0.3);
  const kbCapGeo = new THREE.BoxGeometry(0.24, 0.32, 0.24);
  const kbSideXGeo = new THREE.BoxGeometry(0.34, 0.19, 0.22);
  const kbSideZGeo = new THREE.BoxGeometry(0.22, 0.19, 0.34);
  const kbBandGeo = new THREE.BoxGeometry(0.352, 0.115, 0.352);
  const kbHandlePostGeo = new THREE.BoxGeometry(0.072, 0.175, 0.072);
  const kbHandleCornerGeo = new THREE.BoxGeometry(0.078, 0.074, 0.072);
  const kbHandleTopGeo = new THREE.BoxGeometry(0.195, 0.074, 0.074);

  for (let i = 0; i < TRASH_POOL_SIZE; i++) {
    const variant = i % 3;
    const group = new THREE.Group();
    if (variant === 0) {
      addPart(group, paperCoreGeo, paperMat, 0, -0.01, 0, 0.14, 0.22, -0.1);
      addPart(group, bagStripeGeo, bagStripeMat, 0, -0.01, 0, 0.14, 0.22, -0.1);
      addPart(group, paperWadGeo, paperCreaseMat, 0.03, 0.065, -0.015, -0.28, 0.42, 0.32);
      addPart(group, paperWingGeo, paperMat, -0.05, 0.02, 0.04, 0.36, -0.3, 0.24);
    } else if (variant === 1) {
      addPart(group, bottleBodyGeo, bottleMat, 0, 0, 0);
      addPart(group, bottleShoulderGeo, bottleMat, 0, 0.145, 0);
      addPart(group, bottleLabelGeo, labelMat, 0, -0.01, 0);
      addPart(group, bottleCapGeo, capMat, 0, 0.19, 0);
    } else {
      addPart(group, canBodyGeo, canMat, 0, 0, 0);
      addPart(group, canRimGeo, canRimMat, 0, 0.105, 0);
      addPart(group, canRimGeo, canRimMat, 0, -0.105, 0);
      addPart(group, canStripeGeo, canStripeMat, 0, 0.01, 0);
    }
    group.scale.setScalar(TRASH_VISUAL_SCALE);
    group.visible = false;
    G.scene.add(group);
    slots.push({ kind: 'trash', variant, mesh: group, proj: makeInactiveProjectile('trash', variant) });
  }

  for (let i = 0; i < KETTLEBELL_POOL_SIZE; i++) {
    const group = new THREE.Group();
    // Тело гири чуть ниже центра, чтобы плоское дно, белый пояс «15» и верхняя дужка читались с первого взгляда.
    addPart(group, kbCoreGeo, ironMat, 0, -0.03, 0);
    addPart(group, kbCapGeo, ironMat, 0, -0.02, 0);
    addPart(group, kbSideXGeo, ironMat, 0, -0.03, 0);
    addPart(group, kbSideZGeo, ironMat, 0, -0.03, 0);
    addPart(group, kbBandGeo, kbBandMats, 0, -0.03, 0);
    // Массивная арочная дужка сверху.
    addPart(group, kbHandlePostGeo, ironHandleMat, -0.118, 0.175, 0, 0, 0, -0.14);
    addPart(group, kbHandlePostGeo, ironHandleMat, 0.118, 0.175, 0, 0, 0, 0.14);
    addPart(group, kbHandleCornerGeo, ironHandleMat, -0.088, 0.258, 0, 0, 0, 0.52);
    addPart(group, kbHandleCornerGeo, ironHandleMat, 0.088, 0.258, 0, 0, 0, -0.52);
    addPart(group, kbHandleTopGeo, ironHandleMat, 0, 0.285, 0);
    group.scale.setScalar(KETTLEBELL_VISUAL_SCALE);
    group.visible = false;
    G.scene.add(group);
    slots.push({ kind: 'kettlebell', variant: 0, mesh: group, proj: makeInactiveProjectile('kettlebell', 0) });
  }
}

function claimSlot(kind: DriverProjectileKind): ProjectileSlot {
  if (kind === 'kettlebell') {
    for (let n = 0; n < KETTLEBELL_POOL_SIZE; n++) {
      const idx = TRASH_POOL_SIZE + ((kettlebellCursor + n) % KETTLEBELL_POOL_SIZE);
      const slot = slots[idx];
      if (!slot.proj.active) {
        kettlebellCursor = (kettlebellCursor + n + 1) % KETTLEBELL_POOL_SIZE;
        return slot;
      }
    }
    const fallback = slots[TRASH_POOL_SIZE + (kettlebellCursor % KETTLEBELL_POOL_SIZE)];
    kettlebellCursor = (kettlebellCursor + 1) % KETTLEBELL_POOL_SIZE;
    return fallback;
  }

  for (let n = 0; n < TRASH_POOL_SIZE; n++) {
    const idx = (trashCursor + n) % TRASH_POOL_SIZE;
    const slot = slots[idx];
    if (!slot.proj.active) {
      trashCursor = (idx + 1) % TRASH_POOL_SIZE;
      return slot;
    }
  }
  const fallback = slots[trashCursor % TRASH_POOL_SIZE];
  trashCursor = (trashCursor + 1) % TRASH_POOL_SIZE;
  return fallback;
}

function isCarOncoming(car: TrafficCar): boolean {
  const lanes = lanesOf(car);
  const facing = (car.changingLane && lanes[car.targetLaneIdx]) || lanes[car.laneIdx];
  return facing ? facing.direction === 'against' : car.heading > Math.PI / 2;
}

function spawnFromCar(car: TrafficCar, kind: DriverProjectileKind, oncoming: boolean): void {
  if (car.s == null) return;
  const root = car.model.root;
  root.updateMatrixWorld();
  _seatWorld.copy(car.model.driverSeat);
  root.localToWorld(_seatWorld);

  const at = G.roads.embed(car.s, car.lateralOffset);
  const bikePos = G.bikeRoot.position;
  const sideDot = (bikePos.x - _seatWorld.x) * at.rx + (bikePos.z - _seatWorld.z) * at.rz;
  const sideSign = sideDot >= 0 ? 1 : -1;

  const isKettlebell = kind === 'kettlebell';
  const dirX = isKettlebell
    ? at.rx * sideSign * 0.85 - at.fx * 0.52
    : at.rx * sideSign * 0.92 + (oncoming ? -at.fx : at.fx) * 0.35;
  const dirZ = isKettlebell
    ? at.rz * sideSign * 0.85 - at.fz * 0.52
    : at.rz * sideSign * 0.92 + (oncoming ? -at.fz : at.fz) * 0.35;

  const speedMps = car.speedKmh / 3.6;
  const carryScale = isKettlebell ? -0.55 : oncoming ? -0.35 : 0.35;
  const carryVx = at.fx * speedMps * carryScale;
  const carryVz = at.fz * speedMps * carryScale;
  const groundY = root.position.y;

  const slot = claimSlot(kind);
  const next = createDriverProjectile({
    kind,
    x: _seatWorld.x,
    y: Math.max(groundY + 0.5, _seatWorld.y),
    z: _seatWorld.z,
    groundY,
    dirX,
    dirZ,
    carryVx,
    carryVz,
    variant: slot.variant,
  });
  Object.assign(slot.proj, next);
  slot.mesh.position.set(slot.proj.x, slot.proj.y, slot.proj.z);
  slot.mesh.rotation.set(slot.proj.rotX, slot.proj.rotY, slot.proj.rotZ);
  slot.mesh.visible = true;

  if (isKettlebell) {
    pushEvent({
      kind: 'bad',
      key: 'kettlebell',
      value: 'ГИРЯ 15 КГ!',
      label: 'летит со встречки!',
      level: 3,
      long: true,
    });
  }
}

/** Прячет и деактивирует все брошенные предметы и очищает визор при старте нового заезда. */
export function resetDriverEvents(): void {
  for (const slot of slots) {
    slot.proj.active = false;
    slot.proj.ttl = 0;
    slot.proj.hitAwarded = false;
    slot.mesh.visible = false;
  }
  trashCursor = 0;
  kettlebellCursor = 0;
  clearTrashEffects();
}

/** Проверяет броски водителей трафика, шагает баллистику и столкновения с игроком. */
export function updateDriverEvents(dt: number, _now: number, playerHalfW: number): void {
  if (!G.started || G.ended) {
    clearTrashEffects();
    return;
  }
  if (G.paused || G.uiModal) return;

  // Шаг перекрытия визора и коротких случайных рывков руля от мусора.
  const disruption = stepTrashDisruption(trashDisruption, dt);
  applyVisorOpacity(disruption.visorOpacity);
  if (disruption.steerImpulse !== 0 && G.speed > 5) {
    const speedScale = clamp(G.speed / 40, 0.25, 1);
    const imp = disruption.steerImpulse;
    G.steerVisual = clamp(G.steerVisual + imp * 2.4 * dt, -1, 1);
    G.lateralVelocity += imp * 11.5 * speedScale * dt;
    const nextLat = G.laneOffset + imp * 1.45 * speedScale * dt;
    G.laneOffset =
      Number.isFinite(roadEdgeMin) && Number.isFinite(roadEdgeMax) && roadEdgeMax > roadEdgeMin + 0.1
        ? clamp(nextLat, roadEdgeMin + 0.05, roadEdgeMax - 0.05)
        : nextLat;
  }

  ensurePool();
  if (!poolReady) return;

  for (const car of G.trafficPool) {
    if (!car.active || car.s == null || car.motoCrash || isKnockedOver(car.oncoming)) continue;
    const aheadM = car.s - G.playerS;
    const oncoming = isCarOncoming(car);
    const action = rollRoadDriverAction(car.driver, {
      oncoming,
      aheadM,
      doorSpeedKmh: car.model.door ? car.speedKmh : undefined,
    });
    if (action === 'none') continue;
    say(car, action);
    if (action !== 'door') spawnFromCar(car, action, oncoming);
  }

  const bikePos = G.bikeRoot.position;
  for (const slot of slots) {
    const p = slot.proj;
    if (!p.active) continue;
    if (!stepDriverProjectile(p, dt)) {
      slot.mesh.visible = false;
      continue;
    }
    slot.mesh.position.set(p.x, p.y, p.z);
    slot.mesh.rotation.set(p.rotX, p.rotY, p.rotZ);

    if (G.ended) continue;
    const hit = classifyProjectileHit(p, {
      x: bikePos.x,
      z: bikePos.z,
      height: G.jumpState.height,
      speed: G.speed,
      playerHalfW,
      cooldown: G.accidentCooldown,
    });
    if (hit === 'crash') {
      p.hitAwarded = true;
      clearTrashEffects();
      spawnImpactParticles(bikePos);
      pushEvent({
        kind: 'bad',
        key: 'kettlebell',
        value: 'ГИРЯ 15 КГ!',
        label: 'прямое попадание',
        level: 3,
        long: true,
      });
      crashGame(G.speed);
      return;
    }
    if (hit === 'graze') {
      p.hitAwarded = true;
      p.vy = Math.max(p.vy, 3.2);
      p.vx = (p.x >= bikePos.x ? 1 : -1) * 4.5;
      G.jumpState.wobbleTimer = Math.max(G.jumpState.wobbleTimer || 0, 0.35);
      triggerTrashDisruption(trashDisruption, p.variant);
      layoutVisorDebris(trashDisruption.variant, trashDisruption.splatSeed);
      applyVisorOpacity(1);
      playSfx('scrape');
      pushEvent({
        kind: 'info',
        key: 'driver_trash',
        value: 'МУСОР ИЗ ОКНА!',
        label: 'залепило визор!',
        level: 1,
      });
    }
  }
}

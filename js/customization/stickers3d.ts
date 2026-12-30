/* =========================================================================
 * КАСТОМИЗАЦИЯ: 3D-НАКЛЕЙКИ НА КУЗОВЕ
 * -------------------------------------------------------------------------
 * Геометрия, материалы, кольцо выделения и синхронизация мешей наклеек.
 * ========================================================================= */
import * as THREE from 'three';
import type { StickerPlacement } from '../engine/save/schemas.js';
import { bikeChassisGroup } from '../models/motorcycle/index.js';
import { tankOf } from '../models/motorcycle/specs.js';
import { markBikePixels } from '../postfx/sceneBuffers.js';
import { makeStickerTexture } from './textures.js';

/** Наклейки на мотоцикле игрока. */
export let playerStickers: THREE.Group;

/** Общий размер наклейки: чуть меньше бака, чтобы читалась и не вылезала. */
function stickerSize(bikeId: string): number {
  const { len, h } = tankOf(bikeId);
  return Math.max(0.13, Math.min(0.26, Math.min(len * 0.3, h * 0.55)));
}

let stickerGeometry: THREE.PlaneGeometry | null = null;
function getStickerGeometry(): THREE.PlaneGeometry {
  if (!stickerGeometry) stickerGeometry = new THREE.PlaneGeometry(1, 1);
  return stickerGeometry;
}

const stickerMaterialCache = new Map<string, THREE.MeshBasicMaterial>();

function getStickerMaterial(stickerId: string): THREE.MeshBasicMaterial {
  let material = stickerMaterialCache.get(stickerId);
  if (!material) {
    material = new THREE.MeshBasicMaterial({
      map: makeStickerTexture(stickerId),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    stickerMaterialCache.set(stickerId, material);
  }
  return material;
}

const FLAT_NORMAL = new THREE.Vector3(0, 0, 1);
const _normal = new THREE.Vector3();

let stickerRingGeometry: THREE.RingGeometry | null = null;
let stickerRingMaterial: THREE.MeshBasicMaterial | null = null;

function ensureSelectionRing(mesh: THREE.Mesh): THREE.Object3D {
  let ring = mesh.getObjectByName('stickerSelection');
  if (ring) return ring;
  if (!stickerRingGeometry) stickerRingGeometry = new THREE.RingGeometry(0.43, 0.5, 40);
  if (!stickerRingMaterial) {
    stickerRingMaterial = new THREE.MeshBasicMaterial({
      color: 0x6fc3e8,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
  }
  ring = new THREE.Mesh(stickerRingGeometry, stickerRingMaterial);
  ring.name = 'stickerSelection';
  ring.position.z = 0.002;
  ring.renderOrder = 31;
  ring.userData.stickerUid = mesh.userData.stickerUid;
  mesh.add(ring);
  return ring;
}

function placeSticker(mesh: THREE.Mesh, p: StickerPlacement, bikeId: string, selected: boolean): void {
  _normal.set(p.nx, p.ny, p.nz);
  if (_normal.lengthSq() < 1e-6) _normal.set(1, 0, 0);
  _normal.normalize();
  const size = stickerSize(bikeId) * (selected ? 1.12 : 1);
  mesh.position.set(p.x, p.y, p.z).addScaledVector(_normal, 0.004);
  mesh.quaternion.setFromUnitVectors(FLAT_NORMAL, _normal);
  mesh.scale.set(size, size, 1);
  ensureSelectionRing(mesh).visible = selected;
}

/** Приводит группу к списку наклеек: меши переиспользуются по uid. */
export function syncStickerGroup(
  group: THREE.Group,
  placements: readonly StickerPlacement[],
  bikeId: string,
  selectedUid: string | null = null
): void {
  const spare = new Map<string, THREE.Mesh>();
  for (const child of group.children) if (child instanceof THREE.Mesh) spare.set(child.userData.stickerUid, child);
  for (const p of placements) {
    const material = getStickerMaterial(p.id);
    let mesh = spare.get(p.uid);
    if (!mesh) {
      mesh = new THREE.Mesh(getStickerGeometry(), material);
      mesh.userData.stickerUid = p.uid;
      mesh.renderOrder = 30;
      if (group === playerStickers) {
        mesh.layers.set(1);
        markBikePixels(mesh);
      }
      group.add(mesh);
    }
    spare.delete(p.uid);
    mesh.material = material;
    placeSticker(mesh, p, bikeId, p.uid === selectedUid);
  }
  for (const mesh of spare.values()) group.remove(mesh);
  group.visible = placements.length > 0;
}

export function initPlayerStickers(): void {
  playerStickers = new THREE.Group();
  playerStickers.name = 'bikeStickers';
  bikeChassisGroup.add(playerStickers);
}

export function showPlayerStickers(visible: boolean): void {
  playerStickers.visible = visible && playerStickers.children.length > 0;
}

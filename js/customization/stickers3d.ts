/* =========================================================================
 * КАСТОМИЗАЦИЯ: 3D-НАКЛЕЙКИ НА КУЗОВЕ
 * -------------------------------------------------------------------------
 * Геометрия, материалы, кольцо выделения и синхронизация мешей наклеек.
 * ========================================================================= */
import * as THREE from 'three';
import { BIKE_SPECS } from '../models/motorcycle/specs.js';
import { numberOr, type StickerPlacement } from './catalog.js';
import { makeStickerTexture } from './textures.js';
import { bikeChassisGroup } from '../models/motorcycle/index.js';

export let bikeStickerGroup: THREE.Group | undefined;

/** Общий размер наклейки: чуть меньше бака, чтобы читалась и не вылезала. */
function stickerSize(bikeId: string): number {
  const spec = (BIKE_SPECS as Record<string, { tank?: { len?: number; h?: number } }>)[bikeId] || null;
  const tank = spec?.tank || {};
  const len = numberOr(tank.len, 0.72);
  const h = numberOr(tank.h, 0.36);
  return Math.max(0.13, Math.min(0.26, Math.min(len * 0.3, h * 0.55)));
}

let stickerGeometry: THREE.PlaneGeometry | null = null;
function getStickerGeometry(): THREE.PlaneGeometry {
  if (!stickerGeometry) stickerGeometry = new THREE.PlaneGeometry(1, 1);
  return stickerGeometry;
}

const stickerMaterialCache = new Map<string, THREE.MeshBasicMaterial>();

function getStickerMaterial(stickerId: string): THREE.MeshBasicMaterial | null {
  if (!stickerId || stickerId === 'none') return null;
  if (!stickerMaterialCache.has(stickerId)) {
    stickerMaterialCache.set(
      stickerId,
      new THREE.MeshBasicMaterial({
        map: makeStickerTexture(stickerId),
        transparent: true,
        depthWrite: false,
        depthTest: true,
        toneMapped: false,
        side: THREE.FrontSide,
      })
    );
  }
  return stickerMaterialCache.get(stickerId) || null;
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

function stickerMeshMap(group: THREE.Group): Map<string, THREE.Mesh> {
  const cached = group.userData.meshes;
  if (cached instanceof Map) return cached;
  const map = new Map<string, THREE.Mesh>();
  for (const child of group.children) {
    const uid = child?.userData?.stickerUid;
    if (typeof uid === 'string' && child instanceof THREE.Mesh) map.set(uid, child);
  }
  group.userData.meshes = map;
  return map;
}

function applyStickerTransform(
  mesh: THREE.Mesh | null | undefined,
  placement: StickerPlacement | null | undefined,
  bikeId: string,
  selected: boolean
): void {
  if (!mesh || !placement) return;
  _normal.set(numberOr(placement.nx, 1), numberOr(placement.ny, 0), numberOr(placement.nz, 0));
  if (_normal.lengthSq() < 1e-6) _normal.set(1, 0, 0);
  _normal.normalize();
  const size = stickerSize(bikeId) * (selected ? 1.12 : 1);
  mesh.position.set(
    numberOr(placement.x, 0) + _normal.x * 0.004,
    numberOr(placement.y, 0) + _normal.y * 0.004,
    numberOr(placement.z, 0) + _normal.z * 0.004
  );
  mesh.quaternion.setFromUnitVectors(FLAT_NORMAL, _normal);
  mesh.scale.set(size, size, 1);
  mesh.visible = true;
  ensureSelectionRing(mesh).visible = Boolean(selected);
}

/** Приводит группу плоскостей к списку наклеек (меши переиспользуются по uid). */
export function syncStickerGroup(
  group: THREE.Group | null | undefined,
  placements: readonly StickerPlacement[] | null | undefined,
  bikeId: string,
  selectedUid: string | null = null
): void {
  if (!group) return;
  const list = Array.isArray(placements) ? placements : [];
  const byUid = new Map<string, StickerPlacement>();
  for (const item of list) {
    if (item && typeof item.uid === 'string' && item.uid) byUid.set(item.uid, item);
  }
  const meshes = stickerMeshMap(group);
  for (const [uid, mesh] of Array.from(meshes.entries())) {
    if (byUid.has(uid)) continue;
    group.remove(mesh);
    meshes.delete(uid);
  }
  for (const placement of list) {
    const material = getStickerMaterial(placement.id);
    if (!material) continue;
    let mesh = meshes.get(placement.uid);
    if (!mesh) {
      mesh = new THREE.Mesh(getStickerGeometry(), material);
      mesh.name = `bikeSticker-${placement.uid}`;
      mesh.userData.stickerUid = placement.uid;
      group.add(mesh);
      meshes.set(placement.uid, mesh);
    }
    if (mesh.material !== material) mesh.material = material;
    mesh.renderOrder = 30;
    applyStickerTransform(mesh, placement, bikeId, placement.uid === selectedUid);
  }
  group.userData.placements = list.map((item) => ({ ...item }));
  group.userData.placementCount = list.length;
  group.userData.stickerId = list.length ? list[list.length - 1].id : 'none';
  group.visible = list.length > 0;
}

function createBikeStickerGroup(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'bikeStickers';
  group.userData = { stickerId: 'none', placementCount: 0, meshes: new Map() };
  return group;
}

export function ensurePlayerStickerGroup(): THREE.Group | null {
  if (bikeStickerGroup) return bikeStickerGroup;
  if (!bikeChassisGroup) return null;
  bikeStickerGroup = createBikeStickerGroup();
  bikeChassisGroup.add(bikeStickerGroup);
  return bikeStickerGroup;
}

export function updateBikeStickerVisibility(visible: boolean): void {
  const group = bikeStickerGroup;
  if (!group) return;
  group.visible = Boolean(visible) && (group.userData.placementCount || 0) > 0;
}

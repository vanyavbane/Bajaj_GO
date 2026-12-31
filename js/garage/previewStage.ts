/* =========================================================================
 * ГАРАЖ: 3D-СЦЕНА ПРЕВЬЮ, КЛОН ТЕХНИКИ, НАКЛЕЙКИ И КАДРИРОВАНИЕ КАМЕРЫ
 * -------------------------------------------------------------------------
 * Чистая 3D-обвязка витрины для js/shopPreview.ts.
 * ========================================================================= */
import * as THREE from 'three';
import { dressPlayerVehicle } from '../bike.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { moveBikeSticker, selectedStickerUid } from '../customization/stickerEdit.js';
import { isQuteBody, isYuraType } from '../engine/ride/vehicle.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import type { BikeStats } from '../game-state.d.ts';
import { bikeChassisGroup, bikeThirdPersonRider, showThirdPersonBike } from '../models/motorcycle/index.js';
import { playerTireMat, playerTreadMat } from '../models/playerMaterials.js';
import { quteExteriorGroup, yuraTuningGroup } from '../models/qute.js';
import { G } from '../state.js';
import { createGarageEnvironment } from './index.js';

export interface PreviewBounds {
  x: number;
  y: number;
  z: number;
  maxDim: number;
}

/** Максимальная дистанция камеры от центра, чтобы не вылететь за стены 12×12 м и декор гаража. */
const MAX_GARAGE_CAM_DIST = 5.1;
const BASE_PREVIEW_FOV = 34;
const MAX_PREVIEW_FOV = 54;

export function createPreviewScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080c12);
  const camera = new THREE.PerspectiveCamera(34, 4 / 3, 0.1, 200);
  // Превью-свет поверх встроенного света комнаты: байк ярко читается и отбрасывает тени.
  const key = new THREE.DirectionalLight(0xffffff, 1.35);
  key.position.set(3.2, 5.4, 2.8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -2.6;
  key.shadow.camera.right = 2.6;
  key.shadow.camera.top = 2.6;
  key.shadow.camera.bottom = -2.6;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 12;
  key.shadow.bias = -0.0004;
  const fill = new THREE.DirectionalLight(0x8fb9dd, 0.55);
  fill.position.set(-3.6, 2.2, 1.6);
  const rim = new THREE.DirectionalLight(0x6fc3e8, 0.85);
  rim.position.set(-1.4, 2.8, -3.8);
  scene.add(new THREE.HemisphereLight(0xd6e9ff, 0x0a1016, 0.5), key, fill, rim);
  const room = createGarageEnvironment();
  scene.add(room); // вне stage: rebuild() делает stage.clear() и не трогает окружение
  const stage = new THREE.Group();
  scene.add(stage);
  return {
    scene,
    camera,
    stage,
    room,
    tank: new THREE.MeshStandardMaterial({ color: 0xcbd0d6, roughness: 0.25, metalness: 0.55, envMapIntensity: 1.2 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xd9363e, roughness: 0.32, metalness: 0.35 }),
    tire: (playerTireMat || G.M.rubber).clone(),
    tread: (playerTreadMat || G.M.rubberDark).clone(),
    headlight: G.M.headlightMat.clone(),
    /** Живая краска байка с подменой на материалы витрины: одна копия на всё время. */
    repainted: new Map<THREE.Material, THREE.MeshStandardMaterial | null>(),
  };
}

export type PreviewScene = ReturnType<typeof createPreviewScene>;

/** Копия техники из каталога: на миг переодеваем модель игрока и снимаем с неё слепок. */
export function cloneVehicleForPreview(bike: BikeStats): THREE.Object3D {
  dressPlayerVehicle(bike);
  showThirdPersonBike(true);
  const source = isWalkerBike(bike)
    ? bikeThirdPersonRider
    : isQuteBody(bike.vType)
      ? quteExteriorGroup
      : bikeChassisGroup;
  yuraTuningGroup.visible = isYuraType(bike.vType);
  const root = source.clone(true);
  // Вернуть модель игрока: видимость решает камера, как после смены техники.
  syncVehicleAndCameraVisibility(!G.started || G.ended);
  root.visible = true;
  root.traverse((obj) => obj.layers.set(0));
  return root;
}

export function isVisibleInPreview(obj: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let cur: THREE.Object3D | null = obj; cur; cur = cur.parent) {
    if (cur.visible === false) return false;
    if (cur === root) return true;
  }
  return true;
}

export function placeStickerAtHit(hit: THREE.Intersection<THREE.Mesh>, stickerGroup: THREE.Group): void {
  const uid = selectedStickerUid();
  if (!uid || !hit.face || !stickerGroup.parent) return;
  const parent = stickerGroup.parent;
  parent.updateWorldMatrix(true, false);
  hit.object.updateWorldMatrix(true, false);
  const local = parent.worldToLocal(hit.point.clone());
  const normal = hit.face.normal
    .clone()
    .applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld))
    .normalize();
  const parentQuat = new THREE.Quaternion();
  parent.getWorldQuaternion(parentQuat);
  normal.applyQuaternion(parentQuat.invert()).normalize();
  moveBikeSticker(uid, local, normal);
}

/** Сколько пикселей слева от контейнера `#shop-preview` перекрыто боковой панелью гаража (0 в стеке/магазине). */
export function measureLeftOverlayInset(container: HTMLElement): number {
  const grid = container.closest('.garage-grid');
  const panel = grid?.querySelector<HTMLElement>('.garage-panel');
  if (!panel) return 0;
  const cRect = container.getBoundingClientRect();
  const pRect = panel.getBoundingClientRect();
  if (cRect.width < 8 || cRect.height < 8) return 0;
  // В портрете панель лежит под сценой (vertical stack) — там горизонтального перекрытия нет.
  const overlapY = Math.min(cRect.bottom, pRect.bottom) - Math.max(cRect.top, pRect.top);
  if (overlapY < cRect.height * 0.5) return 0;
  const inset = Math.max(0, Math.round(pRect.right - cRect.left));
  return inset < cRect.width * 0.72 ? inset : 0;
}

/** Подстраивает дистанцию, FOV и сдвиг кадра под текущий размер окна, аспект и боковую панель. */
export function framePreviewCamera(
  view: PreviewScene,
  bounds: PreviewBounds | null,
  w: number,
  h: number,
  insetLeft: number
): void {
  if (!bounds || w < 8 || h < 8) return;
  const freeW = Math.max(64, w - insetLeft);
  const effAspect = freeW / h;
  const halfH = bounds.y * 0.5;
  const radXZ = Math.hypot(bounds.x, bounds.z) * 0.5;
  const baseTan = Math.tan((BASE_PREVIEW_FOV * Math.PI) / 360);

  const distV = (halfH * 1.65) / baseTan;
  const distH = (radXZ * 1.32) / (baseTan * effAspect);
  const wantDist = Math.max(distV, distH, bounds.maxDim * 1.45 + 0.9);

  let dist = wantDist;
  let fov = BASE_PREVIEW_FOV;
  if (dist > MAX_GARAGE_CAM_DIST) {
    dist = MAX_GARAGE_CAM_DIST;
    const reqTan = Math.max((halfH * 1.65) / dist, (radXZ * 1.32) / (dist * effAspect));
    fov = Math.min(MAX_PREVIEW_FOV, Math.max(BASE_PREVIEW_FOV, (Math.atan(reqTan) * 360) / Math.PI));
  }

  // Направление камеры 3/4 чуть сверху; высота ограничена, чтобы не упираться в потолок (3.2 м).
  const dirLen = Math.hypot(0.62, 0.34, 0.82);
  const camY = Math.min(2.55, Math.max(bounds.y * 0.85, bounds.y * 0.42 + (dist * 0.34) / dirLen));
  view.camera.position.set((dist * 0.62) / dirLen, camY, (dist * 0.82) / dirLen);
  view.camera.lookAt(0, bounds.y * 0.44, 0);
  view.camera.fov = fov;
  view.camera.aspect = w / h;
  if (insetLeft > 4) {
    // Смещаем центр проекции в середину свободной области справа от боковой панели.
    view.camera.setViewOffset(w, h, -insetLeft * 0.5, 0, w, h);
  } else {
    view.camera.clearViewOffset();
  }
  view.camera.updateProjectionMatrix();
}

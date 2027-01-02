import * as THREE from 'three';
import { getBikeTuningRecord, selectedBike } from './catalog.js';
import { bikeCatalog } from './catalogData.js';
import { headlightOption, tireOption } from './customization/catalog.js';
import {
  cancelStickerEdit,
  isStickerEditing,
  selectBikeSticker,
  selectedStickerUid,
  setPreviewStickerGroup,
  showStickers,
} from './customization/stickerEdit.js';
import { canCustomizeBike, getBikeCustomization } from './customization/store.js';
import { getTreadTexture } from './customization/textures.js';
import { bikePaint } from './engine/ride/vehicle.js';
import type { BikeCustomization } from './engine/save/schemas.js';
import { refreshGarageBillboard, updateGarageVisibility } from './garage/index.js';
import {
  cloneVehicleForPreview,
  createPreviewScene,
  framePreviewCamera,
  isVisibleInPreview,
  measureLeftOverlayInset,
  type PreviewBounds,
  type PreviewScene,
  placeStickerAtHit,
} from './garage/previewStage.js';
import type { BikeStats } from './game-state.d.ts';
import { accentMat, playerTireMat, playerTreadMat, tankMat } from './models/playerMaterials.js';
import { repaint, syncLivePaints } from './render/livePaint.js';
import { G } from './state.js';
import { onLifecycle } from './lifecycle.js';

export let shopPreviewActive = false;

/* Витрина магазина: отдельная мини-сцена на своём WebGLRenderer, создаётся при первом открытии. */
let builtKey = '';
let renderer: THREE.WebGLRenderer | null = null;
let ps: PreviewScene | null = null;
let previewRoot: THREE.Object3D | null = null;
/** Мотоцикл на витрине. Живёт отдельно от выбранного для заезда. */
export let previewBikeId: string | null = null;

export function setPreviewBike(id: string): void {
  previewBikeId = id;
}

let previewStickerGroup: THREE.Group | null = null;
let previewBounds: PreviewBounds | null = null;
let lastTime = 0;
let sizeW = 0;
let sizeH = 0;
let lastInsetLeft = -1;
let dragging = false;
let dragPointerId: number | null = null;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function pointerNdc(event: PointerEvent): boolean {
  const rect = renderer?.domElement.getBoundingClientRect();
  if (!rect || rect.width < 1 || rect.height < 1) return false;
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  return true;
}

function pickBody(): THREE.Intersection<THREE.Mesh> | null {
  if (!previewRoot || !ps) return null;
  raycaster.setFromCamera(pointer, ps.camera);
  for (const hit of raycaster.intersectObject(previewRoot, true)) {
    if (
      hit.object instanceof THREE.Mesh &&
      hit.face &&
      isVisibleInPreview(hit.object, previewRoot) &&
      !hit.object.userData?.stickerUid
    ) {
      return hit as THREE.Intersection<THREE.Mesh>;
    }
  }
  return null;
}

function startDrag(event: PointerEvent): void {
  dragging = true;
  dragPointerId = event.pointerId;
  try {
    renderer?.domElement.setPointerCapture(event.pointerId);
  } catch {
    /* не критично */
  }
  event.preventDefault();
}

function onPointerDown(event: PointerEvent): void {
  if (!shopPreviewActive || !previewStickerGroup || !previewRoot || !ps) return;
  if ((event.button !== 0 && event.pointerType === 'mouse') || !isStickerEditing() || !pointerNdc(event)) return;
  raycaster.setFromCamera(pointer, ps.camera);
  for (const hit of raycaster.intersectObject(previewStickerGroup, true)) {
    const uid = isVisibleInPreview(hit.object, previewRoot) ? hit.object.userData?.stickerUid : null;
    if (typeof uid === 'string' && uid) {
      selectBikeSticker(uid);
      startDrag(event);
      return;
    }
  }
  if (!selectedStickerUid()) return;
  const hit = pickBody();
  if (hit) {
    placeStickerAtHit(hit, previewStickerGroup);
    startDrag(event);
  }
}

function onPointerMove(event: PointerEvent): void {
  if (!dragging || event.pointerId !== dragPointerId || !previewStickerGroup || !pointerNdc(event)) return;
  const hit = pickBody();
  if (hit) placeStickerAtHit(hit, previewStickerGroup);
  event.preventDefault();
}

function onPointerUp(event: PointerEvent): void {
  if (!dragging || event.pointerId !== dragPointerId) return;
  dragging = false;
  dragPointerId = null;
  try {
    renderer?.domElement.releasePointerCapture(event.pointerId);
  } catch {
    /* уже отпущен */
  }
}

function ensureRenderer(): THREE.WebGLRenderer | null {
  if (renderer) return renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const canvas = renderer.domElement;
    canvas.style.touchAction = 'pan-y';
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
  } catch {
    renderer = null;
  }
  return renderer;
}

function rebuild(bike: BikeStats, color: number, cfg: Readonly<BikeCustomization>): void {
  const view = (ps ??= createPreviewScene());
  const root = cloneVehicleForPreview(bike);
  const customizable = canCustomizeBike(bike);

  view.tank.color.setHex(color);
  view.accent.color.setHex(bike.accent);
  if (customizable) {
    const tread = getTreadTexture(tireOption(cfg.tires).tread);
    const hl = headlightOption(cfg.headlight);
    view.headlight.color.setHex(hl.color);
    view.headlight.emissive.setHex(hl.emissive);
    view.tire.map = tread;
    view.tire.needsUpdate = true;
    view.tread.map = tread;
    view.tread.needsUpdate = true;
  }

  const swap = new Map<THREE.Material, THREE.MeshStandardMaterial>([
    [tankMat, view.tank],
    [accentMat, view.accent],
    [playerTireMat, view.tire],
    [playerTreadMat, view.tread],
    [G.M.headlightMat, view.headlight],
  ]);
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !Array.isArray(obj.material)) {
      const own = obj.material;
      let next = swap.get(own) ?? view.repainted.get(own);
      if (next === undefined) view.repainted.set(own, (next = repaint(own, swap)));
      if (next) obj.material = next;
    }
  });

  const stickers = customizable ? root.getObjectByName('bikeStickers') : null;
  previewStickerGroup = stickers instanceof THREE.Group ? stickers : null;
  setPreviewStickerGroup(previewStickerGroup, bike.id);

  // Модель байка ориентирована вдоль Z (frontZ/tankBackZ), а центральная чёрная
  // полоса пола гаража идёт вдоль X — разворачиваем байк на 90°, чтобы он стоял
  // строго вдоль полосы, колёсами по её краям.
  root.rotation.y = Math.PI / 2;
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  // байк стоит ровно на центральной тёмной полосе пола гаража (верх секции — y = 0.024)
  root.position.set(root.position.x - center.x, root.position.y - box.min.y + 0.024, root.position.z - center.z);

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.castShadow = true;
  });

  view.stage.clear();
  previewRoot = root;
  view.stage.add(root);
  view.stage.rotation.y = 0;

  previewBounds = { x: size.x, y: size.y, z: size.z, maxDim: Math.max(size.x, size.z, size.y) };
  sizeW = 0;
  sizeH = 0;
  lastInsetLeft = -1;
  framePreviewCamera(view, previewBounds, 400, 300, 0);
}

export function openShopPreview(bikeId: string): void {
  const bike = bikeCatalog.find((b) => b.id === bikeId) || selectedBike();
  const customization = getBikeCustomization(bike.id);
  const color = bikePaint(bike, customization);
  const installed = Object.entries(getBikeTuningRecord(bike.id).installed)
    .filter(([, count]) => count > 0)
    .map(([id, count]) => `${id}=${count}`)
    .sort()
    .join(',');
  const key = `${bike.id}:${color}:${customization.headlight}:${customization.tires}:${installed}`;
  shopPreviewActive = true;
  previewBikeId = bike.id;
  ps ??= createPreviewScene();
  refreshGarageBillboard(); // свежая реклама при каждом заходе в гараж
  if (key !== builtKey) {
    builtKey = key;
    rebuild(bike, color, customization);
  } else showStickers(bike.id);
}

function closeShopPreview(): void {
  cancelStickerEdit();
  shopPreviewActive = false;
  previewBikeId = null;
  setPreviewStickerGroup(null, G.selectedBikeId);
  previewStickerGroup = null;
  previewRoot = null;
  previewBounds = null;
  ps?.stage.clear();
  dragging = false;
  dragPointerId = null;
  builtKey = '';
  lastTime = 0;
  sizeW = 0;
  sizeH = 0;
  lastInsetLeft = -1;
  renderer?.domElement.parentElement?.removeChild(renderer.domElement);
}

onLifecycle('enterMenu', closeShopPreview, 'shopPreview:menu');
onLifecycle('beforeRunStart', closeShopPreview, 'shopPreview:run');

export function renderShopPreview(now: number): void {
  if (!shopPreviewActive) return;
  const container = document.getElementById('shop-preview');
  if (!container) return;
  const w = Math.floor(container.clientWidth);
  const h = Math.floor(container.clientHeight);
  const pr = w >= 8 && h >= 8 ? ensureRenderer() : null;
  if (!pr || !ps) return;
  if (document.hidden) {
    lastTime = 0;
    return;
  }
  if (pr.domElement.parentElement !== container) container.appendChild(pr.domElement);
  const touch = isStickerEditing() ? 'none' : 'pan-y';
  if (pr.domElement.style.touchAction !== touch) pr.domElement.style.touchAction = touch;
  const insetLeft = measureLeftOverlayInset(container);
  if (w !== sizeW || h !== sizeH || insetLeft !== lastInsetLeft) {
    sizeW = w;
    sizeH = h;
    lastInsetLeft = insetLeft;
    pr.setSize(w, h, false);
    framePreviewCamera(ps, previewBounds, w, h, insetLeft);
  }
  const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0;
  lastTime = now;
  if (!dragging) ps.stage.rotation.y += dt * 0.35;
  ps.stage.updateMatrixWorld();
  // камера неподвижна: вращаем комнату вместе с байком синхронно
  ps.room.rotation.y = ps.stage.rotation.y;
  ps.room.updateMatrixWorld();
  // скрываем декор, который встал между камерой и байтом при этом повороте
  updateGarageVisibility(ps.room, ps.room.rotation.y, ps.camera.position);
  syncLivePaints();
  pr.render(ps.scene, ps.camera);
}

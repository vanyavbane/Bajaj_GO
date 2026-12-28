import * as THREE from 'three';
import { dressPlayerVehicle } from './bike.js';
import { syncVehicleAndCameraVisibility } from './camera/follow.js';
import { getBikeTuningRecord, selectedBike } from './catalog.js';
import { bikeCatalog } from './catalogData.js';
import { headlightOption, tireOption } from './customization/catalog.js';
import {
  cancelStickerEdit,
  isStickerEditing,
  moveBikeSticker,
  selectBikeSticker,
  selectedStickerUid,
  setPreviewStickerGroup,
  showStickers,
} from './customization/stickerEdit.js';
import { canCustomizeBike, getBikeCustomization } from './customization/store.js';
import { getTreadTexture } from './customization/textures.js';
import { bikePaint, isQuteBody, isYuraType } from './engine/ride/vehicle.js';
import { isWalkerBike } from './engine/ride/walker.js';
import type { BikeCustomization } from './engine/save/schemas.js';
import { attachGarageBillboard, refreshGarageBillboard } from './garage/billboard.js';
import { populateGarageProps } from './garage/props.js';
import { createGarageRoom } from './garage/room.js';
import type { BikeStats } from './game-state.d.ts';
import { bikeChassisGroup, bikeThirdPersonRider, showThirdPersonBike } from './models/motorcycle/index.js';
import { accentMat, playerTireMat, playerTreadMat, tankMat } from './models/playerMaterials.js';
import { quteExteriorGroup, yuraTuningGroup } from './models/qute.js';
import { repaint } from './render/livePaint.js';
import { G } from './state.js';

export let shopPreviewActive = false;

/** Объект декора, который можно скрыть, если он перекрывает байку (см. updateGarageVisibility). */
interface DecorOccluder {
  obj: THREE.Object3D;
  /** Центр описательной сферы в локальных координатах комнаты (комната стоит в центре без поворота). */
  center: THREE.Vector3;
  radius: number;
  hidden: boolean;
}

/** Временные векторы расчёта видимости (без аллокаций на кадр). */
const segA = new THREE.Vector3();
const segB = new THREE.Vector3();
const segAB = new THREE.Vector3();

function createPreviewScene() {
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
  const room = createGarageRoom();
  // Дети комнаты после базовой коробки (пол/стены/потолок/проводка/светильники) — это декор:
  // именно он может перекрыть байку при вращении камеры, поэтому считаем его сферы отдельно.
  const shellCount = room.children.length;
  populateGarageProps(room);
  attachGarageBillboard(room);
  room.updateMatrixWorld(true);
  const decor: DecorOccluder[] = [];
  for (let i = shellCount; i < room.children.length; i += 1) {
    room.children[i].traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const box = new THREE.Box3().setFromObject(obj);
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        decor.push({ obj, center: sphere.center.clone(), radius: sphere.radius, hidden: false });
      }
    });
  }
  scene.add(room); // вне stage: rebuild() делает stage.clear() и не трогает окружение
  // Сферы декора вращаются вместе с комнатой: храним их на room.userData,
  // чтобы updateGarageVisibility() читала актуальный список каждый кадр.
  room.userData.__decor = decor;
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
type PreviewScene = ReturnType<typeof createPreviewScene>;

/**
 * Скрывает декорации, попавшие на отрезок камера→байк, и показывает остальное.
 * Комната вращается вместе со сценой вокруг Y, поэтому при повороте любой предмет
 * может встать между камерой и байтом — такой предмет скрывается, чтобы байк
 * никогда не перекрывался мебелью на витрине (в т.ч. на узких экранах).
 * Проверка по сферам охвата: ближайшая точка отрезка A→B к центру сферы предмета;
 * если луч проходит ближе к центру, чем радиус + отступ, предмет считается перекрытым.
 * Вызывается каждый кадр рендера гаража.
 * @param room - корень 3D-гаража (матрица уже актуализирована через updateMatrixWorld).
 * @param rotationY - текущий поворот комнаты вокруг Y (радианы).
 * @param cameraPos - позиция камеры в мировых координатах.
 */
function updateGarageVisibility(room: THREE.Group, rotationY: number, cameraPos: THREE.Vector3): void {
  const decor = room.userData.__decor as DecorOccluder[] | undefined;
  if (!decor || decor.length === 0) return;
  // байк зафиксирован у начала координат и вращается вокруг своей оси:
  // цель отрезка — его геометрический центр (высота ~0.55 м над полом)
  segA.set(0, 0.55, 0);
  segB.copy(cameraPos);
  segAB.subVectors(segA, segB);
  const segLenSq = segAB.lengthSq() || 1;
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  for (const d of decor) {
    // центр описательной сферы в мировых координатах (комната вращается только вокруг Y)
    const wx = d.center.x * cos + d.center.z * sin;
    const wz = -d.center.x * sin + d.center.z * cos;
    // параметр t ближайшей точки отрезка B→A к центру сферы, зажат в [0, 1]
    const t = Math.max(
      0,
      Math.min(1, ((wx - segB.x) * segAB.x + (d.center.y - segB.y) * segAB.y + (wz - segB.z) * segAB.z) / segLenSq)
    );
    const dx = wx - (segB.x + segAB.x * t);
    const dy = d.center.y - (segB.y + segAB.y * t);
    const dz = wz - (segB.z + segAB.z * t);
    // отступ учитывает «толщину» луча: край предмета тоже считается перекрытием
    const margin = d.radius + 0.15;
    const occluding = dx * dx + dy * dy + dz * dz <= margin * margin;
    if (occluding !== d.hidden) {
      d.hidden = occluding;
      d.obj.visible = !occluding;
    }
  }
}

/** Копия техники из каталога: на миг переодеваем модель игрока и снимаем с неё слепок. */
function cloneVehicle(bike: BikeStats): THREE.Object3D {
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

function isVisibleInPreview(obj: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let cur: THREE.Object3D | null = obj; cur; cur = cur.parent) {
    if (cur.visible === false) return false;
    if (cur === root) return true;
  }
  return true;
}

function placeStickerAtHit(hit: THREE.Intersection<THREE.Mesh>, stickerGroup: THREE.Group): void {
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
let lastTime = 0;
let sizeW = 0;
let sizeH = 0;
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
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
  const root = cloneVehicle(bike);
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

  const maxDim = Math.max(size.x, size.z, size.y);
  const dist = maxDim * 1.5 + 1.1;
  view.camera.position.set(dist * 0.62, size.y * 0.9 + maxDim * 0.26, dist * 0.82);
  view.camera.lookAt(0, size.y * 0.42, 0);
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

export function closeShopPreview(): void {
  cancelStickerEdit();
  shopPreviewActive = false;
  previewBikeId = null;
  setPreviewStickerGroup(null, G.selectedBikeId);
  previewStickerGroup = null;
  previewRoot = null;
  ps?.stage.clear();
  dragging = false;
  dragPointerId = null;
  builtKey = '';
  lastTime = 0;
  renderer?.domElement.parentElement?.removeChild(renderer.domElement);
}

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
  if (w !== sizeW || h !== sizeH) {
    sizeW = w;
    sizeH = h;
    pr.setSize(w, h, false);
    ps.camera.aspect = w / h;
    ps.camera.updateProjectionMatrix();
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
  pr.render(ps.scene, ps.camera);
}

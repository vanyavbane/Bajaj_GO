import * as THREE from 'three';
import {
  cancelStickerEdit,
  getSelectedStickerUid,
  getStickerPlacements,
  getTreadTexture,
  headlightOption,
  isStickerEditing,
  moveBikeSticker,
  selectBikeSticker,
  syncStickerGroup,
  tireOption,
} from './customization/index.js';
import { bikePaint } from './engine/ride/vehicle.js';
import { isWalkerBike } from './engine/ride/walker.js';
import type { BikeCustomization, BikeStats } from './game-state.d.ts';
import { G } from './state.js';
import { bikeCatalog, customColors, selectedBike } from './catalog.js';
import { getBikeCustomization } from './customization/store.js';
import { accentMat, applyBikeVariant, bikeParts, playerTireMat, playerTreadMat, tankMat } from './bike.js';
import {
  bikeChassisGroup,
  bikeThirdPersonBody,
  bikeThirdPersonRider,
  bikeThirdPersonVariants,
  bikeVariantGroups,
  bikeVersionGroups,
  bikeWheelStyles,
  frontWheelGroup,
  rearWheelGroup,
} from './models/motorcycle/index.js';
import { quteExteriorGroup, yuraTuningGroup } from './models/qute.js';

export let shopPreviewActive: boolean | undefined;

export let shopPreviewStickerGroup: THREE.Group | null | undefined;

type NodePath = number[];

const TUNING_PART_NAMES = [
  'tuneUpgradedBrakesGroup',
  'tuneZeroFilterGroup',
  'tuneCarbReplaceGroup',
  'tuneCarbScrewMesh',
  'tuneIridiumPlugGroup',
  'tuneSprocketMesh',
  'tuneChainGuard',
  'tuneBikeWindshieldExt',
] as const;

function pathFrom(root: THREE.Object3D | null | undefined, node: THREE.Object3D | null | undefined): NodePath | null {
  if (!root || !node) return null;
  const path: NodePath = [];
  for (let cur: THREE.Object3D | null = node; cur && cur !== root; cur = cur.parent) {
    if (!cur.parent) return null;
    const idx = cur.parent.children.indexOf(cur);
    if (idx < 0) return null;
    path.unshift(idx);
  }
  return path;
}

function nodeAt(root: THREE.Object3D, path: NodePath | null): THREE.Object3D | null {
  if (!path) return null;
  let node: THREE.Object3D | undefined = root;
  for (const idx of path) if (!(node = node?.children[idx])) return null;
  return node;
}

function setNodeVisible(root: THREE.Object3D, path: NodePath | null, visible: boolean): void {
  const node = nodeAt(root, path);
  if (node) node.visible = visible;
}

function buildVehiclePaths() {
  const chassis = bikeChassisGroup;
  const versions: Record<string, { nodes: (NodePath | null)[]; style: string | null }> = {};
  for (const [id, data] of Object.entries(
    (bikeVersionGroups || {}) as Record<
      string,
      { chassis?: THREE.Object3D; tp?: THREE.Object3D; fender?: THREE.Object3D; style?: string }
    >
  )) {
    versions[id] = {
      nodes: [pathFrom(chassis, data.chassis), pathFrom(chassis, data.tp), pathFrom(chassis, data.fender)],
      style: data.style ?? null,
    };
  }
  const wheels: Record<string, (NodePath | null)[]> = {};
  for (const [style, pair] of Object.entries(
    (bikeWheelStyles || {}) as Record<string, { front?: THREE.Object3D; rear?: THREE.Object3D }>
  )) {
    wheels[style] = [pathFrom(chassis, pair.front), pathFrom(chassis, pair.rear)];
  }
  const parts = bikeParts;
  const variants = (bikeVariantGroups || {}) as Record<string, THREE.Object3D | undefined>;
  const tpVariants = (bikeThirdPersonVariants || {}) as Record<string, THREE.Object3D | undefined>;
  const quteRoot = quteExteriorGroup;
  return {
    rider: pathFrom(chassis, bikeThirdPersonRider),
    frontWheel: pathFrom(chassis, frontWheelGroup),
    versions,
    wheels,
    tuning: TUNING_PART_NAMES.map((name) => pathFrom(chassis, parts[name])).filter((p): p is NodePath => p !== null),
    containers: [
      bikeThirdPersonBody,
      variants.boxer,
      variants.avenger,
      tpVariants.pulsar,
      tpVariants.boxer,
      tpVariants.avenger,
      frontWheelGroup,
      rearWheelGroup,
    ]
      .map((node) => pathFrom(chassis, node))
      .filter((p): p is NodePath => p !== null),
    quteYura: pathFrom(quteRoot, yuraTuningGroup),
    quteWindshield: pathFrom(quteRoot, parts.tuneBikeWindshieldExt),
  };
}
type VehiclePaths = ReturnType<typeof buildVehiclePaths>;

function createPreviewScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080c12);
  const camera = new THREE.PerspectiveCamera(34, 4 / 3, 0.1, 200);
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(3.2, 5.4, 2.8);
  const fill = new THREE.DirectionalLight(0x8fb9dd, 0.9);
  fill.position.set(-3.6, 2.2, 1.6);
  const rim = new THREE.DirectionalLight(0x6fc3e8, 1.7);
  rim.position.set(-1.4, 2.8, -3.8);
  scene.add(new THREE.HemisphereLight(0xd6e9ff, 0x0a1016, 1.25), key, fill, rim);
  const stage = new THREE.Group();
  scene.add(stage);
  return {
    scene,
    camera,
    stage,
    tank: new THREE.MeshStandardMaterial({ color: 0xcbd0d6, roughness: 0.25, metalness: 0.55, envMapIntensity: 1.2 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xd9363e, roughness: 0.32, metalness: 0.35 }),
    tire: (playerTireMat || G.M.rubber).clone(),
    tread: (playerTreadMat || G.M.rubberDark).clone(),
    headlight: G.M.headlightMat.clone(),
  };
}
type PreviewScene = ReturnType<typeof createPreviewScene>;

function makePodium(radius: number): THREE.Group {
  const group = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 0.94, 0.06, 48),
    new THREE.MeshStandardMaterial({ color: 0x0e1620, roughness: 0.86, metalness: 0.16 })
  );
  disc.position.y = -0.03;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.97, 0.012, 6, 72),
    new THREE.MeshStandardMaterial({ color: 0x6fc3e8, emissive: 0x2b6a86, emissiveIntensity: 1.2, roughness: 0.4 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.004;
  group.add(disc, ring);
  return group;
}

function cloneVehicle(bike: BikeStats, p: VehiclePaths): THREE.Object3D {
  const isWalker = isWalkerBike(bike);
  const isQute = bike.vType === 'qute' || bike.vType === 'yura';
  const selected = selectedBike();
  const needWalkOverride = isWalker && !isWalkerBike(selected) && typeof applyBikeVariant === 'function';
  if (needWalkOverride) applyBikeVariant!(bike);
  try {
    let root: THREE.Object3D;
    if (isWalker) {
      root = new THREE.Group();
      const rider = bikeThirdPersonRider.clone(true);
      rider.visible = true;
      root.add(rider);
    } else if (isQute) {
      root = quteExteriorGroup.clone(true);
      setNodeVisible(root, p.quteYura, bike.vType === 'yura');
      setNodeVisible(root, p.quteWindshield, false);
    } else {
      root = bikeChassisGroup.clone(true);
      for (const path of p.containers) setNodeVisible(root, path, true);
      for (const [id, data] of Object.entries(p.versions)) {
        for (const path of data.nodes) setNodeVisible(root, path, id === bike.id);
      }
      setNodeVisible(root, p.rider, false);
      const chosenStyle = p.versions[bike.id]?.style ?? null;
      for (const [style, wheelNodes] of Object.entries(p.wheels)) {
        for (const path of wheelNodes) setNodeVisible(root, path, style === chosenStyle);
      }
      const frontWheel = nodeAt(root, p.frontWheel);
      if (frontWheel) frontWheel.position.z = bike.variant === 'avenger' ? -1.78 : -1.42;
      for (const path of p.tuning) setNodeVisible(root, path, false);
    }
    root.visible = true;
    root.traverse((obj) => obj.layers.set(0));
    return root;
  } finally {
    if (needWalkOverride) applyBikeVariant!(selected);
  }
}

function isVisibleInPreview(obj: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let cur: THREE.Object3D | null = obj; cur; cur = cur.parent) {
    if (cur.visible === false) return false;
    if (cur === root) return true;
  }
  return true;
}

function placeStickerAtHit(hit: THREE.Intersection<THREE.Mesh>, stickerGroup: THREE.Group): void {
  const uid = getSelectedStickerUid();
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
  moveBikeSticker(uid, local.x, local.y, local.z, normal.x, normal.y, normal.z);
}

/* Витрина магазина: отдельная мини-сцена на своём WebGLRenderer, создаётся при первом открытии. */
let active = false;
let builtKey = '';
let renderer: THREE.WebGLRenderer | null = null;
let ps: PreviewScene | null = null;
let paths: VehiclePaths | null = null;
let previewRoot: THREE.Object3D | null = null;
let previewStickerGroup: THREE.Group | null = null;
let lastTime = 0;
let sizeW = 0;
let sizeH = 0;
let dragging = false;
let dragPointerId: number | null = null;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

const syncPreviewStickers = () => {
  if (!previewStickerGroup) return;
  const bikeId = G.shopPreviewId || G.selectedBikeId;
  syncStickerGroup(previewStickerGroup, getStickerPlacements(bikeId), bikeId, getSelectedStickerUid());
};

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
  if (!active || !previewStickerGroup || !previewRoot || !ps) return;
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
  if (!getSelectedStickerUid()) return;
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
    renderer.shadowMap.enabled = false;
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

function rebuild(bike: BikeStats, color: number, customization: BikeCustomization | null): void {
  const view = (ps ??= createPreviewScene());
  const root = cloneVehicle(bike, (paths ??= buildVehiclePaths()));
  const cfg = customization || { sticker: 'none', headlight: 'halogen', tires: 'road' };
  const customizable = !isWalkerBike(bike) && bike.vType !== 'qute' && bike.vType !== 'yura';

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

  const swap = new Map<THREE.Material | undefined, THREE.Material>([
    [tankMat, view.tank],
    [accentMat, view.accent],
    [playerTireMat, view.tire],
    [playerTreadMat, view.tread],
    [G.M.headlightMat, view.headlight],
  ]);
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !Array.isArray(obj.material)) {
      const next = swap.get(obj.material);
      if (next) obj.material = next;
    }
  });

  const stickers = customizable ? root.getObjectByName('bikeStickers') : null;
  previewStickerGroup = stickers instanceof THREE.Group ? stickers : null;
  shopPreviewStickerGroup = previewStickerGroup;
  if (previewStickerGroup) syncPreviewStickers();

  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  root.position.set(root.position.x - center.x, root.position.y - box.min.y, root.position.z - center.z);

  view.stage.clear();
  previewRoot = root;
  view.stage.add(root, makePodium(Math.max(size.x, size.z) * 0.66 + 0.18));
  view.stage.rotation.y = 0;

  const maxDim = Math.max(size.x, size.z, size.y);
  const dist = maxDim * 1.5 + 1.1;
  view.camera.position.set(dist * 0.62, size.y * 0.9 + maxDim * 0.26, dist * 0.82);
  view.camera.lookAt(0, size.y * 0.42, 0);
}

export function openShopPreview(bikeId: string): void {
  const bike = bikeCatalog.find((b) => b.id === bikeId) || selectedBike();
  const customization = getBikeCustomization(bike.id);
  const color = bikePaint(bike, customColors, customization);
  const key = `${bike.id}:${color}:${customization?.headlight ?? 'halogen'}:${customization?.tires ?? 'road'}`;
  active = true;
  shopPreviewActive = true;
  G.shopPreviewId = bike.id;
  ps ??= createPreviewScene();
  if (key !== builtKey) {
    builtKey = key;
    rebuild(bike, color, customization);
  } else syncPreviewStickers();
}

export function closeShopPreview(): void {
  cancelStickerEdit();
  active = false;
  shopPreviewActive = false;
  G.shopPreviewId = null;
  shopPreviewStickerGroup = null;
  previewStickerGroup = null;
  previewRoot = null;
  dragging = false;
  dragPointerId = null;
  builtKey = '';
  lastTime = 0;
  renderer?.domElement.parentElement?.removeChild(renderer.domElement);
}

export function renderShopPreview(now: number): void {
  if (!active) return;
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
  pr.render(ps.scene, ps.camera);
}

export function initShopPreview(): void {
  shopPreviewActive = false;
  G.shopPreviewId = null;
}

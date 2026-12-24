/* =========================================================================
 * ОСТАНОВКИ: 3D-ОБЪЕКТЫ, ЗДАНИЕ РЕСТОРАНА, РАБОТНИК И ПУЛ
 * -------------------------------------------------------------------------
 * Пять объектов переиспользуются. У ресторанов дополнительно включается
 * большое здание у обочины, козырёк выдачи и работник, который машет
 * пакетом и выкрикивает случайную реплику проезжающему курьеру.
 * ========================================================================= */
import * as THREE from 'three';
import { EXIT_ZONE_LENGTH, EXIT_ZONE_WIDTH } from '../../engine/ride/rules.js';
import { fxRandom } from '../../engine/random.js';
import type { RoadAnchor } from '../../game-state.d.ts';
import { mergeStatic } from '../../mergeStatic.js';
import { G } from '../../state.js';
import { EXIT_COUNT, EXIT_META, type ExitType, isHospitalExit, isRestaurantExit } from '../catalog.js';
import { stopTextures } from './textures.js';

export interface ExitStop {
  group: THREE.Group;
  signMat: THREE.MeshBasicMaterial;
  marker: THREE.Group;
  zoneMat: THREE.MeshBasicMaterial;
  iconSprite: THREE.Sprite;
  labelSprite: THREE.Sprite;
  /** Большое здание ресторана и работник с пакетом (видно только у ресторанов). */
  restaurantScene: THREE.Group;
  restAccentMat: THREE.MeshStandardMaterial;
  workerMat: THREE.MeshStandardMaterial;
  workerArm: THREE.Group;
  workerBag: THREE.Object3D;
  speechSprite: THREE.Sprite;
  speechMat: THREE.SpriteMaterial;
  speechLife: number;
  speechAspect: number;
  spoke: boolean;
  s: number;
  type: ExitType;
  used: boolean;
  zoneFlash: number;
  pulsePhase: number;
  anchor?: RoadAnchor | null;
  zoneAnchor?: RoadAnchor | null;
  markerLat: number;
  pendingS?: number | null;
}

/** Зелёный — еда/заказы, жёлтый — сервис, красный — больница. */
const EXIT_MARKER_COLORS = { food: 0x3ce07d, service: 0xffd24a, hospital: 0xe53935 };

const WORKER_CALL_LINES = [
  'Эй, горячий заказ!',
  'Хватай на ходу, брат!',
  'Пицца стынет, газуй!',
  'Готово! Лови пакет!',
  'Курьер, забирай скорее!',
  'С пылу с жару, лови!',
  'Без остановки, хватай!',
  'Заказ горит, налетай!',
] as const;

const WORKER_GRAB_LINES = [
  'Жми на газ!',
  'Только не урони!',
  'Клиент ждёт, лети!',
  'Удачи на трассе!',
  'Красава, жги!',
  'Давай, по газам!',
] as const;

const SPEECH_FONT = '700 42px "Fira Sans Condensed", "Arial Narrow", Arial, sans-serif';
const SPEECH_H = 96;
const SPEECH_BODY_H = 76;
const speechPictures = new Map<string, { texture: THREE.CanvasTexture; aspect: number }>();

function speechPictureOf(text: string): { texture: THREE.CanvasTexture; aspect: number } {
  const cached = speechPictures.get(text);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = SPEECH_FONT;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 52;
  canvas.height = SPEECH_H;
  ctx.font = SPEECH_FONT;
  ctx.fillStyle = '#fff4d8';
  ctx.beginPath();
  ctx.roundRect(2, 2, canvas.width - 4, SPEECH_BODY_H - 4, 20);
  ctx.fill();
  ctx.strokeStyle = '#d49a2a';
  ctx.lineWidth = 4;
  ctx.stroke();
  const mid = canvas.width / 2;
  ctx.beginPath();
  ctx.moveTo(mid - 14, SPEECH_BODY_H - 4);
  ctx.lineTo(mid + 14, SPEECH_BODY_H - 4);
  ctx.lineTo(mid, SPEECH_H - 2);
  ctx.fill();
  ctx.fillStyle = '#181410';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, mid, SPEECH_BODY_H / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const pic = { texture, aspect: canvas.width / SPEECH_H };
  speechPictures.set(text, pic);
  return pic;
}

/** Пузырь речи над работником ресторана: 'call' при подъезде, 'grab' после захвата на ходу. */
export function showWorkerSpeech(exit: ExitStop, kind: 'call' | 'grab'): void {
  const pool = kind === 'grab' ? WORKER_GRAB_LINES : WORKER_CALL_LINES;
  const text = pool[Math.floor(fxRandom() * pool.length)]!;
  const pic = speechPictureOf(text);
  exit.speechMat.map = pic.texture;
  exit.speechMat.opacity = 1;
  exit.speechMat.needsUpdate = true;
  exit.speechAspect = pic.aspect;
  exit.speechLife = kind === 'grab' ? 2.4 : 3.6;
  exit.speechSprite.visible = true;
  if (kind === 'call') exit.spoke = true;
}

export function clearWorkerSpeech(exit: ExitStop): void {
  exit.speechLife = 0;
  exit.speechSprite.visible = false;
  exit.spoke = false;
}

/** Пул остановок. Копия ссылки — на exitPool для скриптов проверок. */
export const exitPool: ExitStop[] = [];

function createExitMarker() {
  const marker = new THREE.Group();

  // Полупрозрачная светящаяся зона на асфальте: emissive-вид за счёт
  // аддитивного смешивания, без реальных источников света и постобработки.
  const zoneMat = new THREE.MeshBasicMaterial({
    map: stopTextures().zone,
    color: EXIT_MARKER_COLORS.food,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const zone = new THREE.Mesh(new THREE.PlaneGeometry(EXIT_ZONE_WIDTH, EXIT_ZONE_LENGTH), zoneMat);
  zone.rotation.x = -Math.PI / 2;
  marker.add(zone);

  const iconMat = new THREE.SpriteMaterial({
    map: stopTextures().icons.fuel,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const icon = new THREE.Sprite(iconMat);
  icon.position.set(0, 2.75, 0);
  icon.scale.set(2.1, 2.1, 1);
  marker.add(icon);

  const labelMat = new THREE.SpriteMaterial({
    map: stopTextures().labels.fuel,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const label = new THREE.Sprite(labelMat);
  label.position.set(0, 1.35, 0);
  label.scale.set(4.2, 1.15, 1);
  marker.add(label);

  marker.visible = false;
  G.scene.add(marker);
  return { marker, zoneMat, iconSprite: icon, labelSprite: label };
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/** Большое здание ресторана у обочины + навес выдачи + машущий работник с пакетом и репликой. */
function buildRestaurantScene(signMat: THREE.MeshBasicMaterial) {
  const scene = new THREE.Group();
  const staticPart = new THREE.Group();
  scene.add(staticPart);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.85, metalness: 0.08 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x22262d, roughness: 0.9, metalness: 0.1 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.8, metalness: 0.2 });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xffe6b3,
    emissive: 0xffb74d,
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.65, metalness: 0.4 });
  const restAccentMat = new THREE.MeshStandardMaterial({
    color: 0xffca28,
    emissive: 0x553800,
    emissiveIntensity: 0.28,
    roughness: 0.42,
    metalness: 0.15,
  });
  restAccentMat.userData.noPalette = true;

  // Большой двухэтажный корпус ресторана справа от кармана (x = +4.2..+14.2, высота 7.4 м, длина 18 м).
  addBox(staticPart, 10.2, 1.1, 18.4, baseMat, 9.2, 0.55, 0);
  addBox(staticPart, 10.0, 6.4, 18.0, wallMat, 9.2, 4.2, 0);
  addBox(staticPart, 10.6, 0.55, 18.6, roofMat, 9.2, 7.65, 0);
  // Второй ярус/надстройка на крыше для крупного силуэта.
  addBox(staticPart, 7.2, 2.0, 12.0, wallMat, 9.6, 8.9, -0.5);
  addBox(staticPart, 7.6, 0.35, 12.4, roofMat, 9.6, 10.0, -0.5);

  // Светящиеся панорамные окна первого и второго этажа вдоль фасада к дороге (x = +4.16).
  for (const z of [-5.6, -1.6, 2.4, 6.0]) {
    addBox(staticPart, 0.16, 2.1, 2.8, windowMat, 4.16, 2.3, z);
    addBox(staticPart, 0.16, 1.7, 2.6, windowMat, 4.16, 5.5, z);
  }
  // Торцевое окно со стороны подъезда (+Z).
  addBox(staticPart, 6.0, 2.2, 0.16, windowMat, 9.2, 5.4, 9.04);

  // Козырёк / навес выдачи drive-thru выдвинут к краю кармана (x = +1.4..+4.4, z = -1..+6).
  addBox(staticPart, 3.2, 0.28, 7.6, roofMat, 2.8, 3.45, 2.5);
  addBox(staticPart, 0.24, 3.3, 0.24, pillarMat, 1.4, 1.7, -0.9);
  addBox(staticPart, 0.24, 3.3, 0.24, pillarMat, 1.4, 1.7, 5.9);
  // Стойка/прилавок выдачи под навесом.
  addBox(staticPart, 1.1, 1.05, 4.4, baseMat, 3.6, 0.52, 2.5);

  // Фирменная цветная полоса по фасаду, козырьку и крыше (перекрашивается под бренд ресторана).
  addBox(scene, 3.35, 0.36, 7.75, restAccentMat, 2.8, 3.74, 2.5);
  addBox(scene, 0.26, 0.55, 18.2, restAccentMat, 4.12, 7.2, 0);
  addBox(scene, 10.2, 0.55, 0.26, restAccentMat, 9.2, 7.2, 9.05);

  // Крупная фасадная вывеска на крыше лицом к подъезжающему игроку (+Z) и боковая к дороге (-X).
  const roofSignBack = addBox(staticPart, 8.6, 2.5, 0.2, roofMat, 9.2, 9.0, 9.0);
  roofSignBack.position.set(9.2, 9.0, 9.0);
  const roofSign = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 2.25), signMat);
  roofSign.position.set(9.2, 9.0, 9.14);
  scene.add(roofSign);

  const sideSign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.0), signMat);
  sideSign.rotation.y = -Math.PI / 2;
  sideSign.position.set(4.06, 9.0, 0);
  scene.add(sideSign);

  mergeStatic(staticPart, { palette: true });

  // Работник ресторана у окна выдачи (x = +1.9, z = +2.5), выглядывает к дороге (-X).
  const workerMat = new THREE.MeshStandardMaterial({ color: 0xffca28, roughness: 0.72, metalness: 0.05 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6b89c, roughness: 0.8 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1b212a, roughness: 0.85 });
  const bagMat = new THREE.MeshStandardMaterial({
    color: 0xd9a05b,
    emissive: 0x3a2408,
    emissiveIntensity: 0.35,
    roughness: 0.75,
  });

  const worker = new THREE.Group();
  worker.position.set(1.9, 0, 2.5);
  // Разворачиваем слегка к приближающемуся игроку (между -X и +Z).
  worker.rotation.y = -Math.PI * 0.32;
  scene.add(worker);

  // Ноги, корпус в фирменном фартуке, голова, фирменная кепка.
  addBox(worker, 0.18, 0.82, 0.18, pantsMat, -0.12, 0.41, 0);
  addBox(worker, 0.18, 0.82, 0.18, pantsMat, 0.12, 0.41, 0);
  addBox(worker, 0.5, 0.68, 0.3, workerMat, 0, 1.15, 0);
  addBox(worker, 0.28, 0.28, 0.28, skinMat, 0, 1.66, 0);
  addBox(worker, 0.32, 0.12, 0.32, workerMat, 0, 1.83, 0);
  addBox(worker, 0.26, 0.04, 0.16, workerMat, 0, 1.79, 0.2);
  // Вторая рука на боку.
  addBox(worker, 0.14, 0.52, 0.14, workerMat, -0.32, 1.14, 0);

  // Вытянутая вперёд рука с крафтовым пакетом заказа (машет игроку).
  const workerArm = new THREE.Group();
  workerArm.position.set(0.32, 1.38, 0.08);
  worker.add(workerArm);
  addBox(workerArm, 0.14, 0.14, 0.55, workerMat, 0, 0, 0.26);
  addBox(workerArm, 0.12, 0.12, 0.12, skinMat, 0, 0, 0.56);

  const workerBag = new THREE.Group();
  workerBag.position.set(0, -0.26, 0.6);
  addBox(workerBag, 0.34, 0.42, 0.22, bagMat, 0, 0, 0);
  addBox(workerBag, 0.24, 0.06, 0.24, restAccentMat, 0, 0.12, 0);
  workerArm.add(workerBag);

  // 3D-пузырь речи прямо над работником.
  const speechMat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false });
  const speechSprite = new THREE.Sprite(speechMat);
  speechSprite.center.set(0.5, 0);
  speechSprite.position.set(1.9, 2.35, 2.5);
  speechSprite.visible = false;
  scene.add(speechSprite);

  scene.visible = false;
  return {
    restaurantScene: scene,
    restAccentMat,
    workerMat,
    workerArm,
    workerBag,
    speechSprite,
    speechMat,
  };
}

function createExitObject() {
  const group = new THREE.Group();

  const spurMat = new THREE.MeshStandardMaterial({ color: 0x1d232e, roughness: 0.95, metalness: 0.05 });
  const spur = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.14, 30), spurMat);
  spur.position.y = 0.07;
  spur.receiveShadow = true;
  group.add(spur);

  const lineMat = new THREE.MeshStandardMaterial({
    color: 0x9a9a8a,
    emissive: 0x2a2a22,
    emissiveIntensity: 0.35,
    roughness: 0.7,
  });
  for (const off of [-3.25, 3.25]) {
    const ln = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 28), lineMat);
    ln.position.set(off, 0.16, 0);
    group.add(ln);
  }
  for (const z of [-9, 0, 9]) {
    const chev = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 0.6), lineMat);
    chev.position.set(0, 0.17, z);
    group.add(chev);
  }

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.7, metalness: 0.45 });
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.4, 0.22), poleMat);
  pole.position.set(0, 2.2, 5.5);
  group.add(pole);

  const back = new THREE.Mesh(
    new THREE.BoxGeometry(6.3, 2.15, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x141a24, roughness: 0.8 })
  );
  back.position.set(0, 4.0, 5.44);
  group.add(back);

  const signMat = new THREE.MeshBasicMaterial({ map: stopTextures().signs.fuel });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 1.95), signMat);
  sign.position.set(0, 4.0, 5.52);
  group.add(sign);

  const lamp = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.14, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xc8a05a, emissive: 0x8a6a2a, emissiveIntensity: 0.8 })
  );
  lamp.position.set(0, 5.25, 5.5);
  group.add(lamp);

  // Полоса, столб и щит неподвижны: палитра + по мешу на остальные материалы
  // (10 → 6). Табличка (текстура меняется в updateExitSign) остаётся своей.
  mergeStatic(group, { palette: true });

  const restParts = buildRestaurantScene(signMat);
  group.add(restParts.restaurantScene);

  const markerParts = createExitMarker();
  // Показывает placement.ts, когда съезд встаёт на трассу.
  group.visible = false;
  G.scene.add(group);
  return { group, signMat, ...restParts, ...markerParts };
}

export function updateExitSign(exit: ExitStop): void {
  const isFood = isRestaurantExit(exit.type);
  const tex = stopTextures();
  exit.signMat.map = tex.signs[exit.type];
  exit.signMat.needsUpdate = true;

  // У ресторанов: особая скоростная зона «хватай на ходу», фирменный цвет, здание и работник.
  const metaColor = EXIT_META[exit.type]?.color;
  const color = isFood
    ? metaColor
      ? Number.parseInt(metaColor.slice(1), 16)
      : EXIT_MARKER_COLORS.food
    : isHospitalExit(exit.type)
      ? EXIT_MARKER_COLORS.hospital
      : EXIT_MARKER_COLORS.service;

  exit.zoneMat.map = isFood ? tex.foodZone : tex.zone;
  exit.zoneMat.color.setHex(color);
  exit.zoneMat.needsUpdate = true;
  exit.iconSprite.material.map = tex.icons[exit.type];
  exit.iconSprite.material.needsUpdate = true;
  exit.labelSprite.material.map = tex.labels[exit.type];
  exit.labelSprite.material.needsUpdate = true;

  exit.restaurantScene.visible = isFood;
  if (isFood) {
    exit.restAccentMat.color.setHex(color);
    exit.workerMat.color.setHex(color);
    exit.workerBag.visible = true;
  }
  clearWorkerSpeech(exit);
}

/** Пул остановок до EXIT_COUNT. Модели создаются один раз и переиспользуются. */
export function ensureStopPool(): void {
  for (let i = 0; i < EXIT_COUNT; i++) {
    if (exitPool[i]) continue;
    const obj = createExitObject();
    exitPool.push({
      group: obj.group,
      signMat: obj.signMat,
      marker: obj.marker,
      zoneMat: obj.zoneMat,
      iconSprite: obj.iconSprite,
      labelSprite: obj.labelSprite,
      restaurantScene: obj.restaurantScene,
      restAccentMat: obj.restAccentMat,
      workerMat: obj.workerMat,
      workerArm: obj.workerArm,
      workerBag: obj.workerBag,
      speechSprite: obj.speechSprite,
      speechMat: obj.speechMat,
      speechLife: 0,
      speechAspect: 1,
      spoke: false,
      s: 0,
      type: 'fuel',
      used: false,
      zoneFlash: 0,
      pulsePhase: fxRandom() * Math.PI * 2,
      markerLat: 0,
    });
  }
}

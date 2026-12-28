import * as THREE from 'three';
import { AdManager } from '../ads/index.js';

/**
 * Рекламный билборд в гараже: одна панель в рамке с LED-подсветкой на свободной стене.
 * Картинку даёт та же игровая система щитов, что и на трассе (js/roadside + js/ads):
 * AdManager.pickBannerForSlot выбирает баннер из AdManager/billboards/ (или внешнего
 * провайдера), а если рекламы нет — рисуем собственный процедурный щит в том же стиле.
 *
 * Стена выбрана задняя (z = -depth / 2): боковые заняты вертикальными LED-панелями
 * и кабель-каналами (js/garage/room.ts), задняя — свободна.
 */

const PANEL = {
  /** Пропорция как у игрового щита: текстуры 512×192 ≈ 8:3. */
  width: 2.6,
  height: 0.975,
  /** Центр панели по высоте: над полом, под трубами проводки (y ≈ 2.9). */
  centerY: 1.7,
};

/** Половина глубины комнаты (ROOM.depth = 12 в js/garage/room.ts): задняя стена z = -6. */
const ROOM_DEPTH_HALF = 6;

/** Задняя стена гаража: панель приставлена строго к ней. */
const WALL_Z = -ROOM_DEPTH_HALF;

/** Идентификатор стенда в пуле AdManager (ключ размещений видео). */
const SLOT_ID = 'garage-wall-billboard';

let faceMat: THREE.MeshStandardMaterial | null = null;

/* ------------------------------ материалы ------------------------------ */

function frameMaterial(): THREE.MeshStandardMaterial {
  // тёмный металл, как рамы щитов на трассе (js/roadside/models.ts: G.M.metalDark)
  return new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.45, metalness: 0.7 });
}

function ledMaterial(): THREE.MeshStandardMaterial {
  // эмиссивная подложка подсветки, тон и интенсивность как у плафонов гаража (room.ts)
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xdcefff,
    emissiveIntensity: 2.4,
    roughness: 0.4,
  });
}

/* ------------------------------ запасной щит ------------------------------ */

let fallbackTexture: THREE.Texture | null = null;

/** Процедурный щит, когда AdManager не вернул баннер (реклама выключена или пуста). */
function fallbackBillboardTexture(): THREE.Texture {
  if (fallbackTexture) return fallbackTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('garage/billboard: canvas 2d недоступен');
  // тот же стиль, что у процедурных щитов трассы (js/roadside/textures.ts)
  const g = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  g.addColorStop(0, '#082618');
  g.addColorStop(1, '#1b6b45');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#69f0ae';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  ctx.fillStyle = '#69f0ae';
  ctx.font = 'italic 900 42px Arial';
  ctx.fillText('DOMINAR 400', 26, 68);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px Arial';
  ctx.fillText('BAJAJ TOURING POWER', 26, 116);
  ctx.fillStyle = '#ffd54f';
  ctx.font = '800 22px Arial';
  ctx.fillText('bajaj GO · УЖЕ В ГАРАЖЕ', 26, 158);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  fallbackTexture = tex;
  return tex;
}

/* ------------------------------ сборка ------------------------------ */

/**
 * Ставит на заднюю стену гаража рекламную панель: рамка + LED-кромка + полотно.
 * Вызывается один раз при постройке комнаты; повторный вызов игнорируется.
 */
export function attachGarageBillboard(room: THREE.Group): void {
  if (faceMat) return; // билборд уже пристёгнут к этой комнате

  const { width, height, centerY } = PANEL;
  const group = new THREE.Group();
  group.name = 'garageBillboard';

  // Рамка: чуть больше полотна, задняя грань строго на кирпиче (запаяна в стену, без зазоров).
  const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, height + 0.3, 0.06), frameMaterial());
  frame.position.set(0, centerY, WALL_Z + 0.03);
  frame.castShadow = true;
  group.add(frame);

  // LED-подсветка: эмиссивная пластина чуть впереди рамки, видимая кромкой вокруг полотна.
  const led = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, height + 0.16, 0.02), ledMaterial());
  led.position.set(0, centerY, WALL_Z + 0.07);
  group.add(led);

  // Полотно: map меняет refreshGarageBillboard() через AdManager.
  faceMat = new THREE.MeshStandardMaterial({
    map: fallbackBillboardTexture(),
    roughness: 0.4,
    emissive: 0x111111,
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), faceMat);
  face.position.set(0, centerY, WALL_Z + 0.115);
  group.add(face);

  // Мягкий свет от панели на стену и пол (тени не включаем — как в room.ts).
  const glow = new THREE.PointLight(0xdcefff, 2.2, 2.4, 2);
  glow.position.set(0, centerY, WALL_Z + 0.55);
  group.add(glow);

  room.add(group);
  refreshGarageBillboard();
}

/**
 * Обновляет полотно на новую случайную рекламу из той же системы, что щиты на трассе:
 * AdManager.pickBannerForSlot (файлы AdManager/billboards/, внешние провайдеры).
 * Вызывается при каждом заходе в гараж.
 */
export function refreshGarageBillboard(): void {
  if (!faceMat) return;

  const banner = AdManager.pickBannerForSlot({
    kind: 'billboard',
    id: SLOT_ID,
    material: faceMat,
  });

  faceMat.map = banner ? banner.texture : fallbackBillboardTexture();
  faceMat.needsUpdate = true;
  if (banner) AdManager.reportImpression(banner.bannerId);
}

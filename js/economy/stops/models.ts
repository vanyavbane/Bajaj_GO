/* =========================================================================
 * ОСТАНОВКИ: 3D-ОБЪЕКТЫ И ПУЛ
 * -------------------------------------------------------------------------
 * Пять объектов переиспользуются: щит, карман у обочины, светящаяся зона.
 * Здание и работник ресторана — restaurant.ts.
 * ========================================================================= */
import * as THREE from 'three';
import { fxRandom } from '../../engine/random.js';
import { EXIT_ZONE_LENGTH, EXIT_ZONE_WIDTH } from '../../engine/ride/rules.js';
import type { RoadAnchor } from '../../game-state.d.ts';
import { mergeStatic } from '../../mergeStatic.js';
import { G } from '../../state.js';
import {
  EXIT_COUNT,
  EXIT_META,
  type ExitType,
  type ServiceExitType,
  isHospitalExit,
  isRestaurantExit,
} from '../catalog.js';
import { buildRestaurant, dressRestaurant, type Restaurant } from './restaurant.js';
import { buildServiceFacilities, dressServiceFacilities, type ServiceFacilities } from './facilities.js';
import { stopTextures } from './textures.js';

export interface ExitStop {
  group: THREE.Group;
  signMat: THREE.MeshBasicMaterial;
  marker: THREE.Group;
  zoneMat: THREE.MeshBasicMaterial;
  iconSprite: THREE.Sprite;
  labelSprite: THREE.Sprite;
  /** Ресторанная модель с работником; видна только у ресторанных остановок. */
  restaurant: Restaurant;
  /** Отдельные модели АЗС, СТО и тюнинга; одновременно видна только одна. */
  facilities: ServiceFacilities;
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

let sharedExitStaticProto: THREE.Group | null = null;

function ensureExitStaticProto(): THREE.Group {
  if (sharedExitStaticProto) return sharedExitStaticProto;
  const proto = new THREE.Group();

  // Карман формируется расширением дорожного полотна; отдельная тёмная
  // платформа не нужна. Разметка лежит непосредственно на поверхности асфальта.
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0x9a9a8a,
    emissive: 0x2a2a22,
    emissiveIntensity: 0.35,
    roughness: 0.7,
  });
  for (const off of [-3.25, 3.25]) {
    const ln = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 28), lineMat);
    ln.position.set(off, 0.025, 0);
    proto.add(ln);
  }
  for (const z of [-9, 0, 9]) {
    const chev = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 0.6), lineMat);
    chev.position.set(0, 0.025, z);
    proto.add(chev);
  }

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.7, metalness: 0.45 });
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.4, 0.22), poleMat);
  pole.position.set(0, 2.2, 5.5);
  proto.add(pole);

  const back = new THREE.Mesh(
    new THREE.BoxGeometry(6.3, 2.15, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x141a24, roughness: 0.8 })
  );
  back.position.set(0, 4.0, 5.44);
  proto.add(back);

  const lamp = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.14, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xc8a05a, emissive: 0x8a6a2a, emissiveIntensity: 0.8 })
  );
  lamp.position.set(0, 5.25, 5.5);
  proto.add(lamp);

  mergeStatic(proto, { palette: true });
  sharedExitStaticProto = proto;
  return proto;
}

function createExitObject() {
  const group = new THREE.Group();
  group.add(ensureExitStaticProto().clone());

  const signMat = new THREE.MeshBasicMaterial({ map: stopTextures().signs.fuel });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 1.95), signMat);
  sign.position.set(0, 4.0, 5.52);
  group.add(sign);

  const restaurant = buildRestaurant(signMat);
  group.add(restaurant.root);
  const facilities = buildServiceFacilities();
  group.add(facilities.root);

  const markerParts = createExitMarker();
  // Показывает placement.ts, когда съезд встаёт на трассу.
  group.visible = false;
  G.scene.add(group);
  return { group, signMat, restaurant, facilities, ...markerParts };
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

  dressRestaurant(exit.restaurant, isFood ? color : null);
  const serviceType: ServiceExitType | null =
    exit.type === 'fuel' || exit.type === 'sto' || exit.type === 'tuning' ? exit.type : null;
  dressServiceFacilities(exit.facilities, serviceType);
}

/** Пул остановок до EXIT_COUNT. Модели создаются один раз и переиспользуются. */
export function ensureStopPool(): void {
  for (let i = 0; i < EXIT_COUNT; i++) {
    if (exitPool[i]) continue;
    exitPool.push({
      ...createExitObject(),
      s: 0,
      type: 'fuel',
      used: false,
      zoneFlash: 0,
      pulsePhase: fxRandom() * Math.PI * 2,
      markerLat: 0,
    });
  }
}

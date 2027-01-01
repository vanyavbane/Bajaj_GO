/* =========================================================================
 * МОДЕЛИ ТРАФИКА
 * -------------------------------------------------------------------------
 * Все машины собраны из воксельных блоков. hiDetail — близкий вид (кабина,
 * двери, арки, диски, оптика, номера), loDetail — силуэт для дальнего LOD.
 * Материалы и геометрии общие: цвет кузова детерминирован по индексу пула,
 * поэтому после recycling машина сохраняет окрас.
 *
 *   kit.ts       — материалы и общие детали
 *   passenger.ts — легковые и Qute
 *   gazelle.ts   — «Газель»
 *   kamaz.ts, truck.ts, bus.ts — остальные типы
 *   index.ts     — цвет и сборка модели (createVehicleModel)
 * ========================================================================= */
import * as THREE from 'three';
import { isTrafficModel } from '../../engine/world/biomes.js';
import type { TrafficModel } from '../../engine/world/biomeTypes.js';
import { mergeStatic } from '../../mergeStatic.js';
import { isPlate } from '../plate.js';
import { addLodLights, alertMat, b, buildCrazyVisual, buildDriverDoor, paint } from './kit.js';
import type { CrazyVisual, DriverDoor, VehicleBounds, VehicleKit } from './kit.js';
import { buildPassenger, PASSENGER_SPECS } from './passenger.js';
import { buildGazelle } from './gazelle.js';
import { buildKamaz } from './kamaz.js';
import { buildTruck } from './truck.js';
import { buildBus } from './bus.js';
import { buildMoto, type MotoExtras } from './moto.js';
import { buildQashqai } from './qashqai.js';
import { buildTrafficScooter } from './scooter.js';
import { createContactShadow } from '../../render/sceneAccents.js';

interface VehicleModel {
  root: THREE.Group;
  hiDetail: THREE.Group;
  loDetail: THREE.Group;
  wheels: THREE.Group[];
  frontPivots: THREE.Group[];
  alertSprite: THREE.Mesh;
  blinkers: THREE.Object3D[];
  headGlows: THREE.Sprite[];
  /** Номера: у каждого своя картинка, поэтому они не склеены с кузовом. */
  plates: THREE.Object3D[];
  halfWidth: number;
  halfLength: number;
  roofHeight: number;
  wheelRadius: number;
  exhaust: THREE.Vector3[];
  driverSeat: THREE.Vector3;
  door: DriverDoor | null;
  crazyVisual: CrazyVisual;
  type: TrafficModel;
  riderGroup?: THREE.Group;
  riderSeatPos?: THREE.Vector3;
  riderSeatQuat?: THREE.Quaternion;
  /** Пивоты суставов райдера для регдолл-анимации (у самоката есть). */
  riderNodes?: import('../scooter/scooterRider.js').RiderNodes;
  painted?: THREE.Mesh[];
}

/* ---------- цвета и сборка ---------- */

function pickColor(type: TrafficModel, fallbackHex: number, variant: number): number {
  const v = Math.abs(variant | 0);
  switch (type) {
    case 'taxi':
    case 'qute_traffic':
      return 0xffca28;
    case 'suv':
      return [0x1a1a1a, 0xe8e8e8, 0x6e7a86, 0x3a5a3a][v % 4]!;
    case 'crossover':
      return [0x8a8f98, 0x2f3a4a, 0xc7c2b6, 0x3d5a4a][v % 4]!;
    case 'qashqai':
      // Base white; branded livery is applied procedurally in buildQashqai.
      return 0xf2f2ef;
    case 'hatchback':
      return [0xf0d000, 0x2e6b3a, 0x8a8f98, 0xa02020][v % 4]!;
    case 'gazelle_flatbed':
    case 'gazelle_van':
      return [0xf0f0f0, 0x8a8f98, 0x2a4a7a][v % 3]!;
    case 'kamaz':
      return [0xe65100, 0x1e4d8c, 0x2e6b3a][v % 3]!;
    case 'truck':
      return [0xf5f5f5, 0xb71c1c, 0x1565c0, 0x455a64][v % 4]!;
    case 'bus':
      return [0x1565c0, 0xd8dee9, 0x2e7d32][v % 3]!;
    default:
      return fallbackHex;
  }
}

function trailerColor(variant: number): number {
  return [0xe8e8e8, 0xd8dee0, 0xf0efe8][Math.abs(variant | 0) % 3]!;
}

/**
 * Локальные точки выхлопа: дым рождается в мировых координатах машины.
 * У фуры и КАМАЗа это реальные трубы за кабиной, у остальных — низ заднего
 * бампера, где у воксельной модели нет отдельной трубы.
 */
function exhaustPoints(type: TrafficModel, bounds: VehicleBounds): THREE.Vector3[] {
  const hw = bounds.halfWidth;
  const hl = bounds.halfLength;
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  switch (type) {
    case 'truck':
      return [v(-(hw - 0.24), 3.25, -hl + 2.34), v(hw - 0.24, 3.25, -hl + 2.34)];
    case 'kamaz':
      return [v(-hw + 0.22, 2.65, -hl + 2.31)];
    case 'bus':
      return [v(-hw + 0.25, 0.35, hl + 0.08)];
    case 'gazelle_flatbed':
    case 'gazelle_van':
      return [v(-hw + 0.22, 0.32, hl + 0.06)];
    case 'qute_traffic':
      return [v(-hw + 0.14, 0.26, hl + 0.03)];
    case 'moto':
      return [v(0.32, 0.42, hl - 0.18)];
    case 'scooter':
      // Электрический: выхлопа нет.
      return [];
    default:
      return [v(-hw + 0.22, 0.28, hl - 0.04)];
  }
}

/**
 * Локальная точка посадки водителя относительно 3D-модели транспорта.
 * У мотоцикла — фактическая точка седла райдера, у закрытых кузовов —
 * водительское место в кабине относительно габаритов модели.
 */
function driverSeatPoint(type: TrafficModel, bounds: VehicleBounds, extras?: MotoExtras): THREE.Vector3 {
  if (extras?.riderSeatPos) return extras.riderSeatPos.clone();
  const hw = bounds.halfWidth;
  const hl = bounds.halfLength;
  const rh = bounds.roofHeight;
  switch (type) {
    case 'moto':
      return new THREE.Vector3(0, rh * 0.55, 0.1);
    case 'scooter':
      // Запасной вариант, если extras не пришёл: точка у центра деки.
      return new THREE.Vector3(0, bounds.wheelRadius * 0.95, 0.06);
    case 'qute_traffic':
      return new THREE.Vector3(-hw * 0.42, rh * 0.52, -0.18);
    case 'gazelle_flatbed':
    case 'gazelle_van':
      return new THREE.Vector3(-hw * 0.45, rh * 0.5, -hl + 1.7);
    case 'kamaz':
      return new THREE.Vector3(-hw * 0.48, rh * 0.56, -hl + 1.25);
    case 'truck':
      return new THREE.Vector3(-hw * 0.48, rh * 0.56, -hl + 1.3);
    case 'bus':
      return new THREE.Vector3(-hw * 0.52, rh * 0.55, -hl + 1.05);
    default:
      return new THREE.Vector3(-hw * 0.42, rh * 0.54, -hl * 0.12);
  }
}

function build(type: TrafficModel, kit: VehicleKit): { bounds: VehicleBounds; extras?: MotoExtras } {
  switch (type) {
    case 'gazelle_flatbed':
    case 'gazelle_van':
      return { bounds: buildGazelle(kit, type === 'gazelle_van') };
    case 'kamaz':
      return { bounds: buildKamaz(kit) };
    case 'truck':
      return { bounds: buildTruck(kit, paint(trailerColor(kit.idx))) };
    case 'bus':
      return { bounds: buildBus(kit) };
    case 'qashqai':
      return { bounds: buildQashqai(kit) };
    case 'moto': {
      const built = buildMoto(kit);
      return { bounds: built.bounds, extras: built.extras };
    }
    case 'scooter': {
      const built = buildTrafficScooter(kit);
      return { bounds: built.bounds, extras: built.extras };
    }
    default:
      return { bounds: buildPassenger(kit, PASSENGER_SPECS[type]) };
  }
}

export function createVehicleModel(rawType: string, colorHex: number, variant = 0): VehicleModel {
  let type: TrafficModel;
  if (!isTrafficModel(rawType)) {
    console.warn(`bajaj GO: неизвестный тип трафика «${rawType}», показан седан`);
    type = 'sedan';
  } else {
    type = rawType;
  }

  const root = new THREE.Group();
  const hiDetail = new THREE.Group();
  const loDetail = new THREE.Group();
  root.add(hiDetail, loDetail);

  const paintColor = pickColor(type, colorHex, variant);
  const bodyMat = paint(paintColor);
  const wheels: THREE.Group[] = [];
  const frontPivots: THREE.Group[] = [];
  const blinkers: THREE.Object3D[] = [];
  const idx = Math.abs(variant | 0);

  const { bounds, extras } = build(type, { hiDetail, loDetail, bodyMat, wheels, frontPivots, blinkers, idx });
  // У мото и самоката свой дальний силуэт (loDetail), общие LOD-огни не нужны.
  if (type !== 'moto' && type !== 'scooter') {
    const lodLightY = Math.min(1.05, Math.max(0.72, bounds.wheelRadius * 2.1));
    addLodLights(loDetail, bounds.halfWidth, bounds.halfLength, lodLightY);
  }

  const door = bounds.door ? buildDriverDoor(bounds.halfWidth, bounds.door, bodyMat) : null;
  if (door) root.add(door.group);

  const crazyVisual = buildCrazyVisual(bounds, type === 'moto' || type === 'scooter');
  root.add(crazyVisual.root);
  const contactShadow = createContactShadow(
    Math.max(1.25, bounds.halfWidth * 2.25),
    Math.max(2.2, bounds.halfLength * 2.1)
  );
  contactShadow.userData.baseWidth = contactShadow.scale.x;
  contactShadow.userData.baseLength = contactShadow.scale.y;
  root.add(contactShadow);

  const alertSprite = b(root, 0.9, 0.28, 0.12, alertMat, 0, bounds.roofHeight + 0.24, 0);
  alertSprite.visible = false;

  // Кузов неподвижен относительно машины: склеиваем по материалу. Колёса крутятся
  // и поворачивают, поворотники мигают — они остаются отдельными, но внутри
  // каждого колеса детали тоже склеиваются.
  // Поворотники мигают все разом (traffic/look.ts) — один меш на машину
  // вместо 4–6: собираем их в группу и мигаем группой.
  if (blinkers.length > 1) {
    const blinkGroup = new THREE.Group();
    blinkGroup.name = 'blinkers';
    hiDetail.add(blinkGroup);
    for (const blinker of blinkers) {
      blinker.visible = true;
      blinkGroup.attach(blinker);
    }
    mergeStatic(blinkGroup);
    blinkGroup.visible = false;
    blinkers.length = 0;
    blinkers.push(blinkGroup);
  }
  const moving: THREE.Object3D[] = [...wheels, ...frontPivots, ...blinkers, alertSprite];
  if (extras) moving.push(extras.riderGroup, ...extras.painted);
  // Вся непрозрачная часть машины — один меш: цвет, блеск и свечение в вершинах.
  // Фары, габариты и стопы — общие материалы, их яркость одна на все машины
  // (lighting.ts), в вершине лежит канал яркости. Отдельно — стёкла и номера.
  mergeStatic(hiDetail, { keep: moving, palette: 'all' });
  mergeStatic(loDetail, { keep: moving, palette: 'all' });
  for (const spin of wheels) mergeStatic(spin, { palette: 'one' });

  // Спрайты фар не склеиваются: яркость встречки меняется на каждую машину
  // своим scale, общий glow-материал из lighting.ts остаётся нетронутым.
  const headGlows: THREE.Sprite[] = [];
  const plates: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Sprite && obj.userData.headGlow) headGlows.push(obj);
    if (obj instanceof THREE.Mesh && isPlate(obj.material)) plates.push(obj);
  });

  return {
    root,
    hiDetail,
    loDetail,
    wheels,
    frontPivots,
    alertSprite,
    blinkers,
    headGlows,
    plates,
    halfWidth: bounds.halfWidth,
    halfLength: bounds.halfLength,
    roofHeight: bounds.roofHeight,
    wheelRadius: bounds.wheelRadius,
    exhaust: exhaustPoints(type, bounds),
    driverSeat: driverSeatPoint(type, bounds, extras),
    door,
    crazyVisual,
    type,
    ...(extras ?? {}),
  };
}

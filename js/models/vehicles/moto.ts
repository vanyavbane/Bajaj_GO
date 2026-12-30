/* =========================================================================
 * ТРАФИК: МОТОЦИКЛ С РАЙДЕРОМ
 * -------------------------------------------------------------------------
 * Переиспользует геометрию мотоциклов игрока (models/motorcycle/*) и
 * гонщика (js/rider/) с упрощением и склейкой в минимум draw calls.
 * Цвета байка и экипировки райдера при респавне пишутся в вершины их зон.
 * ========================================================================= */
import * as THREE from 'three';
import { AXLE_Y, BIKE_FRAMES, FRONT_TIRE_R, REAR_TIRE_R, forkZ } from '../../engine/ride/bikeFrame.js';
import { MOTO_RIDER_COLORS, type MotoRiderPalette, TRAFFIC_MOTO_COLORS } from '../../engine/traffic/moto.js';
import { mergeStatic } from '../../mergeStatic.js';
import { BONES } from '../../rider/figure.js';
import { playerRiderMaterials, type RiderMaterials } from '../../rider/materials.js';
import { RiderRig } from '../../rider/rig.js';
import { repaintZone } from '../../render/palette.js';
import { G } from '../../state.js';
import { cl } from '../motorcycle/kit.js';
import {
  buildBars,
  buildEngine,
  buildFork,
  buildFrame,
  buildFrontAxle,
  buildRearCaliper,
  buildSeatTail,
  rearBlinker,
} from '../motorcycle/parts.js';
import { buildTank } from '../motorcycle/body.js';
import { seatOnBike } from '../motorcycle/seat.js';
import { BIKE_SPECS } from '../motorcycle/specs.js';
import { accentMat, initPlayerMaterials, tailLightBrakeMat, tankMat } from '../playerMaterials.js';
import {
  type VehicleBounds,
  type VehicleKit,
  addBlinker,
  addHeadGlow,
  addWheelShadow,
  amberMat,
  b,
  drlMat,
  headMat,
  tailMat,
} from './kit.js';

const TRAFFIC_MOTO_SPECS = ['ns200', 'boxer150', 'dominar400', 'avenger220'] as const;

/* ---------- перекраска при спавне ---------- */

const zone = (roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ roughness, metalness });

/** Зоны, которым при каждом появлении дают новый цвет. В кадре этих материалов нет: цвет уходит в вершины. */
const ZONES = {
  bike: zone(0.34, 0.35),
  helmet: zone(0.32, 0.18),
  jacket: zone(0.72, 0.06),
  pants: zone(0.78, 0.05),
  stripe: zone(0.45, 0.15),
};
const ZONE_SET: ReadonlySet<THREE.Material> = new Set(Object.values(ZONES));
const color = new THREE.Color();

/** Перекрашиваются зоны, остальное — как у гонщика игрока; ботинки у него меняют цвет, здесь свои. */
const RIDER_MATERIALS: RiderMaterials = {
  ...playerRiderMaterials,
  boots: new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.62, metalness: 0.08 }),
  helmet: ZONES.helmet,
  jacket: ZONES.jacket,
  pants: ZONES.pants,
  stripe: ZONES.stripe,
};

export interface MotoExtras {
  riderGroup: THREE.Group;
  riderSeatPos: THREE.Vector3;
  riderSeatQuat: THREE.Quaternion;
  /** Меши с перекрашиваемыми зонами: байк, гонщик и дальний силуэт. */
  painted: THREE.Mesh[];
  /** Пивоты суставов райдера для регдолл-анимации конечностей (у самоката есть, у мото нет). */
  riderNodes?: import('../scooter/scooterRider.js').RiderNodes;
}

export interface MotoBuildResult {
  bounds: VehicleBounds;
  extras: MotoExtras;
}

/** Упрощённое колесо для трафикового мотоцикла (~140 треугольников вместо ~1500 у гаражного). */
function buildTrafficMotoWheel(radius: number, width: number): THREE.Group {
  const spin = new THREE.Group();
  cl(spin, G.M.rubber, radius, radius, width, 0, 0, 0, 'x', 12);
  cl(spin, G.M.metalDark, radius * 0.58, radius * 0.58, width + 0.01, 0, 0, 0, 'x', 10);
  cl(spin, G.M.chrome, radius * 0.24, radius * 0.24, width + 0.02, 0, 0, 0, 'x', 8);
  const spokeLen = radius * 0.56;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spoke = b(spin, 0.024, spokeLen, 0.028, G.M.chrome, 0, 0, 0);
    spoke.rotation.x = a;
    spoke.position.set(0, Math.sin(a) * spokeLen * 0.5, Math.cos(a) * spokeLen * 0.5);
  }
  return spin;
}

/** Перекрасить байк и экипировку райдера: меняются только цвета вершин в его зонах. */
export function applyMotoColors(
  model: { painted?: readonly THREE.Mesh[] },
  bikeHex: number,
  rider: MotoRiderPalette
): void {
  const colors = { ...rider, bike: bikeHex };
  for (const mesh of model.painted ?? []) {
    for (const key of ['bike', 'helmet', 'jacket', 'pants', 'stripe'] as const) {
      repaintZone(mesh, ZONES[key], color.setHex(colors[key]));
    }
  }
}

export function buildMoto(kit: VehicleKit): MotoBuildResult {
  // initTraffic() вызывается до initBike() — инициализируем материалы игрока идемпотентно.
  initPlayerMaterials();

  const { hiDetail, loDetail, wheels, frontPivots, blinkers, idx } = kit;
  const specId = TRAFFIC_MOTO_SPECS[idx % TRAFFIC_MOTO_SPECS.length]!;
  const spec = { ...BIKE_SPECS[specId]!, id: specId };
  const frame = BIKE_FRAMES[spec.family];

  // Колёса: переднее в frontPivots (поворачивает при перестроении), заднее на оси.
  const frontPivot = new THREE.Group();
  frontPivot.position.set(0, AXLE_Y, frame.frontZ);
  const frontSpin = buildTrafficMotoWheel(0.33, 0.16);
  frontPivot.add(frontSpin);
  hiDetail.add(frontPivot);
  frontPivots.push(frontPivot);
  wheels.push(frontSpin);

  const rearPivot = new THREE.Group();
  rearPivot.position.set(0, AXLE_Y, frame.rearZ);
  const rearSpin = buildTrafficMotoWheel(0.34, 0.22);
  rearPivot.add(rearSpin);
  hiDetail.add(rearPivot);
  wheels.push(rearSpin);

  // Кузов мотоцикла из готовых узлов игрока; затем переназначаем материалы на трафиковые.
  const bikeBody = new THREE.Group();
  hiDetail.add(bikeBody);
  buildFrame(bikeBody, spec, frame);
  buildEngine(bikeBody, spec, frame);
  buildFork(bikeBody, spec, frame);

  const frontFender = new THREE.Group();
  frontFender.position.set(0, AXLE_Y, forkZ(frame, AXLE_Y));
  buildFrontAxle(frontFender, spec);
  bikeBody.add(frontFender);

  if (!spec.style.startsWith('spoked')) {
    const rearCal = new THREE.Group();
    rearCal.position.set(0, AXLE_Y, frame.rearZ);
    buildRearCaliper(rearCal);
    bikeBody.add(rearCal);
  }

  addWheelShadow(bikeBody, 0, AXLE_Y, frame.frontZ, 0.33, 0.16);
  addWheelShadow(bikeBody, 0, AXLE_Y, frame.rearZ, 0.34, 0.22);
  buildTank(bikeBody, spec, frame);
  buildSeatTail(bikeBody, spec, frame);
  buildBars(bikeBody, spec, frame);

  const bikeAccentMarker = G.M.metalDark;

  bikeBody.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) return;
    if (obj.material === tankMat) obj.material = ZONES.bike;
    else if (obj.material === accentMat) obj.material = bikeAccentMarker;
    else if (obj.material === tailLightBrakeMat) obj.material = tailMat;
    else if (obj.material === G.M.headlightMat) obj.material = headMat;
    else if (obj.material === G.M.drlMat) obj.material = drlMat;
    else if (obj.material === G.M.amberMat) obj.material = amberMat;
  });

  // Весь байк — один меш, гонщик — ещё один (его выбрасывает из седла) и визор.
  const merge = { palette: 'all', zones: ZONE_SET } as const;
  mergeStatic(bikeBody, merge);

  // Ореол фары для моргания встречки и ночи + поворотники.
  const headZ = forkZ(frame, 0.93) - 0.25;
  addHeadGlow(hiDetail, 0, 0.93, headZ, 0.82);
  const rear = rearBlinker(spec, frame);
  for (const s of [-1, 1]) {
    addBlinker(hiDetail, blinkers, s * 0.33, 0.91, forkZ(frame, 0.93) - 0.13, 0.06, 0.06);
    addBlinker(hiDetail, blinkers, s * rear.x, rear.y, rear.z + 0.01, 0.06, 0.06);
  }

  const rig = new RiderRig(RIDER_MATERIALS);
  const riderGroup = rig.group;
  riderGroup.position.set(0, frame.hip.y - BONES.hipsY, frame.hip.z);
  riderGroup.rotation.y = Math.PI;
  hiDetail.add(riderGroup);
  rig.ride(seatOnBike(frame, spec.bars, riderGroup.position));

  mergeStatic(riderGroup, merge);

  // Дальний LOD: узкий силуэт байка и райдера + одна фара и один задний фонарь.
  b(loDetail, 0.52, 0.42, 1.35, ZONES.bike, 0, 0.78, -0.05, true);
  b(loDetail, 0.24, 0.66, 0.66, G.M.rubber, 0, AXLE_Y, frame.frontZ);
  b(loDetail, 0.26, 0.68, 0.68, G.M.rubber, 0, AXLE_Y, frame.rearZ);
  b(loDetail, 0.48, 0.64, 0.36, ZONES.jacket, 0, 1.24, frame.hip.z + 0.04, true);
  b(loDetail, 0.32, 0.34, 0.34, ZONES.helmet, 0, 1.66, frame.hip.z - 0.06);
  b(loDetail, 0.24, 0.16, 0.06, headMat, 0, 0.94, frame.frontZ - 0.34);
  b(loDetail, 0.22, 0.12, 0.06, tailMat, 0, 0.9, frame.rearZ + 0.38);

  mergeStatic(loDetail, merge);

  const painted: THREE.Mesh[] = [];
  for (const part of [bikeBody, riderGroup, loDetail]) {
    part.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.userData.zones) painted.push(obj);
    });
  }

  const extras: MotoExtras = {
    riderGroup,
    riderSeatPos: riderGroup.position.clone(),
    riderSeatQuat: riderGroup.quaternion.clone(),
    painted,
  };

  applyMotoColors(
    extras,
    TRAFFIC_MOTO_COLORS[idx % TRAFFIC_MOTO_COLORS.length]!,
    MOTO_RIDER_COLORS[idx % MOTO_RIDER_COLORS.length]!
  );

  const bounds: VehicleBounds = {
    halfWidth: 0.45,
    halfLength: 1.15,
    roofHeight: 1.58,
    wheelRadius: (FRONT_TIRE_R + REAR_TIRE_R) * 0.5,
  };

  return { bounds, extras };
}

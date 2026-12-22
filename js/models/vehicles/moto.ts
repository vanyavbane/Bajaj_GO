/* =========================================================================
 * ТРАФИК: МОТОЦИКЛ С РАЙДЕРОМ
 * -------------------------------------------------------------------------
 * Переиспользует геометрию мотоциклов игрока (models/motorcycle/*) и риг
 * райдера (outfitRig.ts) с упрощением и склейкой в минимум draw calls.
 * Цвета байка и экипировки райдера переключаются при респавне через
 * кэшированные материалы без аллокаций.
 * ========================================================================= */
import * as THREE from 'three';
import { AXLE_Y, BIKE_FRAMES, FRONT_TIRE_R, REAR_TIRE_R, forkZ, gripOf } from '../../engine/ride/bikeFrame.js';
import { MOTO_RIDER_COLORS, type MotoRiderPalette, TRAFFIC_MOTO_COLORS } from '../../engine/traffic/moto.js';
import { mergeStatic } from '../../mergeStatic.js';
import { HIPS_Y, type OutfitParts, type RideSeat, buildDetailedRider } from '../../outfitRig.js';
import { G } from '../../state.js';
import { cl } from '../motorcycle/kit.js';
import {
  type WheelStyleOpts,
  buildBars,
  buildEngine,
  buildFork,
  buildFrame,
  buildFrontAxle,
  buildRearCaliper,
  buildSeatTail,
  buildTank,
  buildWheelStyle,
} from '../motorcycle/parts.js';
import { BIKE_SPECS } from '../motorcycle/specs.js';
import { accentMat, initPlayerMaterials, tailLightBrakeMat, tankMat } from '../playerMaterials.js';
import {
  type VehicleBounds,
  type VehicleKit,
  addBlinker,
  addHeadGlow,
  amberMat,
  b,
  drlMat,
  headMat,
  paint,
  tailMat,
} from './kit.js';

const TRAFFIC_MOTO_SPECS = ['ns200', 'boxer150', 'dominar400', 'avenger220'] as const;

const WHEEL_STYLE_DEFS: Record<string, WheelStyleOpts> = {
  spokedDrum: { spokes: 6, spokeW: 0.032, spokeD: 0.045, drum: true },
  spokedDisc: { spokes: 6, spokeW: 0.032, spokeD: 0.045, disc: true, drum: true },
  alloy5: { spokes: 5, spokeW: 0.055, spokeD: 0.12, disc: true },
  alloyPerf: { spokes: 5, spokeW: 0.058, spokeD: 0.13, disc: true, perf: true },
  cruiser5: { spokes: 5, spokeW: 0.075, spokeD: 0.15, disc: true, perf: true, whitewall: true },
};

/* ---------- кэшированные материалы перекраски (0 аллокаций при спавне) ---------- */

type RiderMatRole = 'helmet' | 'jacket' | 'pants' | 'stripe';

const RIDER_MAT_PARAMS: Record<RiderMatRole, { roughness: number; metalness: number }> = {
  helmet: { roughness: 0.32, metalness: 0.18 },
  jacket: { roughness: 0.72, metalness: 0.06 },
  pants: { roughness: 0.78, metalness: 0.05 },
  stripe: { roughness: 0.45, metalness: 0.15 },
};

const riderMatCache = new Map<string, THREE.MeshStandardMaterial>();

function cachedRiderMat(role: RiderMatRole, hex: number): THREE.MeshStandardMaterial {
  const key = `${role}:${hex}`;
  let mat = riderMatCache.get(key);
  if (!mat) {
    const p = RIDER_MAT_PARAMS[role];
    mat = new THREE.MeshStandardMaterial({ color: hex, roughness: p.roughness, metalness: p.metalness });
    mat.userData.noPalette = true;
    riderMatCache.set(key, mat);
  }
  return mat;
}

/** Общие неизменяемые материалы экипировки райдеров трафика. */
let sharedRiderBase: Pick<OutfitParts, 'visorMat' | 'bootsMat' | 'gloveMat' | 'soleMat' | 'skinMat'> | null = null;
function getSharedRiderBase() {
  if (!sharedRiderBase) {
    sharedRiderBase = {
      visorMat: new THREE.MeshStandardMaterial({
        color: 0x1a2230,
        roughness: 0.05,
        metalness: 0.25,
        transparent: true,
        opacity: 0.72,
        envMapIntensity: 1.2,
      }),
      bootsMat: new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.62, metalness: 0.08 }),
      gloveMat: new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.85, metalness: 0.04 }),
      soleMat: new THREE.MeshStandardMaterial({ color: 0x0b0d10, roughness: 0.95, metalness: 0.02 }),
      skinMat: new THREE.MeshStandardMaterial({ color: 0xc49a7c, roughness: 0.8, metalness: 0.02 }),
    };
  }
  return sharedRiderBase;
}

function sentinelMat(color: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.3 });
  m.userData.noPalette = true;
  return m;
}

export interface MotoExtras {
  riderGroup: THREE.Group;
  riderSeatPos: THREE.Vector3;
  riderSeatQuat: THREE.Quaternion;
  bikePaintMeshes: THREE.Mesh[];
  riderHelmetMeshes: THREE.Mesh[];
  riderJacketMeshes: THREE.Mesh[];
  riderPantsMeshes: THREE.Mesh[];
  riderStripeMeshes: THREE.Mesh[];
}

export interface MotoBuildResult {
  bounds: VehicleBounds;
  extras: MotoExtras;
}

function buildTrafficMotoWheel(radius: number, width: number, styleOpts: WheelStyleOpts): THREE.Group {
  const spin = new THREE.Group();
  const tire = cl(spin, G.M.rubber, radius, radius, width, 0, 0, 0, 'x', 14);
  tire.castShadow = true;
  cl(spin, G.M.metalDark, radius * 0.58, radius * 0.58, width + 0.01, 0, 0, 0, 'x', 10);
  spin.add(buildWheelStyle(radius, width, styleOpts));
  return spin;
}

/** Перекрасить байк и экипировку райдера трафика из кэша материалов (0 аллокаций). */
export function applyMotoColors(
  model: {
    bikePaintMeshes?: THREE.Mesh[];
    riderHelmetMeshes?: THREE.Mesh[];
    riderJacketMeshes?: THREE.Mesh[];
    riderPantsMeshes?: THREE.Mesh[];
    riderStripeMeshes?: THREE.Mesh[];
  },
  bikeHex: number,
  rider: MotoRiderPalette
): void {
  const bikeMat = paint(bikeHex);
  const helmetMat = cachedRiderMat('helmet', rider.helmet);
  const jacketMat = cachedRiderMat('jacket', rider.jacket);
  const pantsMat = cachedRiderMat('pants', rider.pants);
  const stripeMat = cachedRiderMat('stripe', rider.stripe);
  if (model.bikePaintMeshes) for (const m of model.bikePaintMeshes) m.material = bikeMat;
  if (model.riderHelmetMeshes) for (const m of model.riderHelmetMeshes) m.material = helmetMat;
  if (model.riderJacketMeshes) for (const m of model.riderJacketMeshes) m.material = jacketMat;
  if (model.riderPantsMeshes) for (const m of model.riderPantsMeshes) m.material = pantsMat;
  if (model.riderStripeMeshes) for (const m of model.riderStripeMeshes) m.material = stripeMat;
}

export function buildMoto(kit: VehicleKit): MotoBuildResult {
  // initTraffic() вызывается до initBike() — инициализируем материалы игрока идемпотентно.
  initPlayerMaterials();

  const { hiDetail, loDetail, wheels, frontPivots, blinkers, idx } = kit;
  const specId = TRAFFIC_MOTO_SPECS[idx % TRAFFIC_MOTO_SPECS.length]!;
  const spec = { ...BIKE_SPECS[specId]!, id: specId };
  const frame = BIKE_FRAMES[spec.family];
  const styleOpts = WHEEL_STYLE_DEFS[spec.style] ?? WHEEL_STYLE_DEFS.alloy5!;

  // Колёса: переднее в frontPivots (поворачивает при перестроении), заднее на оси.
  const frontPivot = new THREE.Group();
  frontPivot.position.set(0, AXLE_Y, frame.frontZ);
  const frontSpin = buildTrafficMotoWheel(0.33, 0.16, styleOpts);
  frontPivot.add(frontSpin);
  hiDetail.add(frontPivot);
  frontPivots.push(frontPivot);
  wheels.push(frontSpin);

  const rearPivot = new THREE.Group();
  rearPivot.position.set(0, AXLE_Y, frame.rearZ);
  const rearSpin = buildTrafficMotoWheel(0.34, 0.22, styleOpts);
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

  buildTank(bikeBody, spec, frame);
  buildSeatTail(bikeBody, spec, frame);
  buildBars(bikeBody, spec, frame);

  const bikePaintMarker = sentinelMat(TRAFFIC_MOTO_COLORS[idx % TRAFFIC_MOTO_COLORS.length]!);
  const bikeAccentMarker = G.M.metalDark;

  bikeBody.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) return;
    if (obj.material === tankMat) obj.material = bikePaintMarker;
    else if (obj.material === accentMat) obj.material = bikeAccentMarker;
    else if (obj.material === tailLightBrakeMat) obj.material = tailMat;
    else if (obj.material === G.M.headlightMat) obj.material = headMat;
    else if (obj.material === G.M.drlMat) obj.material = drlMat;
    else if (obj.material === G.M.amberMat) obj.material = amberMat;
  });

  // Склеиваем статический кузов байка: все детали краски соберутся в 1 меш (noPalette),
  // остальные детали — в общие palette-меши.
  mergeStatic(bikeBody, { palette: true, glow: true });

  const bikePaintMeshes: THREE.Mesh[] = [];
  bikeBody.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material === bikePaintMarker) bikePaintMeshes.push(obj);
  });

  // Ореол фары для моргания встречки и ночи + поворотники.
  const headZ = forkZ(frame, 0.93) - 0.25;
  addHeadGlow(hiDetail, 0, 0.93, headZ, 0.82);
  for (const s of [-1, 1]) {
    addBlinker(hiDetail, blinkers, s * 0.33, 0.91, headZ + 0.05, 0.06, 0.05);
    addBlinker(hiDetail, blinkers, s * 0.3, 0.94, frame.rearZ + 0.3, 0.06, 0.05);
  }

  // Райдер: свой набор перекрашиваемых материалов, фиксированная посадка и склейка.
  const baseMats = getSharedRiderBase();
  const helmetMarker = sentinelMat(0xffffff);
  const jacketMarker = sentinelMat(0x222222);
  const pantsMarker = sentinelMat(0x1a1e24);
  const stripeMarker = sentinelMat(0xd9363e);
  const riderParts: OutfitParts = {
    ...baseMats,
    helmetMat: helmetMarker,
    jacketMat: jacketMarker,
    pantsMat: pantsMarker,
    stripeMat: stripeMarker,
  };

  const rig = buildDetailedRider(riderParts);
  const riderGroup = rig.group;
  riderGroup.position.set(0, frame.hip.y - HIPS_Y, frame.hip.z);
  riderGroup.rotation.y = Math.PI;
  hiDetail.add(riderGroup);

  const toRider = (p: THREE.Vector3) => {
    p.sub(riderGroup.position);
    p.set(-p.x, p.y, -p.z);
  };
  const grip = gripOf(frame, spec.bars);
  const seat: RideSeat = {
    hands: { L: new THREE.Vector3(), R: new THREE.Vector3() },
    feet: { L: new THREE.Vector3(), R: new THREE.Vector3() },
    lean: frame.lean,
    roll: 0,
    headRoll: 0,
  };
  for (const s of [-1, 1] as const) {
    const k = s < 0 ? 'R' : 'L';
    seat.hands[k].set(s * grip.x, grip.y, grip.z);
    toRider(seat.hands[k]);
    seat.feet[k].set(s * frame.peg.x, frame.peg.y + 0.02, frame.peg.z);
    toRider(seat.feet[k]);
  }
  rig.applyRide(seat);

  // Склеиваем геометрию райдера: каждая перекрашиваемая зона (шлем/куртка/штаны/полоса)
  // становится 1 мешем, остальная мелочь (боты/перчатки/щитки/визор) — 2–3 palette-мешами.
  mergeStatic(riderGroup, { palette: true });

  const riderHelmetMeshes: THREE.Mesh[] = [];
  const riderJacketMeshes: THREE.Mesh[] = [];
  const riderPantsMeshes: THREE.Mesh[] = [];
  const riderStripeMeshes: THREE.Mesh[] = [];
  riderGroup.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.material === helmetMarker) riderHelmetMeshes.push(obj);
    else if (obj.material === jacketMarker) riderJacketMeshes.push(obj);
    else if (obj.material === pantsMarker) riderPantsMeshes.push(obj);
    else if (obj.material === stripeMarker) riderStripeMeshes.push(obj);
  });

  // Дальний LOD: узкий силуэт байка и райдера + одна фара и один задний фонарь.
  const loTank = b(loDetail, 0.52, 0.42, 1.35, bikePaintMarker, 0, 0.78, -0.05, true);
  bikePaintMeshes.push(loTank);
  b(loDetail, 0.24, 0.66, 0.66, G.M.rubber, 0, AXLE_Y, frame.frontZ);
  b(loDetail, 0.26, 0.68, 0.68, G.M.rubber, 0, AXLE_Y, frame.rearZ);
  const loJacket = b(loDetail, 0.48, 0.64, 0.36, jacketMarker, 0, 1.24, frame.hip.z + 0.04, true);
  riderJacketMeshes.push(loJacket);
  const loHelmet = b(loDetail, 0.32, 0.34, 0.34, helmetMarker, 0, 1.66, frame.hip.z - 0.06);
  riderHelmetMeshes.push(loHelmet);
  b(loDetail, 0.24, 0.16, 0.06, headMat, 0, 0.94, frame.frontZ - 0.34);
  b(loDetail, 0.22, 0.12, 0.06, tailMat, 0, 0.9, frame.rearZ + 0.38);

  const extras: MotoExtras = {
    riderGroup,
    riderSeatPos: riderGroup.position.clone(),
    riderSeatQuat: riderGroup.quaternion.clone(),
    bikePaintMeshes,
    riderHelmetMeshes,
    riderJacketMeshes,
    riderPantsMeshes,
    riderStripeMeshes,
  };

  // Применяем начальную палитру сразу, чтобы в пуле не оставалось временных sentinel-материалов.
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

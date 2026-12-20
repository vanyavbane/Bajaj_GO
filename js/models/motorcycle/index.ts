import * as THREE from 'three';
import type { BikeVariant } from '../../game-state.js';
import { mergeStatic } from '../../mergeStatic.js';
import { buildDetailedRider } from '../../outfitRig.js';
import { G } from '../../state.js';
import { FRONT_Z, REAR_Z, SIDES, bx, cl } from './kit.js';
import {
  type WheelStyleOpts, buildBars, buildEngine, buildFork, buildFrame, buildSeatTail, buildTank, buildWheelStyle,
} from './parts.js';
import { BIKE_SPECS } from './specs.js';

/**
 * Мотоциклы игрока. Одна рама и колёса, двенадцать версий в трёх семействах.
 * Версии переключает bike.js через G.bikeVersionGroups.
 */

interface WheelGeomOpts {
  r: number; w: number; rimR: number; rimW: number;
  wallR: number; wallW: number; wallX: number; lipR: number; lipX: number;
  treadR: number; treadW: number; grooveX: number; lugs: number; lugW: number;
}

const WHEEL_DEFS: Record<string, WheelStyleOpts> = {
  spokedDrum: { spokes: 6, spokeW: 0.032, spokeD: 0.045, drum: true },
  spokedDisc: { spokes: 6, spokeW: 0.032, spokeD: 0.045, disc: true, drum: true },
  alloy5: { spokes: 5, spokeW: 0.055, spokeD: 0.12, disc: true },
  alloyPerf: { spokes: 5, spokeW: 0.058, spokeD: 0.13, disc: true, perf: true },
  cruiser5: { spokes: 5, spokeW: 0.075, spokeD: 0.15, disc: true, perf: true, whitewall: true },
};

function ringX(parent: THREE.Object3D, mat: THREE.Material, r: number, tube: number, segs: number, x: number): void {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, segs, 20), mat);
  m.rotation.y = Math.PI / 2;
  m.position.x = x;
  parent.add(m);
}

function buildBaseWheel(group: THREE.Group, o: WheelGeomOpts): { tire: THREE.Mesh; rim: THREE.Mesh } {
  const tireMat = G.playerTireMat || G.M.rubber;
  const treadMat = G.playerTreadMat || G.M.rubberDark;
  const tire = cl(group, tireMat, o.r, o.r, o.w, 0, 0, 0, 'x', 16);
  tire.castShadow = true;
  const rim = cl(group, G.M.metalDark, o.rimR, o.rimR, o.rimW, 0, 0, 0, 'x', 12);
  for (const s of SIDES) {
    cl(group, G.M.rubberDark, o.wallR, o.wallR, o.wallW, s * o.wallX, 0, 0, 'x', 16);
    ringX(group, G.M.chrome, o.lipR, 0.008, 6, s * o.lipX);
    ringX(group, G.M.metalDark, o.treadR + 0.002, 0.005, 4, s * o.grooveX);
  }
  cl(group, treadMat, o.treadR, o.treadR, o.treadW, 0, 0, 0, 'x', 16);
  for (let i = 0; i < o.lugs; i++) {
    const a = (i / o.lugs) * Math.PI * 2;
    bx(group, treadMat, o.lugW, 0.012, 0.03, 0, Math.cos(a) * o.treadR, Math.sin(a) * o.treadR, a);
  }
  return { tire, rim };
}

export function buildMotorcycle() {
  G.bikeChassisGroup = new THREE.Group();
  G.bikeRoot.add(G.bikeChassisGroup);

  G.frontSteerGroup = new THREE.Group();
  G.frontSteerGroup.position.set(0, 0.34, FRONT_Z);
  G.frontWheelGroup = new THREE.Group();
  G.frontSteerGroup.add(G.frontWheelGroup);
  // Передний тормозной суппорт — поворачивается с вилкой, но не крутится с колесом.
  bx(G.frontSteerGroup, G.M.goldMetal, 0.055, 0.11, 0.085, 0.105, 0.06, 0.15);
  const { tire: fTire, rim: fRim } = buildBaseWheel(G.frontWheelGroup, {
    r: 0.33, w: 0.16, rimR: 0.19, rimW: 0.17,
    wallR: 0.305, wallW: 0.03, wallX: 0.072, lipR: 0.295, lipX: 0.088,
    treadR: 0.335, treadW: 0.1, grooveX: 0.03, lugs: 24, lugW: 0.085,
  });
  G.bikeChassisGroup.add(G.frontSteerGroup);

  G.rearWheelGroup = new THREE.Group();
  G.rearWheelGroup.position.set(0, 0.34, REAR_Z);
  const { tire: rTire, rim: rRim } = buildBaseWheel(G.rearWheelGroup, {
    r: 0.34, w: 0.22, rimR: 0.2, rimW: 0.23,
    wallR: 0.315, wallW: 0.036, wallX: 0.1, lipR: 0.305, lipX: 0.118,
    treadR: 0.345, treadW: 0.13, grooveX: 0.045, lugs: 28, lugW: 0.11,
  });
  G.bikeChassisGroup.add(G.rearWheelGroup);
  // Задний тормозной суппорт на маятнике.
  bx(G.bikeChassisGroup, G.M.goldMetal, 0.055, 0.09, 0.08, 0.125, 0.42, REAR_Z - 0.14);

  // Стили колёс: спицы у Boxer, литые у Pulsar/Dominar, круизерные у Avenger.
  G.bikeWheelStyles = {};
  const wheelDetailGroups: THREE.Group[] = [];
  for (const [key, opts] of Object.entries(WHEEL_DEFS)) {
    const front = buildWheelStyle(0.33, 0.16, opts);
    const rear = buildWheelStyle(0.34, 0.22, opts);
    G.frontWheelGroup.add(front);
    G.rearWheelGroup.add(rear);
    G.bikeWheelStyles[key] = { front, rear };
    wheelDetailGroups.push(front, rear);
  }

  /* Семейные контейнеры: публичные имена сохранены. */
  G.bikeVariantGroups = { boxer: new THREE.Group(), avenger: new THREE.Group() };
  G.bikeChassisGroup.add(G.bikeVariantGroups.boxer, G.bikeVariantGroups.avenger);

  G.bikeThirdPersonBody = new THREE.Group();
  G.bikeChassisGroup.add(G.bikeThirdPersonBody);

  const tpVariants: Record<BikeVariant, THREE.Group> = {
    pulsar: new THREE.Group(), boxer: new THREE.Group(), avenger: new THREE.Group(),
  };
  G.bikeThirdPersonBody.add(tpVariants.pulsar, tpVariants.boxer, tpVariants.avenger);
  G.bikeThirdPersonVariants = tpVariants;

  // Прокси-группы крыльев, чтобы сохранить bikeParts.frontFenders[variant].
  const frontFenders: Record<BikeVariant, THREE.Group> = {
    pulsar: new THREE.Group(), boxer: new THREE.Group(), avenger: new THREE.Group(),
  };
  G.bikeChassisGroup.add(frontFenders.pulsar);
  G.bikeVariantGroups.boxer.add(frontFenders.boxer);
  G.bikeVariantGroups.avenger.add(frontFenders.avenger);

  G.bikeVersionGroups = {};
  const versionFenders: THREE.Group[] = [];
  const versionChassis: THREE.Group[] = [];

  for (const [id, spec] of Object.entries(BIKE_SPECS)) {
    spec.id = id;
    const family = spec.family;
    const chassisParent = family === 'pulsar' ? G.bikeChassisGroup : G.bikeVariantGroups[family];
    const chassis = new THREE.Group();
    const tp = new THREE.Group();
    const fender = new THREE.Group();
    chassisParent.add(chassis);
    tpVariants[family].add(tp);
    frontFenders[family].add(fender);

    buildFrame(chassis, spec);
    buildEngine(chassis, spec);
    buildFork(chassis, spec, fender);
    buildTank(tp, spec);
    buildSeatTail(tp, spec);
    buildBars(tp, spec);

    G.bikeVersionGroups[id] = { chassis, tp, fender, family, style: spec.style };
    versionFenders.push(fender);
    versionChassis.push(chassis);
  }

  /* ---------- гонщик ---------- */
  const riderRig = buildDetailedRider('seat');
  const riderGroup = riderRig.group;
  // Сидячая поза на баджадже. Пеший вариант меняет её через applyWalk.
  riderGroup.position.set(0, 0.78, 0.08);
  riderGroup.rotation.x = -0.34;
  riderRig.applyRide();
  riderRig.joints.helmet.rotation.y = Math.PI; // визор вперёд по ходу байка
  G.bikeThirdPersonBody.add(riderGroup);
  G.bikeThirdPersonRider = riderGroup;
  G.bikeThirdPersonRig = riderRig;

  /* ---------- тюнинг ---------- */
  const tuneUpgradedBrakesGroup = new THREE.Group();
  const brakeDiscs: THREE.Mesh[] = [];
  for (const s of SIDES) {
    brakeDiscs.push(cl(G.frontWheelGroup, G.M.chrome, 0.245, 0.245, 0.026, s * 0.105, 0, 0, 'x', 14));
    brakeDiscs.push(cl(G.frontWheelGroup, G.M.goldMetal, 0.16, 0.16, 0.03, s * 0.105, 0, 0, 'x', 10));
    bx(tuneUpgradedBrakesGroup, G.M.goldMetal, 0.08, 0.15, 0.14, s * 0.125, 0.43, -1.3);
  }
  brakeDiscs.push(cl(G.rearWheelGroup, G.M.chrome, 0.21, 0.21, 0.025, 0.135, 0, 0, 'x', 12));
  bx(tuneUpgradedBrakesGroup, G.M.goldMetal, 0.075, 0.12, 0.12, 0.15, 0.44, 0.58);
  tuneUpgradedBrakesGroup.userData = { discs: brakeDiscs };
  G.bikeChassisGroup.add(tuneUpgradedBrakesGroup);

  const tuneZeroFilterGroup = new THREE.Group();
  cl(tuneZeroFilterGroup, G.M.chrome, 0.045, 0.045, 0.18, 0.26, 0.62, -0.46, 'x', 10);
  cl(tuneZeroFilterGroup, G.M.filterRed, 0.062, 0.092, 0.18, 0.35, 0.62, -0.39, 'z', 12);
  cl(tuneZeroFilterGroup, G.M.chrome, 0.064, 0.064, 0.025, 0.35, 0.62, -0.29, 'z', 12);
  G.bikeChassisGroup.add(tuneZeroFilterGroup);

  const tuneCarbReplaceGroup = new THREE.Group();
  bx(tuneCarbReplaceGroup, G.M.chrome, 0.18, 0.18, 0.16, -0.26, 0.62, -0.5);
  bx(tuneCarbReplaceGroup, G.M.copperMetal, 0.15, 0.1, 0.14, -0.26, 0.5, -0.5);
  cl(tuneCarbReplaceGroup, G.M.goldMetal, 0.065, 0.045, 0.1, -0.37, 0.62, -0.5, 'x', 10);
  G.bikeChassisGroup.add(tuneCarbReplaceGroup);

  const tuneCarbScrewMesh = cl(G.bikeChassisGroup, G.M.goldMetal, 0.032, 0.032, 0.09, -0.27, 0.68, -0.38, 'x', 8);

  const tuneIridiumPlugGroup = new THREE.Group();
  bx(tuneIridiumPlugGroup, G.M.iridiumBlue, 0.08, 0.14, 0.08, 0.25, 0.73, -0.68);
  cl(tuneIridiumPlugGroup, G.M.iridiumBlue, 0.018, 0.018, 0.24, 0.25, 0.84, -0.68);
  G.bikeChassisGroup.add(tuneIridiumPlugGroup);

  const tuneSprocketMesh = new THREE.Group();
  cl(tuneSprocketMesh, G.M.goldMetal, 0.24, 0.24, 0.032, -0.14, 0, 0, 'x', 16);
  cl(tuneSprocketMesh, G.M.metalDark, 0.14, 0.14, 0.036, -0.14, 0, 0, 'x', 10);
  G.rearWheelGroup.add(tuneSprocketMesh);

  const tuneChainGuard = bx(G.bikeChassisGroup, G.M.goldMetal, 0.035, 0.09, 0.88, -0.16, 0.44, 0.22);

  const tuneBikeWindshieldExt = new THREE.Group();
  bx(tuneBikeWindshieldExt, G.M.smokedGlass, 0.48, 0.44, 0.035, 0, 1.32, -1.04, -0.44);
  bx(tuneBikeWindshieldExt, G.M.smokedGlass, 0.38, 0.14, 0.032, 0, 1.5, -0.95, -0.3);
  for (const s of SIDES) bx(tuneBikeWindshieldExt, G.M.metalDark, 0.035, 0.24, 0.04, s * 0.18, 1.22, -1.02, -0.44);
  G.bikeChassisGroup.add(tuneBikeWindshieldExt);

  // По умолчанию показываем стартовый Boxer 100 ES.
  for (const [id, data] of Object.entries(G.bikeVersionGroups)) {
    const on = id === 'boxer100es';
    data.chassis.visible = data.tp.visible = data.fender.visible = on;
  }
  for (const [key, style] of Object.entries(G.bikeWheelStyles)) {
    style.front.visible = style.rear.visible = key === 'spokedDrum';
  }
  G.bikeVariantGroups.boxer.visible = true;
  G.bikeVariantGroups.avenger.visible = false;
  tpVariants.pulsar.visible = false;
  tpVariants.boxer.visible = true;
  tpVariants.avenger.visible = false;

  /* ---------- склейка ---------- */
  for (const data of Object.values(G.bikeVersionGroups)) {
    mergeStatic(data.chassis);
    mergeStatic(data.tp);
    mergeStatic(data.fender);
  }
  for (const style of Object.values(G.bikeWheelStyles)) {
    mergeStatic(style.front);
    mergeStatic(style.rear);
  }
  for (const g of [tuneUpgradedBrakesGroup, tuneZeroFilterGroup, tuneCarbReplaceGroup, tuneIridiumPlugGroup, tuneSprocketMesh, tuneBikeWindshieldExt]) {
    mergeStatic(g);
  }
  const wheelKeep: THREE.Object3D[] = [fTire, fRim, rTire, rRim, ...wheelDetailGroups, ...brakeDiscs, tuneSprocketMesh];
  mergeStatic(G.frontWheelGroup, { keep: wheelKeep });
  mergeStatic(G.rearWheelGroup, { keep: wheelKeep });

  return {
    fTire, fRim, rTire, rRim,
    frontFender: versionFenders[0],
    frontFenders,
    allFenders: versionFenders,
    versionFenders,
    versionGroups: G.bikeVersionGroups,
    wheelStyles: G.bikeWheelStyles,
    wheelDetailGroups,
    versionChassis,
    tuneUpgradedBrakesGroup,
    tuneZeroFilterGroup,
    tuneCarbReplaceGroup,
    tuneCarbScrewMesh,
    tuneIridiumPlugGroup,
    tuneSprocketMesh,
    tuneChainGuard,
    tuneBikeWindshieldExt,
  };
}

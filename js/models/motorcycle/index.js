import * as THREE from 'three';
import { G } from '../../state.js';
import { box, cylinder } from '../../geom.js';
import { mergeJoints, mergeStatic } from '../../mergeStatic.js';
import { buildDetailedRider } from '../../outfitRig.js';
import { bx, cl, FRONT_Z, REAR_Z } from './kit.js';
import {
  buildBars, buildEngine, buildFork, buildFrame, buildSeatTail, buildTank, buildWheelStyle
} from './parts.js';
import { BIKE_SPECS } from './specs.js';

/**
 * Мотоциклы игрока. Одна рама и колёса, двенадцать версий в трёх семействах.
 * Версии переключает bike.js через G.bikeVersionGroups.
 */

export function buildMotorcycle() {
  G.bikeChassisGroup = new THREE.Group();
  G.bikeRoot.add(G.bikeChassisGroup);

  G.frontSteerGroup = new THREE.Group();
  G.frontSteerGroup.position.set(0, 0.34, FRONT_Z);
  G.frontWheelGroup = new THREE.Group();
  G.frontSteerGroup.add(G.frontWheelGroup);
  // Передний тормозной суппорт — поворачивается с вилкой, но не крутится с колесом.
  const fCaliper = new THREE.Mesh(box(0.055, 0.11, 0.085), G.M.goldMetal);
  fCaliper.position.set(0.105, 0.06, 0.15);
  G.frontSteerGroup.add(fCaliper);
  const fTire = new THREE.Mesh(cylinder(0.33, 0.33, 0.16, 16), G.playerTireMat);
  fTire.rotation.z = Math.PI / 2;
  fTire.castShadow = true;
  const fRim = new THREE.Mesh(cylinder(0.19, 0.19, 0.17, 12), G.M.metalDark);
  fRim.rotation.z = Math.PI / 2;
  G.frontWheelGroup.add(fTire, fRim);
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(cylinder(0.305, 0.305, 0.03, 16), G.M.rubberDark);
    wall.rotation.z = Math.PI / 2;
    wall.position.x = side * 0.072;
    G.frontWheelGroup.add(wall);
    // Хром-губа боковины.
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.008, 6, 20), G.M.chrome);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = side * 0.088;
    G.frontWheelGroup.add(lip);
  }
  // Центральная протекторная лента и кольцевая канавка.
  const fTread = new THREE.Mesh(cylinder(0.335, 0.335, 0.1, 16), G.playerTreadMat);
  fTread.rotation.z = Math.PI / 2;
  G.frontWheelGroup.add(fTread);
  for (const gx of [-0.03, 0.03]) {
    const fGroove = new THREE.Mesh(new THREE.TorusGeometry(0.337, 0.005, 4, 20), G.M.metalDark);
    fGroove.rotation.y = Math.PI / 2;
    fGroove.position.x = gx;
    G.frontWheelGroup.add(fGroove);
  }
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    const block = new THREE.Mesh(box(0.085, 0.012, 0.03), G.playerTreadMat);
    block.position.set(0, Math.cos(a) * 0.335, Math.sin(a) * 0.335);
    block.rotation.x = a;
    G.frontWheelGroup.add(block);
  }
  G.bikeChassisGroup.add(G.frontSteerGroup);

  G.rearWheelGroup = new THREE.Group();
  G.rearWheelGroup.position.set(0, 0.34, REAR_Z);
  const rTire = new THREE.Mesh(cylinder(0.34, 0.34, 0.22, 16), G.playerTireMat);
  rTire.rotation.z = Math.PI / 2;
  rTire.castShadow = true;
  const rRim = new THREE.Mesh(cylinder(0.2, 0.2, 0.23, 12), G.M.metalDark);
  rRim.rotation.z = Math.PI / 2;
  G.rearWheelGroup.add(rTire, rRim);
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(cylinder(0.315, 0.315, 0.036, 16), G.M.rubberDark);
    wall.rotation.z = Math.PI / 2;
    wall.position.x = side * 0.1;
    G.rearWheelGroup.add(wall);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.008, 6, 20), G.M.chrome);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = side * 0.118;
    G.rearWheelGroup.add(lip);
  }
  const rTread = new THREE.Mesh(cylinder(0.345, 0.345, 0.13, 16), G.playerTreadMat);
  rTread.rotation.z = Math.PI / 2;
  G.rearWheelGroup.add(rTread);
  for (const gx of [-0.045, 0.045]) {
    const rGroove = new THREE.Mesh(new THREE.TorusGeometry(0.347, 0.005, 4, 20), G.M.metalDark);
    rGroove.rotation.y = Math.PI / 2;
    rGroove.position.x = gx;
    G.rearWheelGroup.add(rGroove);
  }
  for (let i = 0; i < 28; i += 1) {
    const a = (i / 28) * Math.PI * 2;
    const block = new THREE.Mesh(box(0.11, 0.012, 0.03), G.playerTreadMat);
    block.position.set(0, Math.cos(a) * 0.345, Math.sin(a) * 0.345);
    block.rotation.x = a;
    G.rearWheelGroup.add(block);
  }
  G.bikeChassisGroup.add(G.rearWheelGroup);
  // Задний тормозной суппорт на маятнике.
  const rCaliper = new THREE.Mesh(box(0.055, 0.09, 0.08), G.M.goldMetal);
  rCaliper.position.set(0.125, 0.42, REAR_Z - 0.14);
  G.bikeChassisGroup.add(rCaliper);

  // Стили колёс: спицы у Boxer, литые у Pulsar/Dominar, круизерные у Avenger.
  const wheelDefs = {
    spokedDrum: { spokes: 6, spokeW: 0.032, spokeD: 0.045, drum: true },
    spokedDisc: { spokes: 6, spokeW: 0.032, spokeD: 0.045, disc: true, drum: true },
    alloy5: { spokes: 5, spokeW: 0.055, spokeD: 0.12, disc: true },
    alloyPerf: { spokes: 5, spokeW: 0.058, spokeD: 0.13, disc: true, perf: true },
    cruiser5: { spokes: 5, spokeW: 0.075, spokeD: 0.15, disc: true, perf: true, whitewall: true }
  };
  G.bikeWheelStyles = {};
  const wheelDetailGroups = [];
  for (const [key, opts] of Object.entries(wheelDefs)) {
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

  const pulsarTp = new THREE.Group();
  const boxerTp = new THREE.Group();
  const avengerTp = new THREE.Group();
  G.bikeThirdPersonBody.add(pulsarTp, boxerTp, avengerTp);
  G.bikeThirdPersonVariants = { pulsar: pulsarTp, boxer: boxerTp, avenger: avengerTp };

  // Прокси-группы крыльев, чтобы сохранить bikeParts.frontFenders[variant].
  const fenderPulsar = new THREE.Group();
  const fenderBoxer = new THREE.Group();
  const fenderAvenger = new THREE.Group();
  G.bikeChassisGroup.add(fenderPulsar);
  G.bikeVariantGroups.boxer.add(fenderBoxer);
  G.bikeVariantGroups.avenger.add(fenderAvenger);
  const frontFenders = { pulsar: fenderPulsar, boxer: fenderBoxer, avenger: fenderAvenger };

  G.bikeVersionGroups = {};
  const versionFenders = [];
  const versionChassis = [];

  for (const [id, spec] of Object.entries(BIKE_SPECS)) {
    spec.id = id;
    const family = spec.family;
    const chassisParent = family === 'pulsar' ? G.bikeChassisGroup : G.bikeVariantGroups[family];
    const tpParent = family === 'pulsar' ? pulsarTp : family === 'boxer' ? boxerTp : avengerTp;

    const chassis = new THREE.Group();
    chassisParent.add(chassis);
    const tp = new THREE.Group();
    tpParent.add(tp);
    const fender = new THREE.Group();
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
  {
    const bigDiscL = new THREE.Mesh(cylinder(0.245, 0.245, 0.026, 14), G.M.chrome);
    bigDiscL.rotation.z = Math.PI / 2;
    bigDiscL.position.x = -0.105;
    const bigDiscR = bigDiscL.clone();
    bigDiscR.position.x = 0.105;
    const innerRingL = new THREE.Mesh(cylinder(0.16, 0.16, 0.03, 10), G.M.goldMetal);
    innerRingL.rotation.z = Math.PI / 2;
    innerRingL.position.x = -0.105;
    const innerRingR = innerRingL.clone();
    innerRingR.position.x = 0.105;
    G.frontWheelGroup.add(bigDiscL, bigDiscR, innerRingL, innerRingR);

    const rearDisc = new THREE.Mesh(cylinder(0.21, 0.21, 0.025, 12), G.M.chrome);
    rearDisc.rotation.z = Math.PI / 2;
    rearDisc.position.x = 0.135;
    G.rearWheelGroup.add(rearDisc);

    const calL = bx(tuneUpgradedBrakesGroup, G.M.goldMetal, 0.08, 0.15, 0.14, -0.125, 0.43, -1.30);
    const calR = calL.clone();
    calR.position.x = 0.125;
    const calRear = bx(tuneUpgradedBrakesGroup, G.M.goldMetal, 0.075, 0.12, 0.12, 0.15, 0.44, 0.58);
    tuneUpgradedBrakesGroup.add(calL, calR, calRear);
    tuneUpgradedBrakesGroup.userData = { discs: [bigDiscL, bigDiscR, innerRingL, innerRingR, rearDisc] };
  }
  G.bikeChassisGroup.add(tuneUpgradedBrakesGroup);

  const tuneZeroFilterGroup = new THREE.Group();
  {
    const intakePipe = new THREE.Mesh(cylinder(0.045, 0.045, 0.18, 10), G.M.chrome);
    intakePipe.rotation.z = Math.PI / 2;
    intakePipe.position.set(0.26, 0.62, -0.46);
    const filterCone = new THREE.Mesh(cylinder(0.062, 0.092, 0.18, 12), G.M.filterRed);
    filterCone.rotation.x = Math.PI / 2;
    filterCone.position.set(0.35, 0.62, -0.39);
    const filterCap = new THREE.Mesh(cylinder(0.064, 0.064, 0.025, 12), G.M.chrome);
    filterCap.rotation.x = Math.PI / 2;
    filterCap.position.set(0.35, 0.62, -0.29);
    tuneZeroFilterGroup.add(intakePipe, filterCone, filterCap);
  }
  G.bikeChassisGroup.add(tuneZeroFilterGroup);

  const tuneCarbReplaceGroup = new THREE.Group();
  {
    const carbBody = bx(tuneCarbReplaceGroup, G.M.chrome, 0.18, 0.18, 0.16, -0.26, 0.62, -0.50);
    bx(tuneCarbReplaceGroup, G.M.copperMetal, 0.15, 0.10, 0.14, -0.26, 0.50, -0.50);
    const bellmouth = new THREE.Mesh(cylinder(0.065, 0.045, 0.10, 10), G.M.goldMetal);
    bellmouth.rotation.z = Math.PI / 2;
    bellmouth.position.set(-0.37, 0.62, -0.50);
    tuneCarbReplaceGroup.add(carbBody, bellmouth);
  }
  G.bikeChassisGroup.add(tuneCarbReplaceGroup);

  const tuneCarbScrewMesh = new THREE.Mesh(cylinder(0.032, 0.032, 0.09, 8), G.M.goldMetal);
  tuneCarbScrewMesh.rotation.z = Math.PI / 2;
  tuneCarbScrewMesh.position.set(-0.27, 0.68, -0.38);
  G.bikeChassisGroup.add(tuneCarbScrewMesh);

  const tuneIridiumPlugGroup = new THREE.Group();
    bx(tuneIridiumPlugGroup, G.M.iridiumBlue, 0.08, 0.14, 0.08, 0.25, 0.73, -0.68);
    cl(tuneIridiumPlugGroup, G.M.iridiumBlue, 0.018, 0.018, 0.24, 0.25, 0.84, -0.68);
  G.bikeChassisGroup.add(tuneIridiumPlugGroup);

  const tuneSprocketMesh = new THREE.Group();
  {
    const mainPlate = new THREE.Mesh(cylinder(0.24, 0.24, 0.032, 16), G.M.goldMetal);
    mainPlate.rotation.z = Math.PI / 2;
    mainPlate.position.x = -0.14;
    const innerCut = new THREE.Mesh(cylinder(0.14, 0.14, 0.036, 10), G.M.metalDark);
    innerCut.rotation.z = Math.PI / 2;
    innerCut.position.x = -0.14;
    tuneSprocketMesh.add(mainPlate, innerCut);
  }
  G.rearWheelGroup.add(tuneSprocketMesh);

  const tuneChainGuard = bx(G.bikeChassisGroup, G.M.goldMetal, 0.035, 0.09, 0.88, -0.16, 0.44, 0.22);

  const tuneBikeWindshieldExt = new THREE.Group();
    bx(tuneBikeWindshieldExt, G.M.smokedGlass, 0.48, 0.44, 0.035, 0, 1.32, -1.04, -0.44);
    bx(tuneBikeWindshieldExt, G.M.smokedGlass, 0.38, 0.14, 0.032, 0, 1.50, -0.95, -0.30);
    bx(tuneBikeWindshieldExt, G.M.metalDark, 0.035, 0.24, 0.04, -0.18, 1.22, -1.02, -0.44);
    bx(tuneBikeWindshieldExt, G.M.metalDark, 0.035, 0.24, 0.04, 0.18, 1.22, -1.02, -0.44);
  G.bikeChassisGroup.add(tuneBikeWindshieldExt);

  // По умолчанию показываем стартовый Boxer 100 ES.
  for (const [id, data] of Object.entries(G.bikeVersionGroups)) {
    const on = id === 'boxer100es';
    data.chassis.visible = on;
    data.tp.visible = on;
    data.fender.visible = on;
  }
  for (const [key, style] of Object.entries(G.bikeWheelStyles)) {
    const on = key === 'spokedDrum';
    style.front.visible = on;
    style.rear.visible = on;
  }
  G.bikeVariantGroups.boxer.visible = true;
  G.bikeVariantGroups.avenger.visible = false;
  pulsarTp.visible = false;
  boxerTp.visible = true;
  avengerTp.visible = false;

  /* ---------- склейка ----------
   * Байк с райдером — около 400 мешей, и рисуется он дважды (сцена и маска
   * размытия). Склеиваем то, что переключается целиком: корпус, бак и крыло
   * каждой версии, каждый стиль колёс, каждую группу тюнинга. Райдер — по
   * суставам (mergeJoints): пеший вариант крутит суставы каждый кадр (applyWalk),
   * склеиваются только коробки внутри сустава. Отдельными остаются
   * шины и обода (их масштабирует модель байка), диски тормозов и звезда
   * (прячутся по одному), стили колёс внутри колеса. */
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
  const wheelKeep = [fTire, fRim, rTire, rRim, ...wheelDetailGroups, ...tuneUpgradedBrakesGroup.userData.discs, tuneSprocketMesh];
  mergeStatic(G.frontWheelGroup, { keep: wheelKeep });
  mergeStatic(G.rearWheelGroup, { keep: wheelKeep });
  const rider = mergeJoints(riderGroup);
  G.riderMergeStats = rider;

  return {
    fTire,
    fRim,
    rTire,
    rRim,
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
    tuneBikeWindshieldExt
  };
}

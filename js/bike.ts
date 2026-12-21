import * as THREE from 'three';
import { isWalkerBike } from './engine/ride/walker.js';
import type { BikeStats } from './game-state.d.ts';
import { G } from './state.js';
import {
  bikeThirdPersonRider,
  bikeThirdPersonRig,
  bikeThirdPersonVariants,
  bikeVariantGroups,
  buildMotorcycle,
  frontSteerGroup,
  frontWheelGroup,
  rearWheelGroup,
} from './models/motorcycle/index.js';
import { buildQuteExterior, quteWheels } from './models/qute.js';
import {
  avengerCockpitGroup,
  avengerCockpitTankGroup,
  bikeCockpitDashScreen,
  bikeCockpitGroup,
  bikeCockpitHandlebarGroup,
  bikeCockpitTankGroup,
  boxerCockpitGroup,
  boxerCockpitTankGroup,
  buildCockpits,
  dominarCockpitGroup,
  dominarCockpitTankGroup,
  pulsarCockpitGroup,
  roundDashBezelGroup,
} from './models/cockpit.js';
import { getBikeTuningRecord, selectedBike } from './catalog.js';

export let dashCtx: CanvasRenderingContext2D;

export let yuraUnderGlowLight: THREE.PointLight;

export let tankMat: THREE.MeshStandardMaterial;

export let tailLightBrakeMat: THREE.MeshStandardMaterial;

export let dashTex: THREE.CanvasTexture;

export let bikeSpotLights: THREE.SpotLight[];

export let bikeParts: ReturnType<typeof import('./models/motorcycle/index.ts').buildMotorcycle>;

export let accentMat: THREE.MeshStandardMaterial;

export let playerTreadMat: THREE.MeshStandardMaterial | undefined;

export let playerTireMat: THREE.MeshStandardMaterial | undefined;

/** Шаги, которые собирает init вместе с мешами и текстурами (живые привязки ESM). */
export let applyBikeVariant: (bike?: BikeStats) => void = () => {
  throw new Error('applyBikeVariant: модуль не инициализирован');
};
export let applyVisualTuningToModel: () => void = () => {
  throw new Error('applyVisualTuningToModel: модуль не инициализирован');
};

export function initBike(): void {
  /* =========================================================================
   * 10. ТРАНСПОРТ ИГРОКА: СБОРКА МОТОЦИКЛА, QUTE И КОКПИТА
   * ========================================================================= */
  G.bikeRoot = new THREE.Group();
  G.scene.add(G.bikeRoot);

  tankMat = new THREE.MeshStandardMaterial({ color: 0xcbd0d6, roughness: 0.25, metalness: 0.55, envMapIntensity: 1.4 });
  accentMat = new THREE.MeshStandardMaterial({ color: 0xd9363e, roughness: 0.32, metalness: 0.35 });
  tailLightBrakeMat = new THREE.MeshStandardMaterial({ color: 0xff1744, emissive: 0xd50000, emissiveIntensity: 1.4 });

  // Отдельные материалы шин игрока: кастомизация меняет им map протектора,
  // не задевая колёса трафика, кокпита и кузова.
  playerTireMat = G.M.rubber.clone();
  playerTreadMat = G.M.rubberDark.clone();
  for (const m of [tankMat, accentMat, tailLightBrakeMat, playerTireMat, playerTreadMat]) {
    m.userData.noPalette = true;
  }

  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 512;
  dashCanvas.height = 256;
  const ctx = dashCanvas.getContext('2d');
  if (!ctx) throw new Error('Нет 2D-контекста для приборной панели');
  dashCtx = ctx;
  dashTex = new THREE.CanvasTexture(dashCanvas);
  dashTex.colorSpace = THREE.SRGBColorSpace;

  const bike = buildMotorcycle();
  bikeParts = bike;
  const qute = buildQuteExterior();
  const pit = buildCockpits();

  bikeSpotLights = [];
  for (const lx of [-0.28, 0.28]) {
    const sp = new THREE.SpotLight(0xfff6d6, 2.5, 95, Math.PI / 5.0, 0.62, 1.35);
    sp.position.set(lx, 0.92, -1.55);
    sp.target.position.set(lx * 1.5, 0.0, -38);
    G.bikeRoot.add(sp);
    G.bikeRoot.add(sp.target);
    bikeSpotLights.push(sp);
  }

  yuraUnderGlowLight = new THREE.PointLight(0x00e5ff, 0, 9.5, 1.8);
  yuraUnderGlowLight.position.set(0, 0.35, -0.3);
  G.bikeRoot.add(yuraUnderGlowLight);

  // Переключение внешнего вида мотоцикла: Pulsar (базовая модель), Boxer или Avenger.
  // Общие колёса/двигатель/тюнинг остаются на месте — меняются только обвесы и посадка.
  function applyBikeVariantImpl(selected = selectedBike()): void {
    const isWalker = isWalkerBike(selected);
    const variant = selected.variant || 'pulsar';
    const isBoxer = variant === 'boxer';
    const isAvenger = variant === 'avenger';
    const hudStyle = selected.hudStyle || 'digital';
    const version = bike.versionGroups[selected.id] || bike.versionGroups.ns125;

    for (const data of Object.values(bike.versionGroups)) {
      const on = data === version;
      data.chassis.visible = on;
      data.tp.visible = on;
      data.fender.visible = on;
    }
    if (bike.wheelStyles && version) {
      for (const [key, style] of Object.entries(bike.wheelStyles)) {
        const on = key === version.style;
        style.front.visible = on;
        style.rear.visible = on;
      }
    }

    if (bikeVariantGroups) {
      bikeVariantGroups.boxer.visible = isBoxer;
      bikeVariantGroups.avenger.visible = isAvenger;
    }
    if (bikeThirdPersonVariants) {
      bikeThirdPersonVariants.pulsar.visible = !isBoxer && !isAvenger;
      bikeThirdPersonVariants.boxer.visible = isBoxer;
      bikeThirdPersonVariants.avenger.visible = isAvenger;
    }
    if (bikeThirdPersonRider) {
      // Гонщик — часть третьего лица; в кокпите его скрывает родительская
      // группа bikeThirdPersonBody. Флаг сбрасываем, чтобы после отладки или
      // переключения вида райдер не остался невидимым.
      bikeThirdPersonRider.visible = true;
      if (isWalker) {
        // Без мотоцикла райдер стоит на дороге и бежит: поза и высота другие.
        bikeThirdPersonRider.position.set(0, 0, 0);
        bikeThirdPersonRider.rotation.x = 0;
        bikeThirdPersonRig.applyWalk(0);
      } else {
        bikeThirdPersonRider.position.set(0, isAvenger ? -0.2 : 0, isAvenger ? 0.08 : 0);
        bikeThirdPersonRider.rotation.x = isAvenger ? 0.08 : 0;
        bikeThirdPersonRig.applyRide();
      }
    }

    if (bikeSpotLights) {
      for (const light of bikeSpotLights) light.visible = !isWalker;
    }

    // У пешего варианта остаётся только райдер: рама, колёса, обвесы и
    // кокпит прячутся, чтобы не было «мотоцикла без мотоцикла».
    if (isWalker) {
      for (const data of Object.values(bike.versionGroups)) {
        data.chassis.visible = false;
        data.tp.visible = false;
        data.fender.visible = false;
      }
      if (bike.wheelStyles) {
        for (const style of Object.values(bike.wheelStyles)) {
          style.front.visible = false;
          style.rear.visible = false;
        }
      }
      // Сами шины живут вне стилей колёс: прячем обе корневые группы.
      frontSteerGroup.visible = false;
      frontWheelGroup.visible = false;
      rearWheelGroup.visible = false;
      if (bikeVariantGroups) {
        bikeVariantGroups.boxer.visible = false;
        bikeVariantGroups.avenger.visible = false;
      }
      if (bikeThirdPersonVariants) {
        bikeThirdPersonVariants.pulsar.visible = false;
        bikeThirdPersonVariants.boxer.visible = false;
        bikeThirdPersonVariants.avenger.visible = false;
      }
      for (const fender of bike.allFenders) fender.visible = false;
      for (const fender of Object.values(bike.frontFenders)) fender.visible = false;
      frontSteerGroup.position.z = -1.42;
      frontWheelGroup.position.z = 0;
      for (const group of [
        bikeCockpitGroup,
        bikeCockpitHandlebarGroup,
        pulsarCockpitGroup,
        avengerCockpitGroup,
        boxerCockpitGroup,
        dominarCockpitGroup,
        bikeCockpitTankGroup,
        boxerCockpitTankGroup,
        avengerCockpitTankGroup,
        dominarCockpitTankGroup,
      ]) {
        if (group) group.visible = false;
      }
      return;
    }

    frontSteerGroup.visible = true;
    frontWheelGroup.visible = true;
    rearWheelGroup.visible = true;

    // У Avenger длинная вилка выносит переднее колесо (вместе с поворотной группой) вперёд.
    // Внутри frontSteerGroup само колесо всегда в локальном нуле, чтобы не удваивать FRONT_Z.
    frontSteerGroup.position.z = isAvenger ? -1.78 : -1.42;
    frontWheelGroup.position.z = 0;
    if (version) {
      bike.frontFender = version.fender;
      for (const fender of bike.allFenders) fender.visible = fender === version.fender;
    }
    for (const [key, fender] of Object.entries(bike.frontFenders)) {
      fender.visible = key === variant;
    }

    // Ветровое стекло не должно «висеть в воздухе» над длинной вилкой.
    const isDominar = selected.id === 'dominar400' || selected.id === 'dominar250' || selected.id === 'dominar1000';
    bike.tuneBikeWindshieldExt.position.set(0, isAvenger ? -0.08 : 0, isAvenger ? -0.12 : 0);
    bike.tuneBikeWindshieldExt.scale.set(1, isAvenger ? 1.2 : 1, 1);

    if (bikeCockpitHandlebarGroup) {
      bikeCockpitHandlebarGroup.visible = !isAvenger && !isBoxer;
    }
    if (pulsarCockpitGroup) {
      pulsarCockpitGroup.visible = !isBoxer && !isAvenger && !isDominar;
    }
    avengerCockpitGroup.visible = isAvenger;
    boxerCockpitGroup.visible = isBoxer;
    dominarCockpitGroup.visible = isDominar;
    bikeCockpitTankGroup.visible = !isBoxer && !isAvenger && !isDominar;
    boxerCockpitTankGroup.visible = isBoxer;
    avengerCockpitTankGroup.visible = isAvenger;
    dominarCockpitTankGroup.visible = isDominar;
    // Приборка общая: и цифровая, и аналоговая рисуются в один dashTex,
    // поэтому экран не скрываем — переключается только стиль отрисовки в camera/dashboard.ts.
    bikeCockpitDashScreen.visible = true;
    roundDashBezelGroup.visible = hudStyle === 'round';
  }

  function applyVisualTuningToModelImpl(): void {
    applyBikeVariant();
    const discs = (bike.tuneUpgradedBrakesGroup.userData.discs as THREE.Object3D[] | undefined) ?? [];
    if (isWalkerBike(selectedBike())) {
      for (const group of [
        bike.tuneUpgradedBrakesGroup,
        bike.tuneZeroFilterGroup,
        bike.tuneCarbReplaceGroup,
        bike.tuneCarbScrewMesh,
        bike.tuneIridiumPlugGroup,
        bike.tuneSprocketMesh,
        bike.tuneChainGuard,
        bike.tuneBikeWindshieldExt,
      ]) {
        if (group) group.visible = false;
      }
      for (const disc of discs) disc.visible = false;
      if (pit.tuneBikeWindshieldCockpit) pit.tuneBikeWindshieldCockpit.visible = false;
      return;
    }
    const installed = new Set(getBikeTuningRecord(G.selectedBikeId).installed);
    const hasFilter = installed.has('zero_filter');
    const hasCarb = installed.has('carb_replace');
    const hasCarbTune = installed.has('carb_tune');
    const hasIridium = installed.has('iridium_plugs');
    const hasSprocket = installed.has('speed_sprocket');
    const hasWideTires = installed.has('wide_tires');
    const hasWindshield = installed.has('windshield');
    const hasBrakes = installed.has('new_brakes');

    bike.tuneBikeWindshieldExt.visible = hasWindshield;
    pit.tuneBikeWindshieldCockpit.visible = hasWindshield;
    qute.quteWindshieldExtMesh.material = hasWindshield ? G.M.smokedGlass : G.M.glassWindow;
    pit.quteCockpitWindshieldMesh.material = hasWindshield ? G.M.smokedGlass : G.M.glassWindow;
    qute.quteSmokedDeflectorExt.visible = hasWindshield;

    const tireScaleX = hasWideTires ? 1.52 : 1.0;
    bike.fTire.scale.set(tireScaleX, 1, 1);
    bike.fRim.scale.set(tireScaleX * 0.92, 1, 1);
    bike.rTire.scale.set(tireScaleX * 1.08, 1, 1);
    bike.rRim.scale.set(tireScaleX * 0.95, 1, 1);
    const fenderScale = hasWideTires ? 1.38 : 1.0;
    for (const fender of bike.allFenders) fender.scale.set(fenderScale, 1, 1);
    for (const qw of quteWheels) qw.scale.set(hasWideTires ? 1.44 : 1.0, 1, 1);

    bike.tuneUpgradedBrakesGroup.visible = hasBrakes;
    for (const dm of discs) dm.visible = hasBrakes;
    pit.tuneBikeMasterCylCockpit.visible = hasBrakes;

    bike.tuneZeroFilterGroup.visible = hasFilter;
    bike.tuneCarbReplaceGroup.visible = hasCarb;
    bike.tuneCarbScrewMesh.visible = hasCarbTune;
    bike.tuneIridiumPlugGroup.visible = hasIridium;
    bike.tuneSprocketMesh.visible = hasSprocket;
    bike.tuneChainGuard.visible = hasSprocket;
  }
  applyBikeVariant = applyBikeVariantImpl;
  applyVisualTuningToModel = applyVisualTuningToModelImpl;
}

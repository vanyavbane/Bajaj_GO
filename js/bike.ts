import * as THREE from 'three';
import { isWalkerBike } from './engine/ride/walker.js';
import { G } from './state.js';
import { buildMotorcycle } from './models/motorcycle/index.js';
import { buildQuteExterior } from './models/qute.js';
import { buildCockpits } from './models/cockpit.js';

export function initBike(): void {
  /* =========================================================================
   * 10. ТРАНСПОРТ ИГРОКА: СБОРКА МОТОЦИКЛА, QUTE И КОКПИТА
   * ========================================================================= */
  G.bikeRoot = new THREE.Group();
  G.scene.add(G.bikeRoot);

  G.tankMat = new THREE.MeshStandardMaterial({ color: 0xcbd0d6, roughness: 0.25, metalness: 0.55, envMapIntensity: 1.4 });
  G.accentMat = new THREE.MeshStandardMaterial({ color: 0xd9363e, roughness: 0.32, metalness: 0.35 });
  G.tailLightBrakeMat = new THREE.MeshStandardMaterial({ color: 0xff1744, emissive: 0xd50000, emissiveIntensity: 1.4 });

  // Отдельные материалы шин игрока: кастомизация меняет им map протектора,
  // не задевая колёса трафика, кокпита и кузова.
  G.playerTireMat = G.M.rubber.clone();
  G.playerTreadMat = G.M.rubberDark.clone();
  for (const m of [G.tankMat, G.accentMat, G.tailLightBrakeMat, G.playerTireMat, G.playerTreadMat]) {
    m.userData.noPalette = true;
  }

  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 512;
  dashCanvas.height = 256;
  const dashCtx = dashCanvas.getContext('2d');
  if (!dashCtx) throw new Error('Нет 2D-контекста для приборной панели');
  G.dashCtx = dashCtx;
  G.dashTex = new THREE.CanvasTexture(dashCanvas);
  G.dashTex.colorSpace = THREE.SRGBColorSpace;

  const bike = buildMotorcycle();
  G.bikeParts = bike;
  const qute = buildQuteExterior();
  const pit = buildCockpits();

  G.bikeSpotLights = [];
  for (const lx of [-0.28, 0.28]) {
    const sp = new THREE.SpotLight(0xfff6d6, 2.5, 95, Math.PI / 5.0, 0.62, 1.35);
    sp.position.set(lx, 0.92, -1.55);
    sp.target.position.set(lx * 1.5, 0.0, -38);
    G.bikeRoot.add(sp);
    G.bikeRoot.add(sp.target);
    G.bikeSpotLights.push(sp);
  }

  G.yuraUnderGlowLight = new THREE.PointLight(0x00e5ff, 0, 9.5, 1.8);
  G.yuraUnderGlowLight.position.set(0, 0.35, -0.3);
  G.bikeRoot.add(G.yuraUnderGlowLight);

  // Переключение внешнего вида мотоцикла: Pulsar (базовая модель), Boxer или Avenger.
  // Общие колёса/двигатель/тюнинг остаются на месте — меняются только обвесы и посадка.
  function applyBikeVariant(selected = G.selectedBike()): void {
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

    if (G.bikeVariantGroups) {
      G.bikeVariantGroups.boxer.visible = isBoxer;
      G.bikeVariantGroups.avenger.visible = isAvenger;
    }
    if (G.bikeThirdPersonVariants) {
      G.bikeThirdPersonVariants.pulsar.visible = !isBoxer && !isAvenger;
      G.bikeThirdPersonVariants.boxer.visible = isBoxer;
      G.bikeThirdPersonVariants.avenger.visible = isAvenger;
    }
    if (G.bikeThirdPersonRider) {
      // Гонщик — часть третьего лица; в кокпите его скрывает родительская
      // группа bikeThirdPersonBody. Флаг сбрасываем, чтобы после отладки или
      // переключения вида райдер не остался невидимым.
      G.bikeThirdPersonRider.visible = true;
      if (isWalker) {
        // Без мотоцикла райдер стоит на дороге и бежит: поза и высота другие.
        G.bikeThirdPersonRider.position.set(0, 0, 0);
        G.bikeThirdPersonRider.rotation.x = 0;
        if (G.bikeThirdPersonRig) G.bikeThirdPersonRig.applyWalk(0);
      } else {
        G.bikeThirdPersonRider.position.set(0, isAvenger ? -0.2 : 0, isAvenger ? 0.08 : 0);
        G.bikeThirdPersonRider.rotation.x = isAvenger ? 0.08 : 0;
        if (G.bikeThirdPersonRig) G.bikeThirdPersonRig.applyRide();
      }
    }

    if (G.bikeSpotLights) {
      for (const light of G.bikeSpotLights) light.visible = !isWalker;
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
      if (G.frontSteerGroup) G.frontSteerGroup.visible = false;
      if (G.frontWheelGroup) G.frontWheelGroup.visible = false;
      if (G.rearWheelGroup) G.rearWheelGroup.visible = false;
      if (G.bikeVariantGroups) {
        G.bikeVariantGroups.boxer.visible = false;
        G.bikeVariantGroups.avenger.visible = false;
      }
      if (G.bikeThirdPersonVariants) {
        G.bikeThirdPersonVariants.pulsar.visible = false;
        G.bikeThirdPersonVariants.boxer.visible = false;
        G.bikeThirdPersonVariants.avenger.visible = false;
      }
      for (const fender of bike.allFenders) fender.visible = false;
      for (const fender of Object.values(bike.frontFenders)) fender.visible = false;
      if (G.frontSteerGroup) G.frontSteerGroup.position.z = -1.42;
      G.frontWheelGroup.position.z = 0;
      for (const group of [
        G.bikeCockpitGroup, G.bikeCockpitHandlebarGroup, G.pulsarCockpitGroup,
        G.avengerCockpitGroup, G.boxerCockpitGroup, G.dominarCockpitGroup,
        G.bikeCockpitTankGroup, G.boxerCockpitTankGroup, G.avengerCockpitTankGroup,
        G.dominarCockpitTankGroup,
      ]) {
        if (group) group.visible = false;
      }
      return;
    }

    if (G.frontSteerGroup) G.frontSteerGroup.visible = true;
    if (G.frontWheelGroup) G.frontWheelGroup.visible = true;
    if (G.rearWheelGroup) G.rearWheelGroup.visible = true;

    // У Avenger длинная вилка выносит переднее колесо (вместе с поворотной группой) вперёд.
    // Внутри frontSteerGroup само колесо всегда в локальном нуле, чтобы не удваивать FRONT_Z.
    if (G.frontSteerGroup) G.frontSteerGroup.position.z = isAvenger ? -1.78 : -1.42;
    G.frontWheelGroup.position.z = 0;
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

    if (G.bikeCockpitHandlebarGroup) {
      G.bikeCockpitHandlebarGroup.visible = !isAvenger && !isBoxer;
    }
    if (G.pulsarCockpitGroup) {
      G.pulsarCockpitGroup.visible = !isBoxer && !isAvenger && !isDominar;
    }
    if (G.avengerCockpitGroup) G.avengerCockpitGroup.visible = isAvenger;
    if (G.boxerCockpitGroup) G.boxerCockpitGroup.visible = isBoxer;
    if (G.dominarCockpitGroup) G.dominarCockpitGroup.visible = isDominar;
    if (G.bikeCockpitTankGroup) G.bikeCockpitTankGroup.visible = !isBoxer && !isAvenger && !isDominar;
    if (G.boxerCockpitTankGroup) G.boxerCockpitTankGroup.visible = isBoxer;
    if (G.avengerCockpitTankGroup) G.avengerCockpitTankGroup.visible = isAvenger;
    if (G.dominarCockpitTankGroup) G.dominarCockpitTankGroup.visible = isDominar;
    // Приборка общая: и цифровая, и аналоговая рисуются в один G.dashTex,
    // поэтому экран не скрываем — переключается только стиль отрисовки в camera/dashboard.ts.
    G.bikeCockpitDashScreen.visible = true;
    if (G.roundDashBezelGroup) G.roundDashBezelGroup.visible = hudStyle === 'round';
  }

  function applyVisualTuningToModel(): void {
    applyBikeVariant();
    const discs = (bike.tuneUpgradedBrakesGroup.userData.discs as THREE.Object3D[] | undefined) ?? [];
    if (isWalkerBike(G.selectedBike())) {
      for (const group of [
        bike.tuneUpgradedBrakesGroup, bike.tuneZeroFilterGroup, bike.tuneCarbReplaceGroup,
        bike.tuneCarbScrewMesh, bike.tuneIridiumPlugGroup, bike.tuneSprocketMesh,
        bike.tuneChainGuard, bike.tuneBikeWindshieldExt,
      ]) {
        if (group) group.visible = false;
      }
      for (const disc of discs) disc.visible = false;
      if (pit.tuneBikeWindshieldCockpit) pit.tuneBikeWindshieldCockpit.visible = false;
      return;
    }
    const installed = new Set(G.getBikeTuningRecord(G.selectedBikeId).installed);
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
    for (const qw of G.quteWheels) qw.scale.set(hasWideTires ? 1.44 : 1.0, 1, 1);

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
  G.applyBikeVariant = applyBikeVariant;
  G.applyVisualTuningToModel = applyVisualTuningToModel;
}

import * as THREE from 'three';
import { isWalkerBike } from './engine/ride/walker.js';
import type { BikeStats } from './game-state.d.ts';
import { initVolumetricBeams } from './render/volumetricBeams.js';
import { G } from './state.js';
import {
  bikeChassisGroup,
  bikeThirdPersonRig,
  bikeThirdPersonRider,
  buildMotorcycle,
  showBikeVersion,
} from './models/motorcycle/index.js';
import { buildQuteExterior, quteWheels } from './models/qute.js';
import {
  avengerCockpitGroup,
  bikeCockpitHandlebarGroup,
  boxerCockpitGroup,
  dominarCockpitGroup,
  pulsarCockpitGroup,
  roundDashBezelGroup,
} from './models/cockpit/bikes.js';
import { buildCockpits } from './models/cockpit/index.js';
import { getBikeTuningRecord, selectedBike } from './catalog.js';
import { accentMat, initPlayerMaterials, tankMat } from './models/playerMaterials.js';
import { createContactShadow } from './render/sceneAccents.js';

export let yuraUnderGlowLight: THREE.PointLight;

export let bikeSpotLights: THREE.SpotLight[];

let parts: {
  bike: ReturnType<typeof buildMotorcycle>;
  qute: ReturnType<typeof buildQuteExterior>;
  pit: ReturnType<typeof buildCockpits>;
};

export function initBike(): void {
  /* =========================================================================
   * 10. ТРАНСПОРТ ИГРОКА: СБОРКА МОТОЦИКЛА, QUTE И КОКПИТА
   * ========================================================================= */
  G.bikeRoot = new THREE.Group();
  G.scene.add(G.bikeRoot);
  const playerShadow = createContactShadow(1.75, 3.25);
  playerShadow.userData.baseWidth = playerShadow.scale.x;
  playerShadow.userData.baseLength = playerShadow.scale.y;
  G.bikeRoot.add(playerShadow);

  initPlayerMaterials();

  parts = { bike: buildMotorcycle(), qute: buildQuteExterior(), pit: buildCockpits() };

  bikeSpotLights = [];
  for (const lx of [-0.28, 0.28]) {
    const sp = new THREE.SpotLight(0xfff6d6, 2.5, 95, Math.PI / 5.0, 0.62, 1.35);
    sp.position.set(lx, 0.92, -1.55);
    sp.target.position.set(lx * 1.5, 0.0, -38);
    G.bikeRoot.add(sp);
    G.bikeRoot.add(sp.target);
    bikeSpotLights.push(sp);
  }
  initVolumetricBeams(G.bikeRoot, bikeSpotLights);

  yuraUnderGlowLight = new THREE.PointLight(0x00e5ff, 0, 9.5, 1.8);
  yuraUnderGlowLight.position.set(0, 0.35, -0.3);
  G.bikeRoot.add(yuraUnderGlowLight);
}

/** Приводит модели игрока к технике из каталога: версия, посадка, кокпит, купленный тюнинг. */
export function dressPlayerVehicle(bike: BikeStats = selectedBike()): void {
  // Кузов и кокпит используют общий материал: красим его при каждом выборе техники.
  // Иначе все версии остаются в базовом светло-сером цвете tankMat.
  tankMat.color.setHex(bike.color);
  accentMat.color.setHex(bike.accent);
  const isWalker = isWalkerBike(bike);
  for (const light of bikeSpotLights) light.visible = !isWalker;
  bikeChassisGroup.visible = !isWalker;
  if (isWalker) {
    bikeThirdPersonRider.position.set(0, 0, 0);
    bikeThirdPersonRig.walk(0);
    return;
  }
  showBikeVersion(bike.id);
  showCockpit(bike);
  showTuning(bike.id);
}

function showCockpit(bike: BikeStats): void {
  const isBoxer = bike.variant === 'boxer';
  const isAvenger = bike.variant === 'avenger';
  const isDominar = bike.id.startsWith('dominar');
  const isPulsar = !isBoxer && !isAvenger && !isDominar;
  bikeCockpitHandlebarGroup.visible = isPulsar || isDominar;
  pulsarCockpitGroup.visible = isPulsar;
  boxerCockpitGroup.visible = isBoxer;
  avengerCockpitGroup.visible = isAvenger;
  dominarCockpitGroup.visible = isDominar;
  // Цифровая и аналоговая приборки рисуются в один dashTex, меняется только ободок.
  roundDashBezelGroup.visible = bike.hudStyle === 'round';
}

function showTuning(bikeId: string): void {
  const { bike, qute, pit } = parts;
  const installed = new Set(Object.keys(getBikeTuningRecord(bikeId).installed));
  for (const [id, groups] of Object.entries(bike.tuning)) for (const g of groups) g.visible = installed.has(id);

  const hasWindshield = installed.has('windshield');
  const glass = hasWindshield ? G.M.smokedGlass : G.M.glassWindow;
  pit.visor.visible = hasWindshield;
  qute.windshield.material = glass;
  pit.quteWindshield.material = glass;
  qute.deflector.visible = hasWindshield;
  pit.brakeCylinder.visible = installed.has('new_brakes');

  const wide = installed.has('wide_tires');
  const tire = wide ? 1.52 : 1;
  bike.fTire.scale.x = tire;
  bike.fRim.scale.x = tire * 0.92;
  bike.rTire.scale.x = tire * 1.08;
  bike.rRim.scale.x = tire * 0.95;
  for (const fender of bike.fenders) fender.scale.x = wide ? 1.38 : 1;
  for (const wheel of quteWheels) wheel.scale.x = wide ? 1.44 : 1;
}

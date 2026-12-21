import * as THREE from 'three';
import { isWalkerBike } from './engine/ride/walker.js';
import type { BikeStats } from './game-state.d.ts';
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
  avengerCockpitTankGroup,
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

export let accentMat: THREE.MeshStandardMaterial;

export let playerTreadMat: THREE.MeshStandardMaterial | undefined;

export let playerTireMat: THREE.MeshStandardMaterial | undefined;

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

  yuraUnderGlowLight = new THREE.PointLight(0x00e5ff, 0, 9.5, 1.8);
  yuraUnderGlowLight.position.set(0, 0.35, -0.3);
  G.bikeRoot.add(yuraUnderGlowLight);
}

/** Приводит модели игрока к технике из каталога: версия, посадка, кокпит, купленный тюнинг. */
export function dressPlayerVehicle(bike: BikeStats = selectedBike()): void {
  const isWalker = isWalkerBike(bike);
  for (const light of bikeSpotLights) light.visible = !isWalker;
  bikeChassisGroup.visible = !isWalker;
  if (isWalker) {
    bikeThirdPersonRider.position.set(0, 0, 0);
    bikeThirdPersonRig.applyWalk(0);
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
  bikeCockpitTankGroup.visible = isPulsar;
  boxerCockpitTankGroup.visible = isBoxer;
  avengerCockpitTankGroup.visible = isAvenger;
  dominarCockpitTankGroup.visible = isDominar;
  // Цифровая и аналоговая приборки рисуются в один dashTex, меняется только ободок.
  roundDashBezelGroup.visible = bike.hudStyle === 'round';
}

function showTuning(bikeId: string): void {
  const { bike, qute, pit } = parts;
  const installed = new Set(getBikeTuningRecord(bikeId).installed);
  for (const [id, groups] of Object.entries(bike.tuning)) for (const g of groups) g.visible = installed.has(id);

  const hasWindshield = installed.has('windshield');
  const glass = hasWindshield ? G.M.smokedGlass : G.M.glassWindow;
  pit.tuneBikeWindshieldCockpit.visible = hasWindshield;
  qute.quteWindshieldExtMesh.material = glass;
  pit.quteCockpitWindshieldMesh.material = glass;
  qute.quteSmokedDeflectorExt.visible = hasWindshield;
  pit.tuneBikeMasterCylCockpit.visible = installed.has('new_brakes');

  const wide = installed.has('wide_tires');
  const tire = wide ? 1.52 : 1;
  bike.fTire.scale.x = tire;
  bike.fRim.scale.x = tire * 0.92;
  bike.rTire.scale.x = tire * 1.08;
  bike.rRim.scale.x = tire * 0.95;
  for (const fender of bike.fenders) fender.scale.x = wide ? 1.38 : 1;
  for (const wheel of quteWheels) wheel.scale.x = wide ? 1.44 : 1;
}

import * as THREE from 'three';
import { BIKE_FAMILY_META, type LootItemDef } from '../engine/world/loot.js';
import type { SparePartVariant } from '../engine/world/sparePart.js';
import { box, cylinder } from '../geom.js';
import { mergeStatic } from '../mergeStatic.js';
import { G } from '../state.js';

export interface LootPickupModel {
  group: THREE.Group;
  spinGroup: THREE.Group;
  scrapGroup: THREE.Group;
  familyGroup: THREE.Group;
  rareGroup: THREE.Group;
  halo: THREE.Mesh;
  beacon: THREE.Mesh;
  scrapMat: THREE.MeshLambertMaterial;
  scrapDarkMat: THREE.MeshLambertMaterial;
  metalMat: THREE.MeshLambertMaterial;
  accentMat: THREE.MeshLambertMaterial;
  rareBodyMat: THREE.MeshLambertMaterial;
  rareTrimMat: THREE.MeshLambertMaterial;
  haloMat: THREE.MeshBasicMaterial;
  beaconMat: THREE.MeshBasicMaterial;
}

const WEATHER_COLORS: Readonly<Record<SparePartVariant, { base: number; dark: number; emissive: number }>> = {
  rusty: { base: 0x8a5838, dark: 0x5c3723, emissive: 0x2a1208 },
  dusty: { base: 0x97866f, dark: 0x6a5d4b, emissive: 0x1d160e },
  clean: { base: 0x9eaab5, dark: 0x687480, emissive: 0x10161d },
};

const RARE_GOLD = 0xffc83d;
const SCRAP_RING = 0xc47a44;

let sharedHaloGeo: THREE.RingGeometry | null = null;
let sharedBeaconGeo: THREE.CylinderGeometry | null = null;

function haloGeo(): THREE.RingGeometry {
  if (!sharedHaloGeo) {
    sharedHaloGeo = new THREE.RingGeometry(0.56, 0.8, 20);
    sharedHaloGeo.rotateX(-Math.PI / 2);
  }
  return sharedHaloGeo;
}

function beaconGeo(): THREE.CylinderGeometry {
  if (!sharedBeaconGeo) {
    sharedBeaconGeo = new THREE.CylinderGeometry(0.16, 0.56, 2.6, 12, 1, true);
  }
  return sharedBeaconGeo;
}

function buildScrapGroup(baseMat: THREE.MeshLambertMaterial, darkMat: THREE.MeshLambertMaterial): THREE.Group {
  const g = new THREE.Group();

  // Мятая труба глушителя / обломок.
  const pipe = new THREE.Mesh(cylinder(0.16, 0.14, 0.86, 8), baseMat);
  pipe.rotation.z = Math.PI / 2 - 0.28;
  pipe.rotation.y = 0.4;
  pipe.position.set(0, 0.34, 0);
  pipe.castShadow = true;
  g.add(pipe);

  // Крупная гайка / болт.
  const nut = new THREE.Mesh(cylinder(0.24, 0.24, 0.14, 6), darkMat);
  nut.position.set(-0.24, 0.22, 0.18);
  nut.rotation.x = 0.45;
  nut.castShadow = true;
  g.add(nut);

  // Металлическая пластина / кронштейн.
  const plate = new THREE.Mesh(box(0.46, 0.08, 0.28), darkMat);
  plate.position.set(0.18, 0.48, -0.14);
  plate.rotation.set(0.35, 0.6, -0.25);
  plate.castShadow = true;
  g.add(plate);

  return g;
}

function buildFamilyGroup(metalMat: THREE.MeshLambertMaterial, accentMat: THREE.MeshLambertMaterial): THREE.Group {
  const g = new THREE.Group();

  // Шестерня привода с цветным сердечником линейки.
  const gear = new THREE.Mesh(cylinder(0.44, 0.44, 0.13, 12), metalMat);
  gear.rotation.x = Math.PI / 2;
  gear.position.y = 0.52;
  gear.castShadow = true;
  g.add(gear);

  const hub = new THREE.Mesh(cylinder(0.2, 0.2, 0.17, 12), accentMat);
  hub.rotation.x = Math.PI / 2;
  hub.position.y = 0.52;
  g.add(hub);

  for (let i = 0; i < 6; i++) {
    const tooth = new THREE.Mesh(box(0.14, 0.13, 0.17), metalMat);
    const a = (i / 6) * Math.PI * 2;
    tooth.position.set(Math.cos(a) * 0.44, 0.52, Math.sin(a) * 0.44);
    tooth.rotation.y = a;
    tooth.castShadow = true;
    g.add(tooth);
  }

  // Гаечный ключ по диагонали.
  const wrench = new THREE.Mesh(box(0.18, 0.09, 0.96), accentMat);
  wrench.position.set(0.2, 0.62, 0);
  wrench.rotation.y = 0.45;
  wrench.rotation.z = 0.22;
  wrench.castShadow = true;
  g.add(wrench);

  const head = new THREE.Mesh(box(0.34, 0.11, 0.26), metalMat);
  head.position.set(0.2, 0.62, 0.42);
  head.rotation.y = 0.45;
  head.castShadow = true;
  g.add(head);

  return g;
}

function buildRareGroup(bodyMat: THREE.MeshLambertMaterial, trimMat: THREE.MeshLambertMaterial): THREE.Group {
  const g = new THREE.Group();

  // Закрытый тюнинг-кейс с золотыми/линейными рёбрами — виден издалека на 200+ км/ч.
  const crate = new THREE.Mesh(box(0.84, 0.52, 0.56), bodyMat);
  crate.position.y = 0.56;
  crate.castShadow = true;
  g.add(crate);

  const lid = new THREE.Mesh(box(0.9, 0.12, 0.62), trimMat);
  lid.position.y = 0.84;
  lid.castShadow = true;
  g.add(lid);

  const stripe = new THREE.Mesh(box(0.88, 0.12, 0.6), trimMat);
  stripe.position.y = 0.44;
  g.add(stripe);

  const claspL = new THREE.Mesh(box(0.12, 0.24, 0.64), trimMat);
  claspL.position.set(-0.24, 0.66, 0);
  g.add(claspL);

  const claspR = new THREE.Mesh(box(0.12, 0.24, 0.64), trimMat);
  claspR.position.set(0.24, 0.66, 0);
  g.add(claspR);

  return g;
}

let sharedMetalMat: THREE.MeshLambertMaterial | null = null;
let sharedRareTrimMat: THREE.MeshLambertMaterial | null = null;

function ensureSharedMats() {
  sharedMetalMat ??= new THREE.MeshLambertMaterial({ color: 0xc8d4df, emissive: 0x16222c, emissiveIntensity: 0.25 });
  sharedRareTrimMat ??= new THREE.MeshLambertMaterial({
    color: RARE_GOLD,
    emissive: RARE_GOLD,
    emissiveIntensity: 0.6,
  });
  return { metalMat: sharedMetalMat, rareTrimMat: sharedRareTrimMat };
}

export function buildLootPickupModel(): LootPickupModel {
  const group = new THREE.Group();
  group.visible = false;

  const scrapMat = new THREE.MeshLambertMaterial({ color: WEATHER_COLORS.rusty.base });
  const scrapDarkMat = new THREE.MeshLambertMaterial({ color: WEATHER_COLORS.rusty.dark });
  const { metalMat, rareTrimMat } = ensureSharedMats();
  const accentMat = new THREE.MeshLambertMaterial({ color: 0x6fc3e8, emissive: 0x6fc3e8, emissiveIntensity: 0.35 });
  const rareBodyMat = new THREE.MeshLambertMaterial({ color: 0x1b222c, emissive: 0x261d08, emissiveIntensity: 0.35 });

  const haloMat = new THREE.MeshBasicMaterial({
    color: SCRAP_RING,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(haloGeo(), haloMat);
  halo.position.y = 0.04;
  group.add(halo);

  const beaconMat = new THREE.MeshBasicMaterial({
    color: RARE_GOLD,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beacon = new THREE.Mesh(beaconGeo(), beaconMat);
  beacon.position.y = 1.32;
  group.add(beacon);

  const spinGroup = new THREE.Group();
  const scrapGroup = buildScrapGroup(scrapMat, scrapDarkMat);
  const familyGroup = buildFamilyGroup(metalMat, accentMat);
  const rareGroup = buildRareGroup(rareBodyMat, rareTrimMat);
  mergeStatic(scrapGroup);
  mergeStatic(familyGroup);
  mergeStatic(rareGroup);
  spinGroup.add(scrapGroup, familyGroup, rareGroup);
  group.add(spinGroup);

  G.scene.add(group);
  return {
    group,
    spinGroup,
    scrapGroup,
    familyGroup,
    rareGroup,
    halo,
    beacon,
    scrapMat,
    scrapDarkMat,
    metalMat,
    accentMat,
    rareBodyMat,
    rareTrimMat,
    haloMat,
    beaconMat,
  };
}

/** Настраивает 3D-модель и цвет подсветки под конкретный предмет и выветривание биома. */
export function applyLootPickupVisual(model: LootPickupModel, item: LootItemDef, weather: SparePartVariant): void {
  const familyAccent = item.family ? BIKE_FAMILY_META[item.family].accentHex : SCRAP_RING;

  model.scrapGroup.visible = item.tier === 'scrap';
  model.familyGroup.visible = item.tier === 'family';
  model.rareGroup.visible = item.tier === 'rare';
  model.halo.scale.set(1, 1, 1);

  if (item.tier === 'scrap') {
    const c = WEATHER_COLORS[weather];
    model.scrapMat.color.setHex(c.base);
    model.scrapMat.emissive.setHex(c.emissive);
    model.scrapMat.emissiveIntensity = 0.14;
    model.scrapDarkMat.color.setHex(c.dark);
    model.scrapDarkMat.emissive.setHex(c.emissive);
    model.scrapDarkMat.emissiveIntensity = 0.1;
    model.haloMat.color.setHex(SCRAP_RING);
    model.haloMat.opacity = 0.42;
    model.beacon.visible = false;
    return;
  }

  if (item.tier === 'family') {
    model.accentMat.color.setHex(familyAccent);
    model.accentMat.emissive.setHex(familyAccent);
    model.accentMat.emissiveIntensity = 0.45;
    model.haloMat.color.setHex(familyAccent);
    model.haloMat.opacity = 0.85;
    model.beacon.visible = true;
    model.beacon.scale.set(0.85, 0.55, 0.85);
    model.beacon.position.y = 0.72;
    model.beaconMat.color.setHex(familyAccent);
    model.beaconMat.opacity = 0.16;
    return;
  }

  // Редкий тюнинг-кейс: золотая окантовка + луч, цвет линейки в корпусе.
  model.rareBodyMat.color.setHex(familyAccent);
  model.rareBodyMat.emissive.setHex(familyAccent);
  model.rareBodyMat.emissiveIntensity = 0.25;
  model.rareTrimMat.color.setHex(RARE_GOLD);
  model.rareTrimMat.emissive.setHex(RARE_GOLD);
  model.rareTrimMat.emissiveIntensity = 0.6;
  model.haloMat.color.setHex(RARE_GOLD);
  model.haloMat.opacity = 0.95;
  model.beacon.visible = true;
  model.beacon.scale.set(1, 1, 1);
  model.beacon.position.y = 1.32;
  model.beaconMat.color.setHex(RARE_GOLD);
  model.beaconMat.opacity = 0.24;
}

/* =========================================================================
 * НОВЫЙ ГОД: 3D-МОДЕЛИ МАНДАРИНОВ, ПЕЧЕНЕК, КОНФЕТ, ТЕРМОСА И ПОДАРКОВ
 * -------------------------------------------------------------------------
 * 6 узнаваемых воксельных 3D-фигур внутри одного переиспользуемого слота
 * + праздничное световое кольцо и мягкий луч (без новых источников света).
 * ========================================================================= */
import * as THREE from 'three';
import type { NewYearTreatDef, NewYearVisual } from '../engine/world/newYear.js';
import { box, cylinder } from '../geom.js';
import { G } from '../state.js';

export interface NewYearPickupModel {
  group: THREE.Group;
  spinGroup: THREE.Group;
  visuals: Record<NewYearVisual, THREE.Group>;
  halo: THREE.Mesh;
  beacon: THREE.Mesh;
  primaryMat: THREE.MeshLambertMaterial;
  accentMat: THREE.MeshLambertMaterial;
  haloMat: THREE.MeshBasicMaterial;
  beaconMat: THREE.MeshBasicMaterial;
}

let sharedHaloGeo: THREE.RingGeometry | null = null;
let sharedBeaconGeo: THREE.CylinderGeometry | null = null;
let sharedMandarinGeo: THREE.IcosahedronGeometry | null = null;
let sharedOrnamentGeo: THREE.IcosahedronGeometry | null = null;

function haloGeo(): THREE.RingGeometry {
  if (!sharedHaloGeo) {
    sharedHaloGeo = new THREE.RingGeometry(0.58, 0.86, 22);
    sharedHaloGeo.rotateX(-Math.PI / 2);
  }
  return sharedHaloGeo;
}

function beaconGeo(): THREE.CylinderGeometry {
  if (!sharedBeaconGeo) {
    sharedBeaconGeo = new THREE.CylinderGeometry(0.18, 0.54, 2.7, 12, 1, true);
  }
  return sharedBeaconGeo;
}

function mandarinGeo(): THREE.IcosahedronGeometry {
  if (!sharedMandarinGeo) sharedMandarinGeo = new THREE.IcosahedronGeometry(0.27, 1);
  return sharedMandarinGeo;
}

function ornamentGeo(): THREE.IcosahedronGeometry {
  if (!sharedOrnamentGeo) sharedOrnamentGeo = new THREE.IcosahedronGeometry(0.36, 1);
  return sharedOrnamentGeo;
}

/** Гроздь из 3 сочных мандаринов с зелёными листочками. */
function buildMandarinGroup(primary: THREE.Material, accent: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const offsets: ReadonlyArray<[number, number, number, number]> = [
    [-0.22, 0.36, 0.14, 1.05],
    [0.24, 0.34, 0.12, 0.96],
    [0.0, 0.62, -0.06, 1.0],
  ];
  for (const [x, y, z, s] of offsets) {
    const fruit = new THREE.Mesh(mandarinGeo(), primary);
    fruit.position.set(x, y, z);
    fruit.scale.set(s, s * 0.84, s);
    fruit.castShadow = true;
    g.add(fruit);
  }
  for (const side of [-1, 1]) {
    const leaf = new THREE.Mesh(box(0.28, 0.05, 0.14), accent);
    leaf.position.set(side * 0.18, 0.86, -0.04);
    leaf.rotation.set(0.15, side * 0.55, side * -0.35);
    g.add(leaf);
  }
  return g;
}

/** Имбирное печенье-звёздочка / тульский пряник с кремовой глазурью. */
function buildCookieGroup(primary: THREE.Material, accent: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const baseA = new THREE.Mesh(box(0.66, 0.16, 0.66), primary);
  baseA.position.y = 0.52;
  baseA.rotation.set(Math.PI / 2, 0, 0);
  baseA.castShadow = true;
  g.add(baseA);

  const baseB = new THREE.Mesh(box(0.66, 0.16, 0.66), primary);
  baseB.position.y = 0.52;
  baseB.rotation.set(Math.PI / 2, 0, Math.PI / 4);
  baseB.castShadow = true;
  g.add(baseB);

  const icing = new THREE.Mesh(box(0.42, 0.19, 0.42), accent);
  icing.position.y = 0.52;
  icing.rotation.set(Math.PI / 2, 0, Math.PI / 4);
  g.add(icing);

  const center = new THREE.Mesh(cylinder(0.1, 0.1, 0.22, 8), primary);
  center.position.y = 0.52;
  center.rotation.x = Math.PI / 2;
  g.add(center);
  return g;
}

/** Большая конфета в полосатом фантике с «хвостиками» (или уютные варежки). */
function buildCandyGroup(primary: THREE.Material, accent: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(box(0.64, 0.34, 0.34), primary);
  body.position.y = 0.52;
  body.rotation.z = 0.22;
  body.castShadow = true;
  g.add(body);

  for (const x of [-0.16, 0.16]) {
    const stripe = new THREE.Mesh(box(0.11, 0.36, 0.36), accent);
    stripe.position.set(x, 0.52 + x * 0.22, 0);
    stripe.rotation.z = 0.22;
    g.add(stripe);
  }
  for (const side of [-1, 1]) {
    const tail = new THREE.Mesh(box(0.24, 0.26, 0.14), accent);
    tail.position.set(side * 0.46, 0.52 + side * 0.1, 0);
    tail.rotation.z = 0.22 + side * 0.25;
    g.add(tail);
  }
  return g;
}

/** Праздничная подарочная коробка с крестообразной лентой и бантом. */
function buildGiftGroup(primary: THREE.Material, accent: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const cube = new THREE.Mesh(box(0.74, 0.66, 0.74), primary);
  cube.position.y = 0.48;
  cube.castShadow = true;
  g.add(cube);

  const lid = new THREE.Mesh(box(0.8, 0.14, 0.8), primary);
  lid.position.y = 0.82;
  lid.castShadow = true;
  g.add(lid);

  const ribbonX = new THREE.Mesh(box(0.82, 0.76, 0.16), accent);
  ribbonX.position.y = 0.52;
  g.add(ribbonX);

  const ribbonZ = new THREE.Mesh(box(0.16, 0.76, 0.82), accent);
  ribbonZ.position.y = 0.52;
  g.add(ribbonZ);

  for (const side of [-1, 1]) {
    const bow = new THREE.Mesh(box(0.26, 0.16, 0.16), accent);
    bow.position.set(side * 0.17, 0.96, 0);
    bow.rotation.z = side * -0.35;
    g.add(bow);
  }
  return g;
}

/** Термос с горячим чаем / новогодний контейнер с оливье. */
function buildThermosGroup(primary: THREE.Material, accent: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(cylinder(0.24, 0.24, 0.72, 10), primary);
  body.position.y = 0.5;
  body.castShadow = true;
  g.add(body);

  const band = new THREE.Mesh(cylinder(0.255, 0.255, 0.16, 10), accent);
  band.position.y = 0.54;
  g.add(band);

  const cup = new THREE.Mesh(cylinder(0.22, 0.24, 0.22, 10), accent);
  cup.position.y = 0.95;
  cup.castShadow = true;
  g.add(cup);
  return g;
}

/** Советский ёлочный шар / шишка / бенгальская звёздочка. */
function buildOrnamentGroup(primary: THREE.Material, accent: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const sphere = new THREE.Mesh(ornamentGeo(), primary);
  sphere.position.y = 0.54;
  sphere.castShadow = true;
  g.add(sphere);

  const ring = new THREE.Mesh(cylinder(0.38, 0.38, 0.08, 12), accent);
  ring.position.y = 0.54;
  g.add(ring);

  const cap = new THREE.Mesh(cylinder(0.11, 0.13, 0.14, 8), accent);
  cap.position.y = 0.94;
  g.add(cap);
  return g;
}

export function buildNewYearPickupModel(): NewYearPickupModel {
  const group = new THREE.Group();
  group.visible = false;

  const primaryMat = new THREE.MeshLambertMaterial({ color: 0xff8c1a, emissive: 0x331800, emissiveIntensity: 0.35 });
  const accentMat = new THREE.MeshLambertMaterial({ color: 0xffd740, emissive: 0xffd740, emissiveIntensity: 0.45 });

  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xffd54f,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(haloGeo(), haloMat);
  halo.position.y = 0.05;
  group.add(halo);

  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0xffd54f,
    transparent: true,
    opacity: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beacon = new THREE.Mesh(beaconGeo(), beaconMat);
  beacon.position.y = 1.35;
  group.add(beacon);

  const spinGroup = new THREE.Group();
  const visuals: Record<NewYearVisual, THREE.Group> = {
    mandarin: buildMandarinGroup(primaryMat, accentMat),
    cookie: buildCookieGroup(primaryMat, accentMat),
    candy: buildCandyGroup(primaryMat, accentMat),
    gift: buildGiftGroup(primaryMat, accentMat),
    thermos: buildThermosGroup(primaryMat, accentMat),
    ornament: buildOrnamentGroup(primaryMat, accentMat),
  };
  for (const v of Object.values(visuals)) spinGroup.add(v);
  group.add(spinGroup);

  G.scene.add(group);
  return { group, spinGroup, visuals, halo, beacon, primaryMat, accentMat, haloMat, beaconMat };
}

export function applyNewYearPickupVisual(model: NewYearPickupModel, item: NewYearTreatDef): void {
  for (const [key, grp] of Object.entries(model.visuals)) {
    grp.visible = key === item.visual;
  }

  model.primaryMat.color.setHex(item.primaryHex);
  model.primaryMat.emissive.setHex(item.primaryHex);
  model.primaryMat.emissiveIntensity = item.tier === 'festive' ? 0.45 : 0.24;

  model.accentMat.color.setHex(item.accentHex);
  model.accentMat.emissive.setHex(item.accentHex);
  model.accentMat.emissiveIntensity = item.tier === 'festive' ? 0.65 : 0.38;

  const ringColor = item.tier === 'festive' ? 0xffd740 : item.tier === 'treat' ? 0x64d2ff : item.primaryHex;
  model.haloMat.color.setHex(ringColor);
  model.haloMat.opacity = item.tier === 'festive' ? 0.92 : 0.72;
  model.halo.scale.set(1, 1, 1);

  model.beacon.visible = true;
  model.beaconMat.color.setHex(ringColor);
  if (item.tier === 'festive') {
    model.beacon.scale.set(1.05, 1.15, 1.05);
    model.beacon.position.y = 1.5;
    model.beaconMat.opacity = 0.26;
  } else {
    model.beacon.scale.set(0.72, 0.55, 0.72);
    model.beacon.position.y = 0.74;
    model.beaconMat.opacity = 0.14;
  }
}

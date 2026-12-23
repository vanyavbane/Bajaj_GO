/* =========================================================================
 * ДЕКОР: ПОЛЕ И МКАД — СЛОТЫ ПО ОБОЧИНЕ
 * -------------------------------------------------------------------------
 * Поле: стога, мельница, амбар, силос, забор. МКАД: панельная высотка, ЛЭП,
 * двойные мачты, офисная башня, шумозащитный экран. Ставятся кусками дороги
 * по сетке SLOT_M метров s самой дороги, на каждом шаге — модель своего биома
 * с каждой стороны; на стыке биомов слот достаётся одному из них, по весу. Номер модели — тот же номер
 * шага по кругу из 20, что у прежних слотов. Место — fitDecor: бровка, ряд
 * домов, вода и чужая дорога (js/engine/world/decor.ts). Лопасти мельниц
 * крутятся отдельно (decor/live.ts): здесь кусок кладёт их точку.
 * ========================================================================= */
import * as THREE from 'three';
import { BIOMES } from '../engine/world/biomes.js';
import { type DecorBox, cellShift } from '../engine/world/decor.js';
import { ROADSIDE_STEP_M } from '../engine/world/overpass.js';
import { box, cylinder } from '../geom.js';
import { decorBuilders } from './builders.js';
import type { roadPlace } from './place.js';

export let mkadLightMat: THREE.MeshStandardMaterial;

export let mkadGlassMat: THREE.MeshStandardMaterial;

const SLOTS = 20;
const SLOT_M = 28;
/** Сколько моделей у слотов поля и МКАД. */
const FIELD_VARIANTS = 5;
const MKAD_VARIANTS = 4;
/**
 * Шумозащитный экран МКАД: метры от кромки (за фонарями, перед домами), полуразмеры секции,
 * секций в участке и доля участков, где экран есть.
 */
const SCREEN = { gap: 2.6, along: 9.3, across: 0.3, run: 8, share: 0.4 } as const;

type RoadPlace = ReturnType<typeof roadPlace>;

interface SceneryMaterials {
  hay: THREE.MeshLambertMaterial;
  hayDark: THREE.MeshLambertMaterial;
  wood: THREE.MeshLambertMaterial;
  woodLight: THREE.MeshLambertMaterial;
  barnRed: THREE.MeshLambertMaterial;
  barnTrim: THREE.MeshLambertMaterial;
  roof: THREE.MeshLambertMaterial;
  silo: THREE.MeshLambertMaterial;
  siloTop: THREE.MeshLambertMaterial;
  rockDark: THREE.MeshLambertMaterial;
  mkadPanel: THREE.MeshStandardMaterial;
  mkadPanelLight: THREE.MeshStandardMaterial;
  mkadGlass: THREE.MeshStandardMaterial;
  mkadConcrete: THREE.MeshStandardMaterial;
  mkadMetal: THREE.MeshStandardMaterial;
  mkadLight: THREE.MeshStandardMaterial;
  wire: THREE.MeshStandardMaterial;
}

interface SpinSpec {
  mesh: THREE.Group;
  speed: number;
}

interface BuiltVariant {
  group: THREE.Group;
  lat: number;
  spin: SpinSpec | null;
}

interface SceneryTemplate {
  group: THREE.Group;
  yaw: number;
  box: DecorBox;
  hub: { position: THREE.Vector3; speed: number } | null;
  spinMesh: THREE.Group | null;
}

/* ---------- Материалы декораций ---------- */
let MAT: SceneryMaterials | null = null;

function buildMaterials(): SceneryMaterials {
  MAT = {
    hay: new THREE.MeshLambertMaterial({ color: 0xc9a34e, flatShading: true }),
    hayDark: new THREE.MeshLambertMaterial({ color: 0x9d7a34, flatShading: true }),
    wood: new THREE.MeshLambertMaterial({ color: 0x5b4129 }),
    woodLight: new THREE.MeshLambertMaterial({ color: 0x7a5a38 }),
    barnRed: new THREE.MeshLambertMaterial({ color: 0x8e3b2d }),
    barnTrim: new THREE.MeshLambertMaterial({ color: 0xd9d2c2 }),
    roof: new THREE.MeshLambertMaterial({ color: 0x3b3531 }),
    silo: new THREE.MeshLambertMaterial({ color: 0x9aa3a8 }),
    siloTop: new THREE.MeshLambertMaterial({ color: 0x767f85 }),
    rockDark: new THREE.MeshLambertMaterial({ color: 0x525761, flatShading: true }),
    mkadPanel: new THREE.MeshStandardMaterial({ color: 0x4b5665, roughness: 0.82 }),
    mkadPanelLight: new THREE.MeshStandardMaterial({ color: 0x727f8e, roughness: 0.78 }),
    mkadGlass: new THREE.MeshStandardMaterial({
      color: 0x9fc4e0,
      emissive: 0x2d4f66,
      emissiveIntensity: 0.9,
      roughness: 0.35,
    }),
    mkadConcrete: new THREE.MeshStandardMaterial({ color: 0x8d939b, roughness: 0.9 }),
    mkadMetal: new THREE.MeshStandardMaterial({ color: 0x59636e, roughness: 0.55, metalness: 0.55 }),
    mkadLight: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffb74d, emissiveIntensity: 1.8 }),
    wire: new THREE.MeshStandardMaterial({ color: 0x20262d, roughness: 0.7 }),
  };
  mkadLightMat = MAT.mkadLight;
  mkadGlassMat = MAT.mkadGlass;
  return MAT;
}

function getMats(): SceneryMaterials {
  return MAT ?? buildMaterials();
}

function addBox(
  parent: THREE.Object3D,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number
): THREE.Mesh {
  const mesh = new THREE.Mesh(box(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/* ---------- Поле ---------- */
function buildFieldVariant(variant: number): BuiltVariant {
  const M = getMats();
  const g = new THREE.Group();
  let lat = 26;
  let spin: SpinSpec | null = null;

  if (variant === 0) {
    lat = 24;
    addBox(g, M.hay, 3.0, 1.3, 2.0, 0, 0.65, 0);
    addBox(g, M.hayDark, 2.4, 1.1, 1.7, 0.2, 1.85, 0.1);
    addBox(g, M.hay, 1.7, 0.9, 1.3, -0.3, 2.9, 0);
    addBox(g, M.hayDark, 2.2, 0.8, 1.3, 2.6, 0.4, 1.6);
  } else if (variant === 1) {
    lat = 54;
    const tower = new THREE.Mesh(cylinder(0.85, 1.55, 11.5, 8), M.woodLight);
    tower.position.y = 5.75;
    tower.castShadow = true;
    g.add(tower);
    addBox(g, M.roof, 2.6, 1.1, 2.6, 0, 11.6, 0);
    const hub = new THREE.Group();
    hub.position.set(0, 9.6, 1.05);
    for (let i = 0; i < 4; i++) {
      const blade = addBox(hub, M.barnTrim, 0.34, 4.6, 0.16, 0, 2.5, 0);
      blade.rotation.z = i * Math.PI * 0.5;
    }
    g.add(hub);
    spin = { mesh: hub, speed: 0.42 };
    g.rotation.y = Math.PI * 0.5;
  } else if (variant === 2) {
    lat = 46;
    addBox(g, M.barnRed, 8.0, 4.6, 10.0, 0, 2.3, 0);
    addBox(g, M.barnTrim, 8.2, 0.32, 10.2, 0, 0.16, 0);
    for (const side of [-1, 1]) {
      const roof = addBox(g, M.roof, 4.9, 0.42, 10.6, side * 2.1, 5.5, 0);
      roof.rotation.z = side * -0.62;
    }
    addBox(g, M.roof, 8.2, 0.5, 10.4, 0, 5.0, 0);
    addBox(g, M.barnTrim, 3.0, 3.4, 0.22, 0, 1.75, -5.06);
    addBox(g, M.barnRed, 1.1, 0.35, 0.3, -0.8, 2.2, -5.2);
    addBox(g, M.barnRed, 1.1, 0.35, 0.3, 0.8, 2.2, -5.2);
    addBox(g, M.barnTrim, 0.27, 2.7, 0.24, 0, 1.7, -5.24);
  } else if (variant === 3) {
    lat = 44;
    const body = new THREE.Mesh(cylinder(1.65, 1.75, 11.5, 10), M.silo);
    body.position.y = 5.75;
    body.castShadow = true;
    g.add(body);
    addBox(g, M.siloTop, 3.7, 0.5, 3.7, 0, 11.6, 0);
    addBox(g, M.siloTop, 2.6, 0.45, 2.6, 0, 12.05, 0);
    for (let y = 1.2; y < 11; y += 1.5) {
      addBox(g, M.rockDark, 0.28, 0.12, 0.7, 1.7, y, 0);
    }
    addBox(g, M.rockDark, 0.18, 10.4, 0.18, 1.7, 5.4, 0.42);
  } else {
    lat = 28;
    for (let i = 0; i < 7; i++) {
      addBox(g, M.wood, 0.24, 1.5, 0.24, 0, 0.75, (i - 3) * 2.4);
    }
    addBox(g, M.woodLight, 0.16, 0.22, 16.6, 0, 1.02, 0);
    addBox(g, M.woodLight, 0.16, 0.22, 16.6, 0, 0.46, 0);
  }

  return { group: g, lat, spin };
}

function buildMkadVariant(variant: number): BuiltVariant {
  const M = getMats();
  const g = new THREE.Group();
  let lat = 42;

  if (variant === 0) {
    // Панельная высотка с лентами остекления.
    lat = 46;
    addBox(g, M.mkadPanel, 15, 46, 13, 0, 23, 0);
    for (let y = 5; y < 43; y += 5.2) {
      addBox(g, M.mkadGlass, 15.3, 1.0, 13.3, 0, y, 0);
    }
    addBox(g, M.mkadConcrete, 16.6, 1.3, 14.6, 0, 46.5, 0);
    addBox(g, M.mkadConcrete, 5.2, 2.2, 5.2, 2.6, 47.8, 1.4);
  } else if (variant === 1) {
    // Опора ЛЭП с проводами вдоль трассы.
    lat = 40;
    for (const x of [-3.1, 3.1]) {
      addBox(g, M.mkadMetal, 0.55, 29, 0.55, x, 14.5, -1.5).rotation.z = x * 0.022;
      addBox(g, M.mkadMetal, 0.55, 29, 0.55, x, 14.5, 1.5).rotation.z = x * 0.022;
    }
    for (let y = 9; y <= 25; y += 5.2) {
      addBox(g, M.mkadMetal, 15, 0.42, 0.42, 0, y, 0);
      addBox(g, M.mkadMetal, 0.34, 3.4, 0.34, -7.2, y + 1.7, 0);
      addBox(g, M.mkadMetal, 0.34, 3.4, 0.34, 7.2, y + 1.7, 0);
    }
    for (const x of [-7.2, -2.6, 2.6, 7.2]) {
      addBox(g, M.wire, 0.07, 0.07, 18.6, x, 27.6, 0);
    }
  } else if (variant === 2) {
    // Двойные мачты освещения.
    lat = 36;
    for (const x of [-3.4, 3.4]) {
      const pole = new THREE.Mesh(cylinder(0.16, 0.22, 14, 7), M.mkadMetal);
      pole.position.set(x, 7, 0);
      pole.castShadow = true;
      g.add(pole);
      const arm = addBox(g, M.mkadMetal, 2.2, 0.16, 0.16, x + (x < 0 ? 1.1 : -1.1), 13.6, 0);
      arm.rotation.z = 0;
      addBox(g, M.mkadLight, 0.9, 0.16, 0.34, x + (x < 0 ? 2.1 : -2.1), 13.48, 0);
    }
    addBox(g, M.mkadMetal, 7.2, 0.2, 0.2, 0, 12.9, 0);
  } else {
    // Офисная башня с рекламной полосой.
    lat = 52;
    addBox(g, M.mkadPanelLight, 20, 34, 15, 0, 17, 0);
    addBox(g, M.mkadGlass, 4.6, 2.4, 0.4, 0, 27.5, 7.6);
    addBox(g, M.mkadLight, 12.8, 0.5, 0.3, 0, 31.5, 7.66);
    addBox(g, M.mkadConcrete, 21.4, 0.9, 16.2, 0, 34.3, 0);
    for (let x = -7; x <= 7; x += 3.5) {
      addBox(g, M.mkadPanel, 0.35, 30, 0.35, x, 15, 7.7);
    }
  }

  return { group: g, lat, spin: null };
}

/** Секция шумозащитного экрана: шаг опор 4 м, между фонарями. */
function buildScreen(): THREE.Group {
  const M = getMats();
  const g = new THREE.Group();
  addBox(g, M.mkadConcrete, 0.4, 4.4, SCREEN.along * 2, 0, 2.2, 0);
  for (let z = -8; z <= 8; z += 4) addBox(g, M.mkadMetal, 0.55, 4.8, 0.55, 0, 2.4, z);
  addBox(g, M.mkadGlass, 0.2, 2.4, 18, 0.16, 2.6, 0);
  return g;
}

/**
 * Экраны МКАД стоят у кромки перед домами, участками по SCREEN.run секций. Только слева:
 * справа обочину занимают остановки и съезды.
 */
function placeScreens(rp: RoadPlace, from: number, to: number, group: THREE.Group, screen: THREE.Group): void {
  for (let k = Math.floor(from / ROADSIDE_STEP_M); k * ROADSIDE_STEP_M < to; k++) {
    const s = (k + 0.5) * ROADSIDE_STEP_M;
    if (s < from || s >= to || rp.mkad(s) < 0.9) continue;
    const run = Math.floor(k / SCREEN.run) * SCREEN.run * ROADSIDE_STEP_M;
    if (rp.rand(run, 23) > SCREEN.share) continue;
    const lat = rp.decorLat(s, -1, SCREEN.gap, SCREEN.across);
    if (lat == null || !rp.vacant({ s, lat, along: SCREEN.along, across: SCREEN.across })) continue;
    rp.occupy({ s, lat, along: SCREEN.along, across: SCREEN.across });
    const obj = screen.clone(true);
    rp.place(obj, s, lat, rp.ground(s, lat));
    group.add(obj);
  }
}

/** Габарит группы в её локальных осях, без поворота, которым она смотрит на дорогу. */
function footprint(group: THREE.Group): DecorBox {
  const yaw = group.rotation.y;
  group.rotation.set(0, 0, 0);
  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(group);
  group.rotation.y = yaw;
  if (bounds.isEmpty()) return { minX: -0.5, maxX: 0.5, minZ: -0.5, maxZ: 0.5 };
  return { minX: bounds.min.x, maxX: bounds.max.x, minZ: bounds.min.z, maxZ: bounds.max.z };
}

function buildVariant(biome: number, variant: number): BuiltVariant {
  const id = BIOMES[biome]?.id;
  if (id === 'field') return buildFieldVariant(variant);
  if (id === 'mkad') return buildMkadVariant(variant);
  throw new Error(
    `Для биома «${id || biome}» нет слота: лес, горы и набережная строятся своими модулями, город — в decor/city.ts`
  );
}

/** Шаблон модели: группа, поворот к дороге, габарит, ступица мельницы. */
const templates = new Map<number, SceneryTemplate>();
function template(biome: number, variant: number): SceneryTemplate {
  const key = biome * 10 + variant;
  let t = templates.get(key);
  if (t) return t;
  const built = buildVariant(biome, variant);
  // Ступица мельницы крутится: в кусок она не идёт, кусок кладёт только её точку.
  let hub: { position: THREE.Vector3; speed: number } | null = null;
  if (built.spin) {
    hub = { position: built.spin.mesh.position.clone(), speed: built.spin.speed };
    built.group.remove(built.spin.mesh);
  }
  t = {
    group: built.group,
    yaw: built.group.rotation.y,
    box: footprint(built.group),
    hub,
    spinMesh: built.spin ? built.spin.mesh : null,
  };
  templates.set(key, t);
  return t;
}

/** Полуразмеры модели вдоль и поперёк дороги после поворота. */
function halfSize({ box: b, yaw }: SceneryTemplate, scale: number): { along: number; across: number } {
  const x = Math.max(-b.minX, b.maxX) * scale;
  const z = Math.max(-b.minZ, b.maxZ) * scale;
  const [c, n] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))];
  return { along: x * n + z * c, across: x * c + z * n };
}

/** Ступица мельницы с лопастями — для живого декора (decor/live.ts). */
export function windmillHubTemplate(): THREE.Object3D {
  for (const t of templates.values()) if (t.spinMesh) return t.spinMesh;
  const mesh = template(
    BIOMES.findIndex((b) => b.id === 'field'),
    1
  ).spinMesh;
  if (!mesh) throw new Error('У мельницы поля нет ступицы');
  return mesh;
}

export function initSceneryDecor(): void {
  buildMaterials();
  const slotBiomes: number[] = [];
  for (let biome = 1; biome < BIOMES.length; biome++) {
    if (BIOMES[biome]?.decor === 'slots') slotBiomes.push(biome);
  }

  const hubWorld = new THREE.Vector3();
  const screen = buildScreen();

  decorBuilders.push(function* ({ rp, from, to, group, sites }) {
    placeScreens(rp, from, to, group, screen);
    for (let k = Math.ceil(from / SLOT_M); k * SLOT_M < to; k++) {
      yield;
      const i = ((k % SLOTS) + SLOTS) % SLOTS;
      for (const side of [-1, 1] as const) {
        const mix = rp.mix(k * SLOT_M);
        const biome = rp.rand(k * SLOT_M, side * 17) < mix.t ? mix.to : mix.from;
        if (slotBiomes.includes(biome)) {
          const count = BIOMES[biome]?.id === 'mkad' ? MKAD_VARIANTS : FIELD_VARIANTS;
          const variant = (i * 3 + (side > 0 ? 2 : 0) + biome) % count;
          const t = template(biome, variant);
          const scale = BIOMES[biome]?.sceneryScale || 1;
          const size = halfSize(t, scale);
          const want = (((i * 7 + biome * 5 + (side > 0 ? 3 : 0)) % 9) - 4) * 1.4;
          const s = k * SLOT_M + cellShift(want, SLOT_M, size.along);
          const extra = ((i + biome) % 3) * 2.2;
          const lat = rp.fit(s, side, t.box, t.yaw, scale, extra);
          const spot = { s, lat: lat ?? 0, ...size };
          if (lat == null || !rp.vacant(spot)) continue;
          rp.occupy(spot);
          const obj = t.group.clone(true);
          obj.scale.setScalar(scale);
          rp.place(obj, s, lat, rp.ground(s, lat), t.yaw);
          group.add(obj);
          if (t.hub) {
            obj.updateMatrixWorld(true);
            const q = new THREE.Quaternion();
            obj.getWorldQuaternion(q);
            const wp = obj.localToWorld(hubWorld.copy(t.hub.position)).clone();
            sites.push({
              kind: 'windmill',
              x: wp.x,
              y: wp.y,
              z: wp.z,
              quaternion: q,
              scale,
              speed: t.hub.speed,
              template: t,
            });
          }
        }
      }
    }
  });
}

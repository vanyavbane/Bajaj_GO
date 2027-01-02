/* =========================================================================
 * ОСТАНОВКИ: АРХИТЕКТУРА СЕРВИСНЫХ ТОЧЕК
 * -------------------------------------------------------------------------
 * Три самостоятельных low-poly объекта: АЗС, СТО и тюнинг-мастерская.
 * Геометрия статическая, объединяется mergeStatic; подсветка — emissive
 * материалы без отдельных PointLight.
 * ========================================================================= */
import * as THREE from 'three';
import { mergeStatic } from '../../mergeStatic.js';
import type { ServiceExitType } from '../catalog.js';

export interface ServiceFacilities {
  root: THREE.Group;
  fuel: THREE.Group;
  sto: THREE.Group;
  tuning: THREE.Group;
}

function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

interface SharedFacilityMaterials {
  wall: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
}

let sharedBase: SharedFacilityMaterials | null = null;
let sharedPrototypes: { fuel: THREE.Group; sto: THREE.Group; tuning: THREE.Group } | null = null;

function baseMaterials(): SharedFacilityMaterials {
  if (!sharedBase) {
    sharedBase = {
      wall: new THREE.MeshStandardMaterial({ color: 0x39434b, roughness: 0.86 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x171e27, roughness: 0.78, metalness: 0.18 }),
      concrete: new THREE.MeshStandardMaterial({ color: 0x59616a, roughness: 0.94 }),
      glass: new THREE.MeshStandardMaterial({
        color: 0xffe6b3,
        emissive: 0xffb74d,
        emissiveIntensity: 0.85,
        roughness: 0.22,
        metalness: 0.05,
      }),
      metal: new THREE.MeshStandardMaterial({ color: 0x87919b, roughness: 0.42, metalness: 0.72 }),
      rubber: new THREE.MeshStandardMaterial({ color: 0x11151a, roughness: 0.92 }),
      white: new THREE.MeshStandardMaterial({ color: 0xd9e0e5, roughness: 0.62 }),
    };
  }
  return sharedBase;
}

function materials(accent: number) {
  return {
    ...baseMaterials(),
    accent: new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.22,
      roughness: 0.48,
      metalness: 0.12,
    }),
  };
}

function buildFuelStation(): THREE.Group {
  const root = new THREE.Group();
  const part = new THREE.Group();
  root.add(part);
  const m = materials(0x35c982);

  // Небольшой магазин оператора за топливным навесом.
  box(part, 9.2, 0.8, 15.5, m.dark, 11.1, 0.4, 0);
  box(part, 9.0, 5.2, 15.2, m.wall, 11.1, 3.4, 0);
  box(part, 9.5, 0.45, 15.8, m.dark, 11.1, 6.22, 0);
  for (const z of [-5.1, -1.7, 1.7, 5.1]) {
    box(part, 0.14, 2.2, 2.7, m.glass, 6.57, 3.35, z);
  }
  box(part, 0.18, 1.4, 2.2, m.dark, 6.54, 1.25, 0);
  box(part, 0.22, 0.32, 15.3, m.accent, 6.48, 5.55, 0);

  // Широкий навес с четырьмя стойками и яркой кромкой.
  box(part, 7.6, 0.42, 13.8, m.dark, 5.4, 5.15, 0);
  box(part, 7.8, 0.18, 14.0, m.accent, 5.4, 5.43, 0);
  for (const x of [2.0, 8.8]) {
    for (const z of [-5.7, 5.7]) box(part, 0.24, 5.0, 0.24, m.metal, x, 2.65, z);
  }

  // Две топливные колонки на островках; крупные формы читаются издалека.
  for (const z of [-3.2, 3.2]) {
    box(part, 1.45, 0.18, 2.45, m.concrete, 5.4, 0.12, z);
    box(part, 0.86, 1.65, 0.72, m.white, 5.4, 1.02, z);
    box(part, 0.9, 0.22, 0.76, m.accent, 5.4, 1.83, z);
    box(part, 0.66, 0.36, 0.05, m.dark, 5.4, 1.35, z - 0.39);
    box(part, 0.12, 0.08, 0.9, m.rubber, 5.9, 1.15, z - 0.52);
  }

  // Высокое ценовое табло у въезда.
  box(part, 0.28, 5.2, 0.28, m.metal, 1.2, 2.6, 7.2);
  box(part, 0.3, 2.3, 2.8, m.dark, 1.2, 4.25, 7.2);
  box(part, 0.34, 1.65, 2.35, m.accent, 1.0, 4.25, 7.2);
  mergeStatic(part, { palette: true });
  root.visible = false;
  return root;
}

function buildRepairShop(): THREE.Group {
  const root = new THREE.Group();
  const part = new THREE.Group();
  root.add(part);
  const m = materials(0xffbd3f);

  // Массивный сервисный корпус с двумя открытыми ремонтными постами.
  box(part, 10.4, 0.7, 18.2, m.dark, 10.0, 0.35, 0);
  // Задняя и боковые стены: фасад оставлен открытым для двух ремонтных постов.
  box(part, 0.5, 6.8, 18.0, m.wall, 14.85, 4.1, 0);
  for (const z of [-8.75, 8.75]) box(part, 10.2, 6.8, 0.5, m.wall, 10.0, 4.1, z);
  box(part, 0.55, 0.7, 18.0, m.wall, 4.65, 6.55, 0);
  box(part, 10.8, 0.5, 18.6, m.dark, 10.0, 7.75, 0);

  // Фасадные опоры разделяют два открытых ремонтных поста.
  for (const z of [-7.0, 0, 7.0]) box(part, 0.55, 5.6, 0.55, m.concrete, 4.65, 3.55, z);
  box(part, 0.55, 0.65, 18.0, m.accent, 4.65, 6.65, 0);
  for (const z of [-7.0, 0, 7.0]) {
    box(part, 0.16, 5.6, 0.18, m.metal, 4.48, 3.55, z - 2.0);
    box(part, 0.16, 5.6, 0.18, m.metal, 4.48, 3.55, z + 2.0);
  }

  // Светящиеся боковые окна и входная дверь.
  for (const z of [-5.2, -1.8, 1.8, 5.2]) box(part, 0.14, 1.7, 2.1, m.glass, 15.15, 4.5, z);
  box(part, 0.16, 2.4, 1.5, m.glass, 4.55, 1.45, 8.4);

  // Два подъёмника и компактные силуэты автомобилей внутри постов.
  for (const z of [-4.6, 4.6]) {
    for (const x of [6.0, 8.7]) box(part, 0.16, 3.8, 0.16, m.accent, x, 2.1, z);
    box(part, 2.0, 0.18, 5.0, m.metal, 7.35, 1.05, z);
    box(part, 1.7, 0.72, 3.7, m.dark, 8.0, 1.65, z);
    box(part, 1.5, 0.52, 1.65, m.white, 8.0, 2.25, z);
    box(part, 1.55, 0.12, 3.5, m.accent, 8.0, 2.0, z);
  }

  // Крупная боковая эмблема сервиса.
  box(part, 0.22, 2.0, 5.8, m.accent, 4.42, 7.0, -5.8);
  mergeStatic(part, { palette: true });
  root.visible = false;
  return root;
}

function buildTuningShop(): THREE.Group {
  const root = new THREE.Group();
  const part = new THREE.Group();
  root.add(part);
  const m = materials(0x9b6cff);

  // Более низкий, широкий и современный корпус тюнинг-ателье.
  box(part, 10.8, 0.65, 16.8, m.dark, 10.2, 0.32, 0);
  // Задняя и боковые стены, фасад оставлен под широкие ворота и витрины.
  box(part, 0.45, 5.5, 16.5, m.wall, 15.5, 3.4, 0);
  for (const z of [-8.0, 8.0]) box(part, 10.6, 5.5, 0.5, m.wall, 10.2, 3.4, z);
  box(part, 3.0, 5.5, 0.5, m.wall, 5.55, 3.4, -6.75);
  box(part, 3.0, 5.5, 0.5, m.wall, 5.55, 3.4, 6.75);
  box(part, 11.0, 0.42, 17.0, m.dark, 10.2, 6.36, 0);
  box(part, 0.22, 0.42, 16.6, m.accent, 4.86, 5.95, 0);
  box(part, 0.16, 2.4, 2.8, m.glass, 4.82, 3.0, -4.5);
  box(part, 0.16, 2.4, 2.8, m.glass, 4.82, 3.0, 4.5);

  // Широкие ворота с яркой рамой и витринная зона.
  box(part, 0.2, 0.2, 8.2, m.accent, 4.72, 5.25, 0);
  box(part, 0.2, 4.4, 0.22, m.accent, 4.72, 3.0, -4.0);
  box(part, 0.2, 4.4, 0.22, m.accent, 4.72, 3.0, 4.0);
  box(part, 0.18, 3.0, 2.0, m.dark, 4.72, 2.0, 0);

  // Внутри — демонстрационный мотоцикл и стойка с колёсами/обвесом.
  box(part, 1.25, 0.5, 2.6, m.dark, 8.0, 1.0, -0.5);
  box(part, 0.62, 0.55, 1.0, m.accent, 8.0, 1.55, -0.5);
  box(part, 0.18, 0.72, 0.18, m.metal, 7.0, 0.55, -1.2);
  box(part, 0.18, 0.72, 0.18, m.metal, 9.0, 0.55, 0.2);
  for (const z of [-5.5, -3.8, 3.8, 5.5]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.12, 6, 12), m.rubber);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(12.8, 0.85, z);
    part.add(wheel);
    box(part, 0.22, 0.22, 0.22, m.accent, 12.8, 0.85, z);
  }

  // Неоновая линия по крыше и крупная вывеска на торце.
  box(part, 0.28, 0.28, 16.8, m.accent, 4.85, 6.65, 0);
  box(part, 0.3, 1.4, 6.2, m.dark, 4.65, 7.0, 0);
  mergeStatic(part, { palette: true });
  root.visible = false;
  return root;
}

/** Все три здания строятся один раз как прототипы и шарят геометрию/материалы между остановками. */
export function buildServiceFacilities(): ServiceFacilities {
  if (!sharedPrototypes) {
    sharedPrototypes = {
      fuel: buildFuelStation(),
      sto: buildRepairShop(),
      tuning: buildTuningShop(),
    };
  }
  const root = new THREE.Group();
  const fuel = sharedPrototypes.fuel.clone();
  const sto = sharedPrototypes.sto.clone();
  const tuning = sharedPrototypes.tuning.clone();
  fuel.visible = false;
  sto.visible = false;
  tuning.visible = false;
  root.add(fuel, sto, tuning);
  root.visible = true;
  return { root, fuel, sto, tuning };
}

/** Показывает только здание, соответствующее текущему типу остановки. */
export function dressServiceFacilities(place: ServiceFacilities, type: ServiceExitType | null): void {
  place.fuel.visible = type === 'fuel';
  place.sto.visible = type === 'sto';
  place.tuning.visible = type === 'tuning';
}

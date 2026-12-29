/**
 * Внедорожный электросамокат + райдер. Осознанно без сцены/физики: вызывающий код сам
 * добавляет scooterGroup/riderGroup в мир. Колёса и руль отдают наружу ссылки на группы,
 * чтобы их крутили и поворачивали (в т.ч. разлёт при аварии).
 *
 * Оси как в остальном трафике: y вверх, вперёд по −z. Материалы — общий кэш G.M,
 * геометрии цилиндра кэшируются в geoCache. Склейку статики делегируем вызывающему коду.
 */
import * as THREE from 'three';
import { G } from '../../state.js';
import { SIDES, addBox, addBoxes } from '../shapes.js';
import { tailLightBrakeMat } from '../playerMaterials.js';
import { buildRider, type RiderNodes } from './scooterRider.js';

export const WHEEL_R = 0.17;
export const WHEEL_W = 0.1;
export const DECK_TOP = 0.16;
export const FRONT_Z = -0.52;
export const REAR_Z = 0.42;

const QUARTER = Math.PI / 2;
/** Наклон рулевой колонки: от (0,0.17,−0.40) к (0,1.04,−0.60). */
const STEM_RX = -0.23;

/* ---------- кэш геометрий ---------- */

const geoCache = new Map<string, THREE.BufferGeometry>();

function cylGeo(rt: number, rb: number, h: number, seg: number): THREE.BufferGeometry {
  const key = `${rt.toFixed(3)},${rb.toFixed(3)},${h.toFixed(3)},${seg}`;
  let geo = geoCache.get(key);
  if (!geo) {
    geo = new THREE.CylinderGeometry(rt, rb, h, seg);
    geoCache.set(key, geo);
  }
  return geo;
}

function cyl(
  parent: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  rz = 0,
  seg = 12
): THREE.Mesh {
  const mesh = new THREE.Mesh(cylGeo(rt, rb, h, seg), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, 0, rz);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Колесо: tire-группа крутится по оси x, наружу отдаётся pivot и wheel. */
function buildWheel(parent: THREE.Object3D, x: number, z: number): { pivot: THREE.Group; wheel: THREE.Group } {
  const M = G.M;
  const pivot = new THREE.Group();
  pivot.position.set(x, WHEEL_R, z);
  parent.add(pivot);
  const wheel = new THREE.Group();
  pivot.add(wheel);

  // Шина: тёмная резина + поперечные блоки протектора.
  cyl(wheel, WHEEL_R, WHEEL_R, WHEEL_W, M.rubber, 0, 0, 0, 0, QUARTER, 18).castShadow = true;
  const TREADS = 16;
  for (let i = 0; i < TREADS; i++) {
    const a = (i / TREADS) * Math.PI * 2;
    addBox(
      wheel,
      WHEEL_W + 0.01,
      0.035,
      0.05,
      M.rubberDark,
      0,
      Math.cos(a) * (WHEEL_R - 0.012),
      Math.sin(a) * (WHEEL_R - 0.012),
      a
    );
  }
  // Светлый металлический диск + оранжево-медный ободок с обеих сторон, ступица.
  for (const s of SIDES) {
    cyl(wheel, WHEEL_R * 0.62, WHEEL_R * 0.62, 0.02, M.chrome, s * (WHEEL_W / 2 + 0.005), 0, 0, 0, QUARTER, 14);
    cyl(wheel, WHEEL_R * 0.74, WHEEL_R * 0.74, 0.015, M.goldMetal, s * (WHEEL_W / 2 + 0.018), 0, 0, 0, QUARTER, 14);
    cyl(wheel, 0.035, 0.035, 0.05, M.metalDark, s * (WHEEL_W / 2 + 0.03), 0, 0, 0, QUARTER, 8);
  }
  return { pivot, wheel };
}

/** Электросамокат: дека, колонка, вилки, маятники, крылья, колёса, свет. */
function buildScooter(): { group: THREE.Group; wheels: THREE.Group[]; stem: THREE.Group } {
  const M = G.M;
  const scooter = new THREE.Group();
  scooter.name = 'scooterGroup';

  // Низкая вытянутая дека/рама + шероховатая площадка для ног.
  addBox(scooter, 0.26, 0.06, 0.82, M.mattePlastic, 0, 0.13, 0.02).castShadow = true;
  addBox(scooter, 0.2, 0.015, 0.72, M.rubberDark, 0, DECK_TOP + 0.007, 0.02);
  // Синяя/белая LED-полоса по бокам деки (эмиссия, без PointLight).
  for (const s of SIDES) {
    addBoxes(scooter, [
      [0.015, 0.03, 0.42, M.neonCyan, s * 0.138, 0.1, -0.18],
      [0.015, 0.03, 0.3, M.drlMat, s * 0.138, 0.1, 0.27],
    ]);
  }

  // Рулевая колонка: наклонная труба с оранжево-медными кольцами/хомутами.
  // Все детали колонки в одной группе — колонку можно повернуть по её ссылке.
  const stem = new THREE.Group();
  stem.position.set(0, 0.17, -0.4);
  scooter.add(stem);
  cyl(stem, 0.028, 0.028, 0.87, M.metalDark, 0, 0.435, -0.1, STEM_RX, 0, 12);
  for (const y of [0.14, 0.48, 0.8]) cyl(stem, 0.038, 0.038, 0.05, M.goldMetal, 0, y, -0.1 - 0.23 * y, STEM_RX, 0, 12);

  // Прямой руль с грипсами, дисплей по центру и тормозные рычаги.
  addBox(stem, 0.68, 0.035, 0.04, M.chrome, 0, 0.86, -0.21);
  for (const s of SIDES)
    addBoxes(stem, [
      [0.13, 0.04, 0.05, M.rubber, s * 0.31, 0.86, -0.21],
      [0.09, 0.015, 0.025, M.metalDark, s * 0.23, 0.84, -0.25, 0.35],
    ]);
  addBox(stem, 0.1, 0.06, 0.08, M.mattePlastic, 0, 0.83, -0.26, 0.3);
  addBox(stem, 0.07, 0.012, 0.05, M.neonCyan, 0, 0.862, -0.255);

  // Две передние амортизационные вилки и передний маятник к оси.
  for (const s of SIDES) {
    cyl(scooter, 0.022, 0.022, 0.14, M.chrome, s * 0.09, 0.165, -0.46, QUARTER + 0.12, 0, 10);
    cyl(scooter, 0.03, 0.03, 0.34, M.metalDark, s * 0.1, 0.335, -0.495, 0.15, 0, 12);
    addBox(scooter, 0.05, 0.05, 0.16, M.metalDark, s * 0.1, 0.155, -0.45);
  }

  // Задний маятник.
  for (const s of SIDES) addBox(scooter, 0.05, 0.05, 0.18, M.metalDark, s * 0.1, 0.15, 0.34);

  // Короткие чёрные крылья/брызговики.
  addBox(scooter, 0.14, 0.025, 0.2, M.mattePlastic, 0, 0.365, -0.55, 0.2);
  addBox(scooter, 0.14, 0.025, 0.24, M.mattePlastic, 0, 0.375, 0.44, -0.15);

  // Две круглые фары спереди (тёплая оранжево-белая эмиссия).
  for (const s of SIDES) {
    cyl(stem, 0.045, 0.045, 0.06, M.metalDark, s * 0.075, 0.8, -0.22, QUARTER, 0, 12);
    cyl(stem, 0.035, 0.035, 0.02, M.headlightMat, s * 0.075, 0.8, -0.25, QUARTER, 0, 12);
  }

  // Задний габарит/стоп-сигнал (эмиссия, без тяжёлых PointLight).
  addBox(scooter, 0.05, 0.04, 0.05, M.metalDark, 0, 0.19, 0.42);
  addBox(scooter, 0.08, 0.05, 0.03, tailLightBrakeMat, 0, 0.21, 0.45);

  const wheels: THREE.Group[] = [];
  for (const z of [FRONT_Z, REAR_Z])
    for (const s of SIDES) {
      const { pivot, wheel } = buildWheel(scooter, s * 0.001, z);
      void pivot;
      wheels.push(wheel);
    }

  // Склейку статики делает вызывающий код (createVehicleModel): палитра и зоны
  // задаются там, а колёса и колонка остаются живыми группами.
  return { group: scooter, wheels, stem };
}

export interface OffroadScooter {
  scooterGroup: THREE.Group;
  riderGroup: THREE.Group;
  riderNodes: RiderNodes;
  wheels: THREE.Group[];
  stem: THREE.Group;
}

/** Создаёт самокат и райдера; райдер стоит на деке, корпус слегка подан вперёд. */
export function createOffroadScooter(): OffroadScooter {
  const { group: scooterGroup, wheels, stem } = buildScooter();
  const rider = buildRider();
  // Декар: топ площадки y = 0.16, центр деки z ≈ 0.02.
  rider.group.position.set(0, DECK_TOP, 0.06);
  scooterGroup.add(rider.group);
  return { scooterGroup, riderGroup: rider.group, riderNodes: rider.nodes, wheels, stem };
}

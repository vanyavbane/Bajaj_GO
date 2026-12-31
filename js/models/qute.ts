/** Bajaj Qute игрока снаружи и обвес Юры. Салон — cockpit/qute.ts, Qute в потоке — vehicles/passenger.ts. */
import * as THREE from 'three';
import { mergeStatic } from '../mergeStatic.js';
import { G } from '../state.js';
import { plateFor } from './plate.js';
import { accentMat, tailLightBrakeMat } from './playerMaterials.js';
import { SIDES, addBox, addBoxes, addCyl, addTorus } from './shapes.js';
import { ARCH_GAP, addBody } from './vehicles/kit.js';

export const quteExteriorGroup = new THREE.Group();
/** Неон, антикрыло и выхлоп с огнём: только у Qute Юры. */
export const yuraTuningGroup = new THREE.Group();
export const yuraFlames: THREE.Object3D[] = [];
export const quteWheels: THREE.Object3D[] = [];
export const quteFrontPivots: THREE.Object3D[] = [];

/** Радиус колеса: по нему же крутятся колёса. */
export const QUTE_WHEEL_R = 0.26;

// Отдельная автомобильная краска: кузов Qute не должен наследовать
// изменения материала бензобака мотоцикла или общий live-paint шейдер.
const quteBodyMat = new THREE.MeshStandardMaterial({
  color: 0xcbd0d6,
  roughness: 0.38,
  metalness: 0.18,
  envMapIntensity: 1.05,
});

const FRONT_Z = -1.24;
const REAR_Z = 0.62;
/** Борт между арками: пороги, юбки и двери не заходят на колёса. */
const SIDE_Z = (FRONT_Z + REAR_Z) / 2;
const SIDE_LEN = REAR_Z - FRONT_Z - 2 * (QUTE_WHEEL_R + ARCH_GAP);

const QUARTER = Math.PI / 2;
/** Углы пяти спиц и болтов. */
const FIFTHS = [0, 1, 2, 3, 4].map((i) => (i / 5) * Math.PI * 2);

function buildShell(car: THREE.Group): void {
  const M = G.M;
  addBody(car, quteBodyMat, {
    w: 1.34,
    bottom: 0.26,
    top: [
      [0.98, -1.77],
      [0.98, 1.07],
    ],
    wheels: [FRONT_Z, REAR_Z],
    wheelR: QUTE_WHEEL_R,
    wheelW: 0.2,
    trim: M.mattePlastic,
  });
  addBox(car, 1.36, 0.1, 1.98, quteBodyMat, 0, 1.66, -0.18).castShadow = true;
  addBoxes(car, [
    // Капот и верхний слой крыши.
    [1.34, 0.07, 0.62, quteBodyMat, 0, 1.0, -1.44],
    [1.24, 0.03, 1.86, quteBodyMat, 0, 1.72, -0.18],
  ]);
  // Тонкие продольные штамповки крыши вместо неуместных рейлингов.
  for (const x of [-0.38, 0.38]) addBox(car, 0.025, 0.018, 1.68, accentMat, x, 1.735, -0.18);
  addCyl(car, 0.012, 0.012, 0.22, M.chrome, 0, 1.77, 0.62, 0, 0, 8);
}

function buildSide(car: THREE.Group, s: -1 | 1): void {
  const M = G.M;
  const door = s * 0.685;
  const trim = s * 0.705;
  const handle = s * 0.715;
  const frame = s * 0.635;
  addBoxes(car, [
    // Стойки, стекло и его рамка.
    [0.09, 0.72, 0.1, quteBodyMat, s * 0.65, 1.3, -1.08, 0.14],
    [0.09, 0.7, 0.12, M.mattePlastic, s * 0.66, 1.3, -0.15],
    [0.1, 0.7, 0.18, quteBodyMat, s * 0.65, 1.3, 0.72],
    [0.04, 0.56, 1.62, M.glassWindow, s * 0.67, 1.3, -0.16],
    [0.03, 0.025, 1.64, M.mattePlastic, frame, 1.59, -0.16],
    [0.03, 0.025, 1.64, M.mattePlastic, frame, 1.01, -0.16],
    [0.03, 0.58, 0.025, M.mattePlastic, frame, 1.3, -0.98],
    [0.03, 0.58, 0.025, M.mattePlastic, frame, 1.3, 0.66],
    [0.025, 0.5, 0.04, M.mattePlastic, s * 0.655, 1.28, -1.04],
    // Ручки у кромки остекления.
    [0.05, 0.06, 0.18, M.mattePlastic, s * 0.74, 0.88, -0.35],
    [0.05, 0.06, 0.18, M.mattePlastic, s * 0.74, 0.88, 0.35],
    // Зеркало: рычаг, корпус, стекло, шарнир, повторитель.
    [0.18, 0.05, 0.05, M.mattePlastic, s * 0.78, 1.12, -1.02],
    [0.16, 0.14, 0.08, M.mattePlastic, s * 0.88, 1.14, -1.02],
    [0.02, 0.1, 0.06, M.glass, s * 0.965, 1.14, -1.03],
    [0.05, 0.05, 0.05, M.metalDark, s * 0.78, 1.09, -1.0],
    [0.02, 0.03, 0.05, M.amberMat, s * 0.955, 1.08, -1.02],
    // Дверь: полотно, контур, петли, молдинг, замок, ручка.
    [0.04, 0.58, 0.76, quteBodyMat, door, 0.66, SIDE_Z],
    [0.02, 0.025, 0.76, M.mattePlastic, trim, 0.95, SIDE_Z],
    [0.02, 0.025, 0.76, M.mattePlastic, trim, 0.37, SIDE_Z],
    [0.02, 0.58, 0.025, M.mattePlastic, trim, 0.66, SIDE_Z - 0.38],
    [0.02, 0.58, 0.025, M.mattePlastic, trim, 0.66, SIDE_Z + 0.38],
    [0.03, 0.03, 0.08, M.chrome, handle, 0.9, SIDE_Z - 0.32],
    [0.03, 0.03, 0.08, M.chrome, handle, 0.42, SIDE_Z - 0.32],
    [0.02, 0.03, 0.7, M.chrome, handle, 0.5, SIDE_Z],
    [0.02, 0.03, 0.03, M.metalDark, handle, 0.87, SIDE_Z + 0.3],
    [0.02, 0.05, 0.14, M.chrome, handle, 0.87, SIDE_Z + 0.2],
    // Повторитель, порог и его полоса.
    [0.02, 0.03, 0.06, M.amberMat, trim, 0.78, -0.12],
    [0.03, 0.09, SIDE_LEN, M.mattePlastic, door, 0.3, SIDE_Z],
    [0.02, 0.02, SIDE_LEN, M.chrome, s * 0.755, 0.35, SIDE_Z],
    // Водосток и рейлинг.
    [0.018, 0.018, 1.72, M.mattePlastic, s * 0.61, 1.69, -0.18],
  ]);
}

function buildFront(car: THREE.Group): void {
  const M = G.M;
  addBoxes(car, [
    // Тонировка, дворники и омыватели.
    [1.18, 0.1, 0.02, M.smokedGlass, 0, 1.57, -1.11, 0.14],
    [0.5, 0.014, 0.025, M.mattePlastic, -0.2, 1.045, -1.2],
    [0.44, 0.014, 0.025, M.mattePlastic, 0.24, 1.045, -1.2],
    [0.04, 0.02, 0.03, M.mattePlastic, -0.5, 1.045, -1.22],
    [0.04, 0.02, 0.03, M.mattePlastic, 0.5, 1.045, -1.22],
    // Бампер, решётка, эмблема, воздухозаборник, сплиттер.
    [1.42, 0.24, 0.2, M.mattePlastic, 0, 0.42, -1.78],
    [0.72, 0.16, 0.045, M.metalDark, 0, 0.65, -1.79],
    [0.11, 0.07, 0.02, M.chrome, 0, 0.66, -1.835],
    [0.5, 0.1, 0.03, M.metalDark, 0, 0.5, -1.86],
    [0.82, 0.025, 0.025, M.chrome, 0, 0.72, -1.86],
    [1.46, 0.06, 0.18, M.mattePlastic, 0, 0.28, -1.9],
    [0.4, 0.13, 0.02, plateFor('qute'), 0, 0.42, -1.9],
  ]);
  for (const i of [-2, -1, 0, 1, 2]) addBox(car, 0.055, 0.18, 0.02, M.mattePlastic, i * 0.13, 0.66, -1.825);
  for (const s of SIDES) {
    addBoxes(car, [
      // Фара: корпус, стекло, отражатель, ходовые огни, противотуманка.
      [0.31, 0.22, 0.055, M.mattePlastic, s * 0.49, 0.79, -1.8],
      [0.27, 0.18, 0.02, M.glass, s * 0.49, 0.79, -1.835],
      [0.19, 0.105, 0.018, M.headlightMat, s * 0.49, 0.79, -1.85],
      [0.075, 0.16, 0.018, M.amberMat, s * 0.615, 0.79, -1.85],
      // Поворотник на ножке, клык бампера, подсветка номера.
      [0.02, 0.02, 0.08, M.chrome, s * 0.68, 0.62, -1.78],
      [0.03, 0.05, 0.06, M.amberMat, s * 0.71, 0.62, -1.74],
      [0.28, 0.2, 0.06, quteBodyMat, s * 0.6, 0.45, -1.88],
      [0.05, 0.02, 0.02, M.drlMat, s * 0.14, 0.5, -1.9],
    ]);
  }
}

function buildRear(car: THREE.Group): void {
  const M = G.M;
  addBoxes(car, [
    [1.12, 0.48, 0.045, M.glassWindow, 0, 1.31, 0.8],
    [1.24, 0.12, 0.08, M.mattePlastic, 0, 1.57, 0.83],
    // Верхний стоп-сигнал.
    [0.52, 0.035, 0.025, tailLightBrakeMat, 0, 1.6, 0.83],
    // Бампер, накладка, номер, диффузор.
    [1.42, 0.24, 0.2, M.mattePlastic, 0, 0.42, 1.06],
    [0.9, 0.05, 0.02, M.chrome, 0, 0.6, 1.19],
    [0.4, 0.13, 0.02, plateFor('qute'), 0, 0.42, 1.18],
    [1.4, 0.08, 0.2, M.metalDark, 0, 0.28, 1.16],
  ]);
  for (const i of [-2, -1, 0, 1, 2]) addBox(car, 0.04, 0.02, 0.16, M.metalDark, i * 0.22, 0.24, 1.16);
  for (const s of SIDES) {
    addBoxes(car, [
      // Фонарь: корпус и стоп-сигнал.
      [0.29, 0.22, 0.05, M.mattePlastic, s * 0.49, 0.8, 1.08],
      [0.23, 0.16, 0.04, tailLightBrakeMat, s * 0.49, 0.8, 1.11],
      // Поворотник на ножке, катафот, клык бампера, подсветка номера.
      [0.02, 0.02, 0.08, M.chrome, s * 0.68, 0.72, 1.08],
      [0.03, 0.05, 0.06, M.amberMat, s * 0.71, 0.72, 1.04],
      [0.1, 0.04, 0.02, M.filterRed, s * 0.31, 0.4, 1.18],
      [0.06, 0.14, 0.06, M.metalDark, s * 0.6, 0.4, 1.16],
      [0.05, 0.02, 0.02, M.drlMat, s * 0.14, 0.5, 1.18],
    ]);
  }
}

function buildWheel(car: THREE.Group, side: -1 | 1, z: number): void {
  const M = G.M;
  const pivot = new THREE.Group();
  const wheel = new THREE.Group();
  pivot.position.set(side * 0.55, QUTE_WHEEL_R, z);
  pivot.add(wheel);
  car.add(pivot);

  // Шина, диск, втулка.
  addCyl(wheel, QUTE_WHEEL_R, QUTE_WHEEL_R, 0.2, M.rubber, 0, 0, 0, 0, QUARTER, 14).castShadow = true;
  addCyl(wheel, 0.15, 0.15, 0.21, accentMat, 0, 0, 0, 0, QUARTER, 8);
  addCyl(wheel, 0.06, 0.06, 0.24, M.chrome, 0, 0, 0, 0, QUARTER);
  for (const s of SIDES) {
    addCyl(wheel, 0.235, 0.235, 0.025, M.rubberDark, s * 0.1, 0, 0, 0, QUARTER, 14);
    for (const a of FIFTHS) {
      addBox(wheel, 0.04, 0.3, 0.05, M.chrome, s * 0.105, Math.cos(a) * 0.11, Math.sin(a) * 0.11, a);
    }
  }
  for (const a of FIFTHS) {
    addBox(wheel, 0.03, 0.03, 0.03, M.metalDark, 0.115, Math.cos(a) * 0.085, Math.sin(a) * 0.085);
  }

  quteWheels.push(wheel);
  if (z !== FRONT_Z) return;
  // Суппорт поворачивает с колесом, но не крутится.
  addBox(pivot, 0.05, 0.1, 0.08, M.filterRed, -side * 0.13, 0.12, 0);
  quteFrontPivots.push(pivot);
}

function buildYuraTuning(kit: THREE.Group): void {
  const M = G.M;
  addBoxes(kit, [
    // Сплиттер, диффузор, антикрыло, люстра на крыше.
    [1.48, 0.07, 0.28, M.neonCyan, 0, 0.25, -1.84],
    [1.46, 0.08, 0.22, M.neonMagenta, 0, 0.25, 1.1],
    [1.5, 0.06, 0.3, M.neonMagenta, 0, 1.88, 0.84, 0.12],
    [0.94, 0.07, 0.12, M.neonCyan, 0, 1.72, -1.04],
  ]);
  for (const s of SIDES) {
    addBoxes(kit, [
      // Юбка, расширитель, полоса на крыше, акценты на крыльях, стойка антикрыла.
      [0.12, 0.1, SIDE_LEN, M.neonCyan, s * 0.76, 0.26, SIDE_Z],
      [0.08, 0.3, SIDE_LEN, M.mattePlastic, s * 0.74, 0.46, SIDE_Z],
      [0.08, 0.018, 1.72, M.neonMagenta, s * 0.22, 1.75, -0.18],
      [0.1, 0.03, 0.18, M.neonCyan, s * 0.72, 0.74, -1.5],
      [0.1, 0.03, 0.18, M.neonMagenta, s * 0.72, 0.72, 0.9],
      [0.08, 0.46, 0.24, M.metalDark, s * 0.52, 1.84, 0.72, -0.25],
    ]);
    addCyl(kit, 0.08, 0.08, 0.36, M.chrome, s * 0.36, 0.34, 1.18, QUARTER);
    addTorus(kit, 0.09, 0.012, M.neonCyan, s * 0.36, 0.34, 1.0, 0, 0, 0, 4, 14);
    yuraFlames.push(addBox(kit, 0.14, 0.14, 0.45, M.neonYellow, s * 0.36, 0.34, 1.48));
  }
}

/** Возвращает лобовое стекло и дефлектор: их меняет тюнинг. */
export function buildQuteExterior(): { windshield: THREE.Mesh; deflector: THREE.Group } {
  const car = quteExteriorGroup;
  G.bikeRoot.add(car);
  buildShell(car);
  for (const s of SIDES) buildSide(car, s);
  buildFront(car);
  buildRear(car);
  for (const z of [FRONT_Z, REAR_Z]) for (const s of SIDES) buildWheel(car, s, z);
  buildYuraTuning(yuraTuningGroup);

  const windshield = addBox(car, 1.26, 0.64, 0.05, G.M.glassWindow, 0, 1.3, -1.12, 0.14);
  const deflector = new THREE.Group();
  addBox(deflector, 1.34, 0.22, 0.14, G.M.smokedGlass, 0, 1.56, -1.16, -0.28);
  car.add(deflector, yuraTuningGroup);

  // Отдельными остаются только части, которые крутят, прячут или перекрашивают по ссылке.
  mergeStatic(yuraTuningGroup, { keep: yuraFlames });
  for (const wheel of quteWheels) mergeStatic(wheel);
  mergeStatic(car, {
    keep: [yuraTuningGroup, deflector, windshield, ...quteWheels, ...quteFrontPivots],
  });
  return { windshield, deflector };
}

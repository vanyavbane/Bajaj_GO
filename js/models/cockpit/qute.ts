/** Салон Qute от первого лица. */
import * as THREE from 'three';
import { plane } from '../../geom.js';
import { mergeStatic } from '../../mergeStatic.js';
import { windowLitMat } from '../../roadside/models.js';
import { G } from '../../state.js';
import { accentMat, dashTex, tankMat } from '../playerMaterials.js';
import { SIDES, addBox, addBoxes, addCyl, addTorus, put } from '../shapes.js';

export const quteCockpitGroup = new THREE.Group();
export const quteSteeringWheelPivot = new THREE.Group();
/** Неон салона: только у Qute Юры. */
export const quteYuraInteriorNeon = new THREE.Group();

function buildSteeringWheel(): void {
  const M = G.M;
  const wheel = quteSteeringWheelPivot;
  // У Qute приборный блок расположен по центру торпедо, руль — слева.
  wheel.position.set(-0.42, -0.28, -0.58);
  wheel.rotation.x = -0.32;
  const r = 0.215;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    addBox(
      wheel,
      0.125,
      0.042,
      0.042,
      i === 3 ? accentMat : M.mattePlastic,
      Math.cos(a) * r,
      Math.sin(a) * r,
      0,
      0,
      0,
      a + Math.PI / 2
    );
  }
  addTorus(wheel, r, 0.013, M.rubber, 0, 0, 0.006, 0, 0, 0, 4, 24);
  addCyl(wheel, 0.068, 0.068, 0.048, M.metalDark, 0, 0, 0, Math.PI / 2);
  addBoxes(wheel, [
    [0.065, 0.028, 0.055, accentMat, 0, 0, 0],
    [0.03, 0.014, 0.06, M.chrome, 0, 0, 0.01],
    [0.18, 0.036, 0.032, M.chrome, -0.1, -0.02, 0, 0, 0, 0.18],
    [0.18, 0.036, 0.032, M.chrome, 0.1, -0.02, 0, 0, 0, -0.18],
    [0.042, 0.16, 0.032, M.chrome, 0, -0.11, 0],
  ]);
  for (const s of SIDES) addBox(wheel, 0.075, 0.085, 0.09, M.mattePlastic, s * r, 0.02, 0.02);
}

/** Возвращает лобовое стекло: тюнинг меняет ему материал. */
export function buildQuteCockpit(): THREE.Mesh {
  const q = quteCockpitGroup;
  const neon = quteYuraInteriorNeon;
  const M = G.M;
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e2634, roughness: 0.85 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.92, metalness: 0.06 });
  const carpetMat = new THREE.MeshStandardMaterial({ color: 0x191d23, roughness: 0.98 });

  addBoxes(q, [
    [1.56, 0.08, 1.38, roofMat, 0, 0.43, -0.52, 0.05],
    [1.4, 0.02, 1.2, M.rubber, 0, 0.475, -0.56, 0.05],
    [1.5, 0.05, 1.06, floorMat, 0, -0.5, -0.24],
    [0.66, 0.012, 0.54, carpetMat, -0.06, -0.466, -0.36],
    [0.26, 0.1, 0.92, roofMat, 0, -0.42, -0.2],
    [0.28, 0.018, 0.88, M.mattePlastic, 0, -0.36, -0.2],
    [1.46, 0.04, 0.06, M.metalDark, 0, -0.46, -0.75],
    [0.28, 0.08, 0.04, M.mattePlastic, 0, 0.28, -0.88],
    [0.25, 0.06, 0.015, M.glass, 0, 0.28, -0.86],
    [0.16, 0.03, 0.1, windowLitMat, 0, 0.38, -0.62],
    [1.18, 0.08, 0.01, M.smokedGlass, 0, 0.3, -0.98, 0.2],
    [0.36, 0.012, 0.02, M.mattePlastic, -0.2, -0.26, -1.115, 0.2],
    [0.3, 0.012, 0.02, M.mattePlastic, 0.22, -0.26, -1.115, 0.2],
    [0.56, 0.025, 0.03, M.mattePlastic, 0.12, -0.23, -1.12, 0, 0, 0.14],
    [1.48, 0.34, 0.48, M.mattePlastic, 0, -0.44, -0.96, -0.08],
    [0.62, 0.28, 0.22, M.metalDark, 0, -0.3, -0.96, -0.22],
    [0.66, 0.04, 0.26, M.mattePlastic, 0, -0.245, -0.9, -0.34],
    [0.36, 0.16, 0.04, M.mattePlastic, 0.42, -0.42, -0.8, 0, -0.2],
    [0.33, 0.016, 0.015, M.metalDark, 0.42, -0.35, -0.79, 0, -0.2],
    [0.33, 0.016, 0.015, M.metalDark, 0.42, -0.49, -0.79, 0, -0.2],
    [0.05, 0.02, 0.02, M.chrome, 0.42, -0.4, -0.78, 0, -0.2],
    [0.22, 0.16, 0.015, M.chrome, 0.38, -0.3, -0.85, -0.2],
    [0.18, 0.12, 0.01, M.glass, 0.38, -0.3, -0.842, -0.2],
    [0.05, 0.05, 0.06, M.mattePlastic, 0.46, -0.42, -0.73, 0.4],
  ]);
  for (let i = 0; i < 5; i++) addBox(q, 0.6, 0.008, 0.016, M.mattePlastic, -0.06, -0.456, -0.16 - i * 0.085);
  for (let i = 0; i < 3; i++) addBox(q, 0.04, 0.025, 0.02, M.mattePlastic, 0.32 + i * 0.06, -0.44, -0.86);
  addTorus(q, 0.06, 0.008, M.chrome, 0, 0.38, -0.625);
  addCyl(q, 0.012, 0.012, 0.16, M.chrome, 0.46, -0.48, -0.78, 0.4);
  const windshield = addBox(q, 1.32, 0.72, 0.015, M.glassWindow, 0, 0.04, -1.04, 0.2);

  for (const s of SIDES) {
    addBoxes(q, [
      [0.05, 0.11, 0.96, M.mattePlastic, s * 0.73, -0.42, -0.24],
      [0.02, 0.015, 0.9, M.chrome, s * 0.7, -0.355, -0.24],
      [0.42, 0.11, 0.03, M.mattePlastic, s * 0.34, 0.33, -0.94, 0.18],
      [0.095, 0.88, 0.11, tankMat, s * 0.68, 0.02, -1.02, 0.2, 0, -s * 0.06],
      [0.03, 0.68, 0.92, M.glassWindow, s * 0.73, 0.02, -0.52],
      [0.24, 0.15, 0.05, M.mattePlastic, s * 0.86, -0.08, -0.88, 0, -s * 0.26],
      [0.2, 0.12, 0.02, M.glass, s * 0.85, -0.08, -0.85, 0, -s * 0.26],
      [0.12, 0.03, 0.03, M.chrome, s * 0.69, -0.02, -0.74],
      [0.1, 0.035, 0.3, M.mattePlastic, s * 0.66, -0.16, -0.4],
      [0.02, 0.1, 0.24, M.mattePlastic, s * 0.71, -0.3, -0.68],
      [0.03, 0.02, 1.1, M.chrome, s * 0.55, 0.49, -0.56],
    ]);
    addCyl(q, 0.045, 0.045, 0.02, M.metalDark, s * 0.72, -0.26, -0.8, 0, Math.PI / 2).rotation.y = s * 0.2;
    addTorus(q, 0.045, 0.008, M.chrome, s * 0.725, -0.26, -0.8, 0, Math.PI / 2);
    addBoxes(neon, [
      [0.018, 0.015, 1.0, M.neonMagenta, s * 0.5, 0.5, -0.56],
      [0.02, 0.012, 0.9, M.neonCyan, s * 0.62, -0.455, -0.26],
      [0.02, 0.012, 0.5, M.neonMagenta, s * 0.36, -0.455, -0.36],
      [0.03, 0.02, 0.03, M.neonCyan, s * 0.12, 0.04, -0.6],
    ]);
  }

  for (const vx of [-0.24, 0, 0.24]) {
    addCyl(q, 0.032, 0.032, 0.02, M.metalDark, vx, -0.34, -0.88, 0, Math.PI / 2);
    addTorus(q, 0.034, 0.006, M.chrome, vx, -0.34, -0.89, 0, Math.PI / 2);
    addTorus(neon, 0.042, 0.005, M.neonCyan, vx, -0.34, -0.9, 0, Math.PI / 2);
  }

  for (const [x, w, h] of [
    // Педали сгруппированы в левом водительском пространстве.
    [-0.08, 0.12, 0.13],
    [-0.3, 0.11, 0.14],
    [-0.6, 0.11, 0.12],
  ]) {
    const pedal = new THREE.Group();
    q.add(pedal);
    pedal.position.set(x, -0.47, -0.62);
    addBoxes(pedal, [
      [0.05, 0.16, 0.05, M.metalDark, 0, 0.08, 0.04, -0.25],
      [w, h, 0.035, M.mattePlastic, 0, 0.21, 0.02, 0.42],
      [w * 0.86, h * 0.72, 0.012, M.rubber, 0, 0.21, 0.048, 0.42],
      [w + 0.014, 0.012, 0.042, M.chrome, 0, 0.21 + h / 2, 0.02, 0.42],
    ]);
    addCyl(pedal, 0.022, 0.022, 0.12, M.chrome, 0, 0.155, 0, 0, Math.PI / 2);
    for (let r = 0; r < 3; r++) addBox(pedal, w * 0.7, 0.012, 0.01, M.metalDark, 0, 0.17 + r * 0.04, 0.056, 0.42);
  }

  // Центральный спидометр вынесен на переднюю грань консоли, ближе к камере.
  // Отдельная рамка и двусторонний яркий материал не дают экрану потеряться в тёмной торпедо.
  addBox(q, 0.30, 0.15, 0.025, M.metalDark, 0, -0.26, -0.84);
  put(
    q,
    plane(0.26, 0.115),
    new THREE.MeshBasicMaterial({
      map: dashTex,
      color: 0xffffff,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
    0,
    -0.26,
    -0.82,
    -0.08
  );

  addBoxes(neon, [
    [1.36, 0.022, 0.025, M.neonCyan, 0, -0.27, -0.74],
    [1.36, 0.02, 0.025, M.neonMagenta, 0, 0.37, -0.92],
    [0.9, 0.012, 0.02, M.neonCyan, 0, -0.245, -0.95, -0.34],
  ]);
  q.add(neon);
  // Колонка рулевого вала смещена вместе с рулём.
  addCyl(q, 0.055, 0.065, 0.32, M.metalDark, -0.42, -0.34, -0.72, 1.22);

  buildSteeringWheel();
  q.add(quteSteeringWheelPivot);

  // Отдельно остаётся то, что крутят, прячут или перекрашивают.
  const parts = [quteSteeringWheelPivot, quteYuraInteriorNeon];
  for (const part of parts) mergeStatic(part, { live: true });
  mergeStatic(q, { keep: [...parts, windshield], live: true });
  return windshield;
}

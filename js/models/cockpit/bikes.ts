/** Мотоцикл от первого лица: общие руль и приборка, бак и обвес каждой модели. */
import * as THREE from 'three';
import { plane } from '../../geom.js';
import { mergeStatic } from '../../mergeStatic.js';
import { G } from '../../state.js';
import { accentMat, dashTex, tankMat } from '../playerMaterials.js';
import { SIDES, addBox, addBoxes, addCyl, addTorus, put } from '../shapes.js';

export const bikeCockpitGroup = new THREE.Group();
/** Руль Pulsar и Dominar. У Boxer и Avenger свой. */
export const bikeCockpitHandlebarGroup = new THREE.Group();
export const pulsarCockpitGroup = new THREE.Group();
export const boxerCockpitGroup = new THREE.Group();
export const dominarCockpitGroup = new THREE.Group();
export const avengerCockpitGroup = new THREE.Group();
/** Хром-ободки круглых приборов: видны только при hudStyle === 'round'. */
export const roundDashBezelGroup = new THREE.Group();

function addRoundMirror(
  target: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  r: number,
  depth: number,
  glassR: number,
  glassDepth: number,
  glassDz: number
): void {
  addCyl(target, r, r, depth, G.M.chrome, x, y, z, Math.PI / 2, 0, 12);
  addCyl(target, glassR, glassR, glassDepth, G.M.glass, x, y, z + glassDz, Math.PI / 2, 0, 12);
}

function addRoundHeadlight(
  target: THREE.Object3D,
  y: number,
  z: number,
  r: number,
  len: number,
  lensR: number,
  bezelR: number,
  bezelTube: number
): void {
  addCyl(target, r, r - 0.01, len, G.M.chrome, 0, y, z, Math.PI / 2);
  addCyl(target, lensR, lensR, 0.03, G.M.headlightMat, 0, y, z - len * 0.5, Math.PI / 2);
  addTorus(target, bezelR, bezelTube, G.M.chrome, 0, y, z - len * 0.5 - 0.01);
}

function buildPulsar(): void {
  const M = G.M;
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
  const g = pulsarCockpitGroup;
  addBoxes(g, [
    [0.92, 0.34, 0.95, tankMat, 0, -0.78, -0.82, -0.15],
    [0.72, 0.22, 0.52, tankMat, 0, -0.66, -1.16, -0.25],
  ]);
  addCyl(g, 0.07, 0.07, 0.035, M.chrome, 0, -0.605, -0.9, Math.PI / 2);

  addBoxes(g, [
    [0.56, 0.34, 0.28, tankMat, 0, -0.66, -1.28, -0.18],
    [0.42, 0.06, 0.04, accentMat, 0, -0.5, -1.38, -0.22],
  ]);

  for (const s of SIDES) {
    addBoxes(g, [
      [0.04, 0.1, 0.48, accentMat, s * 0.465, -0.74, -0.94, -0.12, 0, s * 0.16],
      [0.02, 0.06, 0.3, M.mattePlastic, s * 0.47, -0.78, -0.78, -0.12, 0, s * 0.16],
    ]);
    addBox(g, 0.14, 0.26, 0.82, M.mattePlastic, s * 0.46, -0.76, -0.86, -0.12, 0, s * 0.16);
    addCyl(g, 0.038, 0.038, 0.95, M.chrome, s * 0.22, -0.62, -1.12, 0.32);
    addBoxes(g, [
      [0.22, 0.24, 0.68, sleeveMat, s * 0.68, -0.34, -0.24, 0.15, 0, -s * 0.14],
      [0.18, 0.14, 0.22, M.mattePlastic, s * 0.77, -0.19, -0.64, 0, 0, -s * 0.08],
    ]);
  }
}

function buildBoxer(): void {
  const M = G.M;
  const g = boxerCockpitGroup;
  addBoxes(g, [
    [0.84, 0.3, 0.86, tankMat, 0, -0.8, -0.82, -0.12],
    [0.7, 0.16, 0.34, tankMat, 0, -0.69, -1.18, -0.22],
  ]);
  addCyl(g, 0.07, 0.07, 0.035, M.chrome, 0, -0.62, -0.88, Math.PI / 2);
  addBox(g, 1.22, 0.05, 0.06, M.chrome, 0, -0.1, -0.74);
  for (const s of SIDES) {
    addBoxes(g, [
      [0.025, 0.06, 0.5, accentMat, s * 0.425, -0.76, -0.9, -0.12],
      [0.015, 0.025, 0.5, M.chrome, s * 0.447, -0.7, -0.9, -0.12],
    ]);
    addBoxes(g, [
      [0.05, 0.11, 0.07, M.chrome, s * 0.22, -0.16, -0.77, 0, 0, s * 0.18],
      [0.2, 0.075, 0.32, M.rubber, s * 0.62, -0.06, -0.74, 0, 0, s * 0.14],
      [0.18, 0.02, 0.035, M.chrome, s * 0.57, -0.06, -0.9, 0, -s * 0.2],
    ]);
    addCyl(g, 0.015, 0.02, 0.48, M.chrome, s * 0.66, 0.12, -0.7, 0, -s * 0.4);
    addRoundMirror(g, s * 0.755, 0.36, -0.69, 0.075, 0.03, 0.062, 0.018, 0.015);
  }
  addRoundHeadlight(g, -0.34, -1.5, 0.16, 0.18, 0.135, 0.14, 0.012);
}

function buildDominar(): void {
  const M = G.M;
  const g = dominarCockpitGroup;
  addBoxes(g, [
    [1.0, 0.42, 0.98, tankMat, 0, -0.8, -0.82, -0.14],
    [0.78, 0.2, 0.5, tankMat, 0, -0.66, -1.18, -0.26],
  ]);
  for (const s of SIDES) {
    addBoxes(g, [
      [0.09, 0.34, 0.76, tankMat, s * 0.5, -0.78, -0.86, -0.14, s * 0.1],
      [0.035, 0.07, 0.56, accentMat, s * 0.545, -0.7, -0.9, -0.14, s * 0.1],
      [0.03, 0.16, 0.3, M.mattePlastic, s * 0.52, -0.82, -0.82, -0.14],
    ]);
  }
  addCyl(g, 0.075, 0.075, 0.04, M.chrome, 0, -0.575, -0.9, Math.PI / 2);
  addBoxes(g, [
    [0.7, 0.26, 0.24, tankMat, 0, -0.58, -1.34, -0.22],
    [0.56, 0.05, 0.03, M.drlMat, 0, -0.46, -1.45, -0.22],
    [0.72, 0.05, 0.3, M.mattePlastic, 0, -0.3, -0.95, -0.2],
    [0.46, 0.03, 0.02, M.chrome, 0, -0.48, -1.09, -0.2],
  ]);
}

function buildAvenger(): void {
  const M = G.M;
  const g = avengerCockpitGroup;
  addBoxes(g, [
    [0.9, 0.36, 0.72, tankMat, 0, -0.78, -0.92, -0.14],
    [0.78, 0.26, 0.44, tankMat, 0, -0.69, -1.18, -0.24],
    [0.6, 0.12, 0.26, tankMat, 0, -0.62, -1.35, -0.3],
    [0.03, 0.03, 0.84, M.chrome, 0, -0.59, -0.95, -0.14],
  ]);
  addCyl(g, 0.085, 0.085, 0.04, M.chrome, 0, -0.59, -0.95, Math.PI / 2);
  addBox(g, 0.52, 0.05, 0.06, M.chrome, 0, -0.1, -0.62);
  for (const s of SIDES) {
    addBoxes(g, [
      [0.025, 0.08, 0.72, accentMat, s * 0.46, -0.74, -0.98, -0.14],
      [0.02, 0.025, 0.6, M.chrome, s * 0.475, -0.67, -0.98, -0.14],
    ]);
    addBoxes(g, [
      // Руль одной трубой: подъём от середины и прямой конец под рукояткой.
      [0.33, 0.048, 0.055, M.chrome, s * 0.37, -0.03, -0.62, 0, 0, s * 0.494],
      [0.5, 0.045, 0.05, M.chrome, s * 0.73, 0.04, -0.61],
      [0.24, 0.1, 0.36, M.mattePlastic, s * 0.86, 0.02, -0.6, 0, 0, s * 0.1],
      [0.19, 0.08, 0.32, M.rubber, s * 0.92, 0.05, -0.58, 0, 0, s * 0.12],
    ]);
    addCyl(g, 0.016, 0.022, 0.5, M.chrome, s * 0.75, 0.27, -0.6, 0, -s * 0.3);
    addRoundMirror(g, s * 0.83, 0.55, -0.59, 0.085, 0.035, 0.07, 0.02, 0.02);
    addCyl(g, 0.036, 0.03, 1.05, M.chrome, s * 0.3, -0.62, -1.24, 0.46);
  }
  addRoundHeadlight(g, -0.36, -1.52, 0.17, 0.2, 0.145, 0.15, 0.013);
  addBox(g, 0.3, 0.035, 0.16, M.chrome, 0, -0.16, -1.56, 0.3);
}

function buildHandlebar(): void {
  const M = G.M;
  const g = bikeCockpitHandlebarGroup;
  for (const s of SIDES) {
    addCyl(g, 0.04, 0.048, 0.28, M.chrome, s * 0.32, -0.28, -0.94, 0, s * 0.12);
    addCyl(g, 0.018, 0.024, 0.55, M.mattePlastic, s * 0.82, 0.02, -0.78, 0, -s * 0.48);
    addBoxes(g, [
      [0.22, 0.09, 0.34, M.mattePlastic, s * 0.78, -0.18, -0.82, 0, 0, s * 0.08],
      [0.16, 0.12, 0.18, M.metalDark, s * 0.58, -0.19, -0.86],
      [0.18, 0.025, 0.04, M.chrome, s * 0.74, -0.18, -0.97, 0, -s * 0.18],
      [0.34, 0.19, 0.045, M.mattePlastic, s * 1.05, 0.21, -0.72, 0, -s * 0.2, s * 0.12],
      [0.29, 0.15, 0.015, M.glass, s * 1.05, 0.21, -0.695, 0, -s * 0.2, s * 0.12],
    ]);
  }
}

function buildDash(): void {
  const M = G.M;
  const screen = new THREE.MeshBasicMaterial({
    map: dashTex,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  addBox(bikeCockpitGroup, 0.68, 0.34, 0.08, M.mattePlastic, 0, -0.39, -0.96, -0.22);
  put(bikeCockpitGroup, plane(0.58, 0.3), screen, 0, -0.375, -0.82, -0.22).renderOrder = 2;
  addBox(bikeCockpitGroup, 1.12, 0.055, 0.06, M.chrome, 0, -0.24, -0.92);
  addTorus(roundDashBezelGroup, 0.119, 0.009, M.chrome, -0.145, -0.375, -0.807, -0.22, 0, 0, 6, 22);
  addTorus(roundDashBezelGroup, 0.104, 0.009, M.chrome, 0.131, -0.375, -0.807, -0.22, 0, 0, 6, 22);
  roundDashBezelGroup.visible = false;
}

/** Возвращает детали тюнинга: их показывают, когда они куплены. */
export function buildBikeCockpit(): { visor: THREE.Group; brakeCylinder: THREE.Mesh } {
  const M = G.M;
  const visor = new THREE.Group();
  addBoxes(visor, [
    [0.64, 0.46, 0.025, M.smokedGlass, 0, -0.02, -1.26, -0.36],
    [0.48, 0.12, 0.028, M.smokedGlass, 0, 0.2, -1.18, -0.2],
    [0.035, 0.22, 0.035, M.metalDark, -0.24, -0.12, -1.26, -0.36],
    [0.035, 0.22, 0.035, M.metalDark, 0.24, -0.12, -1.26, -0.36],
  ]);
  const brakeCylinder = addCyl(bikeCockpitGroup, 0.045, 0.045, 0.09, M.goldMetal, 0.56, -0.11, -0.86);
  buildDash();
  buildHandlebar();
  buildPulsar();
  buildBoxer();
  buildDominar();
  buildAvenger();

  // Каждая группа, которую показывают отдельно или крутят, склеивается сама по себе.
  const parts = [
    pulsarCockpitGroup,
    bikeCockpitHandlebarGroup,
    boxerCockpitGroup,
    dominarCockpitGroup,
    avengerCockpitGroup,
    roundDashBezelGroup,
    visor,
  ];
  for (const part of parts) {
    bikeCockpitGroup.add(part);
    mergeStatic(part, { live: true });
  }
  mergeStatic(bikeCockpitGroup, { keep: [...parts, brakeCylinder], live: true });
  return { visor, brakeCylinder };
}

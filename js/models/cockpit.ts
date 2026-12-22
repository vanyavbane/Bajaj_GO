import * as THREE from 'three';
import { box, cylinder, plane } from '../geom.js';
import { mergeStatic } from '../mergeStatic.js';
import { G } from '../state.js';
import { accentMat, dashTex, tankMat } from './playerMaterials.js';
import { windowLitMat } from '../roadside/models.js';

export let roundDashBezelGroup: THREE.Group;

export let riderPivot: THREE.Group;

export let quteYuraInteriorNeon: THREE.Group;

export let quteSteeringWheelPivot: THREE.Group;

export let quteCockpitGroup: THREE.Group;

export let pulsarCockpitGroup: THREE.Group;

export let dominarCockpitGroup: THREE.Group;

export let boxerCockpitGroup: THREE.Group;

export let bikeCockpitHandlebarGroup: THREE.Group;

export let bikeCockpitGroup: THREE.Group;

export let avengerCockpitGroup: THREE.Group;

type BoxSpec = readonly [number, number, number, THREE.Material, number, number, number, number?, number?, number?];

const SIDES = [-1, 1] as const;

function addBox(
  target: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(box(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  target.add(m);
  return m;
}

function addBoxes(target: THREE.Object3D, list: readonly BoxSpec[]): void {
  for (const [w, h, d, mat, x, y, z, rx, ry, rz] of list) addBox(target, w, h, d, mat, x, y, z, rx, ry, rz);
}

function addCyl(
  target: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  rz = 0,
  seg = 10
): THREE.Mesh {
  const m = new THREE.Mesh(cylinder(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, 0, rz);
  target.add(m);
  return m;
}

function addTorus(
  target: THREE.Object3D,
  radius: number,
  tube: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  rSeg = 5,
  tSeg = 20
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, rSeg, tSeg), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  target.add(m);
  return m;
}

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

function childGroup(parent: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  parent.add(g);
  return g;
}

function buildQuteCockpit(quteDashMat: THREE.Material): THREE.Mesh {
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
    [1.18, 0.08, 0.01, M.smokedGlass, 0, 0.3, -1.03, -0.2],
    [0.36, 0.012, 0.02, M.mattePlastic, -0.2, -0.27, -1.0, -0.2],
    [0.3, 0.012, 0.02, M.mattePlastic, 0.22, -0.27, -1.0, -0.2],
    [0.56, 0.025, 0.03, M.mattePlastic, 0.12, -0.24, -1.05, 0, 0, 0.14],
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
  const windshield = addBox(q, 1.32, 0.72, 0.015, M.glassWindow, 0, 0.04, -1.04, -0.2);

  for (const s of SIDES) {
    addBoxes(q, [
      [0.05, 0.11, 0.96, M.mattePlastic, s * 0.73, -0.42, -0.24],
      [0.02, 0.015, 0.9, M.chrome, s * 0.7, -0.355, -0.24],
      [0.42, 0.11, 0.03, M.mattePlastic, s * 0.34, 0.33, -0.94, 0.18],
      [0.095, 0.88, 0.11, tankMat, s * 0.68, 0.02, -0.96, -0.22, 0, -s * 0.06],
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
    [0.34, 0.12, 0.13],
    [0.12, 0.11, 0.14],
    [-0.18, 0.11, 0.12],
  ]) {
    const pedal = childGroup(q);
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

  const dash = new THREE.Mesh(plane(0.52, 0.23), quteDashMat);
  dash.position.set(0, -0.295, -0.845);
  dash.rotation.x = -0.22;
  q.add(dash);

  addBoxes(neon, [
    [1.36, 0.022, 0.025, M.neonCyan, 0, -0.27, -0.74],
    [1.36, 0.02, 0.025, M.neonMagenta, 0, 0.37, -0.92],
    [0.9, 0.012, 0.02, M.neonCyan, 0, -0.245, -0.95, -0.34],
  ]);
  q.add(neon);
  addCyl(q, 0.055, 0.065, 0.32, M.metalDark, 0, -0.34, -0.72, 1.22);

  // Руль Qute.
  const wheel = quteSteeringWheelPivot;
  wheel.position.set(0, -0.28, -0.58);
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
  q.add(wheel);

  return windshield;
}

export function buildCockpits() {
  const M = G.M;
  riderPivot = childGroup(G.bikeRoot);
  riderPivot.position.set(0, 1.56, 0.35);
  riderPivot.add(G.camera);

  // Кокпит крепится к мотоциклу, а не к камере: высота камеры двигает только камеру.
  bikeCockpitGroup = childGroup(riderPivot);
  quteCockpitGroup = childGroup(riderPivot);

  const bikeDashMat = new THREE.MeshBasicMaterial({
    map: dashTex,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const quteDashMat = new THREE.MeshBasicMaterial({ map: dashTex });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });

  /* ---------- базовый кокпит Pulsar ---------- */
  pulsarCockpitGroup = childGroup(bikeCockpitGroup);
  addBoxes(pulsarCockpitGroup, [
    [0.92, 0.34, 0.95, tankMat, 0, -0.78, -0.82, -0.15],
    [0.72, 0.22, 0.52, tankMat, 0, -0.66, -1.16, -0.25],
  ]);
  addCyl(pulsarCockpitGroup, 0.07, 0.07, 0.035, M.chrome, 0, -0.605, -0.9, Math.PI / 2);

  addBoxes(pulsarCockpitGroup, [
    [0.56, 0.34, 0.28, tankMat, 0, -0.66, -1.28, -0.18],
    [0.42, 0.06, 0.04, accentMat, 0, -0.5, -1.38, -0.22],
  ]);

  const tuneBikeWindshieldCockpit = childGroup(bikeCockpitGroup);
  addBoxes(tuneBikeWindshieldCockpit, [
    [0.64, 0.46, 0.025, M.smokedGlass, 0, -0.02, -1.26, -0.36],
    [0.48, 0.12, 0.028, M.smokedGlass, 0, 0.2, -1.18, -0.2],
    [0.035, 0.22, 0.035, M.metalDark, -0.24, -0.12, -1.26, -0.36],
    [0.035, 0.22, 0.035, M.metalDark, 0.24, -0.12, -1.26, -0.36],
  ]);

  const tuneBikeMasterCylCockpit = addCyl(bikeCockpitGroup, 0.045, 0.045, 0.09, M.goldMetal, 0.56, -0.11, -0.86);
  addBox(bikeCockpitGroup, 0.68, 0.34, 0.08, M.mattePlastic, 0, -0.39, -0.96, -0.22);
  const bikeDashScreen = new THREE.Mesh(plane(0.58, 0.3), bikeDashMat);
  bikeDashScreen.position.set(0, -0.375, -0.82);
  bikeDashScreen.rotation.x = -0.22;
  bikeDashScreen.renderOrder = 2;
  bikeCockpitGroup.add(bikeDashScreen);

  addBox(bikeCockpitGroup, 1.12, 0.055, 0.06, M.chrome, 0, -0.24, -0.92);
  bikeCockpitHandlebarGroup = childGroup(bikeCockpitGroup);
  for (const s of SIDES) {
    addBoxes(pulsarCockpitGroup, [
      [0.04, 0.1, 0.48, accentMat, s * 0.465, -0.74, -0.94, -0.12, 0, s * 0.16],
      [0.02, 0.06, 0.3, M.mattePlastic, s * 0.47, -0.78, -0.78, -0.12, 0, s * 0.16],
    ]);
    addBox(pulsarCockpitGroup, 0.14, 0.26, 0.82, M.mattePlastic, s * 0.46, -0.76, -0.86, -0.12, 0, s * 0.16);
    addCyl(pulsarCockpitGroup, 0.038, 0.038, 0.95, M.chrome, s * 0.22, -0.62, -1.12, 0.32);
    addBoxes(pulsarCockpitGroup, [
      [0.22, 0.24, 0.68, sleeveMat, s * 0.68, -0.34, -0.24, 0.15, 0, -s * 0.14],
      [0.18, 0.14, 0.22, M.mattePlastic, s * 0.77, -0.19, -0.64, 0, 0, -s * 0.08],
    ]);
    addCyl(bikeCockpitHandlebarGroup, 0.04, 0.048, 0.28, M.chrome, s * 0.32, -0.28, -0.94, 0, s * 0.12);
    addCyl(bikeCockpitHandlebarGroup, 0.018, 0.024, 0.55, M.mattePlastic, s * 0.82, 0.02, -0.78, 0, -s * 0.48);
    addBoxes(bikeCockpitHandlebarGroup, [
      [0.22, 0.09, 0.34, M.mattePlastic, s * 0.78, -0.18, -0.82, 0, 0, s * 0.08],
      [0.16, 0.12, 0.18, M.metalDark, s * 0.58, -0.19, -0.86],
      [0.18, 0.025, 0.04, M.chrome, s * 0.74, -0.18, -0.97, 0, -s * 0.18],
      [0.34, 0.19, 0.045, M.mattePlastic, s * 1.05, 0.21, -0.72, 0, -s * 0.2, s * 0.12],
      [0.29, 0.15, 0.015, M.glass, s * 1.05, 0.21, -0.695, 0, -s * 0.2, s * 0.12],
    ]);
  }

  /* ---------- Boxer ---------- */
  boxerCockpitGroup = childGroup(bikeCockpitGroup);
  addBoxes(boxerCockpitGroup, [
    [0.84, 0.3, 0.86, tankMat, 0, -0.8, -0.82, -0.12],
    [0.7, 0.16, 0.34, tankMat, 0, -0.69, -1.18, -0.22],
  ]);
  addCyl(boxerCockpitGroup, 0.07, 0.07, 0.035, M.chrome, 0, -0.62, -0.88, Math.PI / 2);
  addBox(boxerCockpitGroup, 1.22, 0.05, 0.06, M.chrome, 0, -0.1, -0.74);
  for (const s of SIDES) {
    addBoxes(boxerCockpitGroup, [
      [0.025, 0.06, 0.5, accentMat, s * 0.425, -0.76, -0.9, -0.12],
      [0.015, 0.025, 0.5, M.chrome, s * 0.447, -0.7, -0.9, -0.12],
    ]);
    addBoxes(boxerCockpitGroup, [
      [0.05, 0.11, 0.07, M.chrome, s * 0.22, -0.16, -0.77, 0, 0, s * 0.18],
      [0.2, 0.075, 0.32, M.rubber, s * 0.62, -0.06, -0.74, 0, 0, s * 0.14],
      [0.18, 0.02, 0.035, M.chrome, s * 0.57, -0.06, -0.9, 0, -s * 0.2],
    ]);
    addCyl(boxerCockpitGroup, 0.015, 0.02, 0.48, M.chrome, s * 0.66, 0.12, -0.7, 0, -s * 0.4);
    addRoundMirror(boxerCockpitGroup, s * 0.72, 0.3, -0.64, 0.075, 0.03, 0.062, 0.018, -0.015);
  }
  addRoundHeadlight(boxerCockpitGroup, -0.34, -1.5, 0.16, 0.18, 0.135, 0.14, 0.012);

  /* ---------- Dominar ---------- */
  dominarCockpitGroup = childGroup(bikeCockpitGroup);
  addBoxes(dominarCockpitGroup, [
    [1.0, 0.42, 0.98, tankMat, 0, -0.8, -0.82, -0.14],
    [0.78, 0.2, 0.5, tankMat, 0, -0.66, -1.18, -0.26],
  ]);
  for (const s of SIDES) {
    addBoxes(dominarCockpitGroup, [
      [0.09, 0.34, 0.76, tankMat, s * 0.5, -0.78, -0.86, -0.14, s * 0.1],
      [0.035, 0.07, 0.56, accentMat, s * 0.545, -0.7, -0.9, -0.14, s * 0.1],
      [0.03, 0.16, 0.3, M.mattePlastic, s * 0.52, -0.82, -0.82, -0.14],
    ]);
  }
  addCyl(dominarCockpitGroup, 0.075, 0.075, 0.04, M.chrome, 0, -0.575, -0.9, Math.PI / 2);
  addBoxes(dominarCockpitGroup, [
    [0.7, 0.26, 0.24, tankMat, 0, -0.58, -1.34, -0.22],
    [0.56, 0.05, 0.03, M.drlMat, 0, -0.46, -1.45, -0.22],
    [0.72, 0.05, 0.3, M.mattePlastic, 0, -0.3, -0.95, -0.2],
    [0.46, 0.03, 0.02, M.chrome, 0, -0.48, -1.09, -0.2],
  ]);

  /* ---------- Avenger ---------- */
  avengerCockpitGroup = childGroup(bikeCockpitGroup);
  addBoxes(avengerCockpitGroup, [
    [0.9, 0.36, 0.72, tankMat, 0, -0.78, -0.92, -0.14],
    [0.78, 0.26, 0.44, tankMat, 0, -0.69, -1.18, -0.24],
    [0.6, 0.12, 0.26, tankMat, 0, -0.62, -1.35, -0.3],
    [0.03, 0.03, 0.84, M.chrome, 0, -0.59, -0.95, -0.14],
  ]);
  addCyl(avengerCockpitGroup, 0.085, 0.085, 0.04, M.chrome, 0, -0.59, -0.95, Math.PI / 2);
  addBox(avengerCockpitGroup, 0.5, 0.05, 0.06, M.chrome, 0, -0.1, -0.66);
  for (const s of SIDES) {
    addBoxes(avengerCockpitGroup, [
      [0.025, 0.08, 0.72, accentMat, s * 0.46, -0.74, -0.98, -0.14],
      [0.02, 0.025, 0.6, M.chrome, s * 0.475, -0.67, -0.98, -0.14],
    ]);
    addBoxes(avengerCockpitGroup, [
      [0.26, 0.045, 0.05, M.chrome, s * 0.35, -0.04, -0.62, 0, s * 0.2, s * 0.24],
      [0.05, 0.2, 0.05, M.chrome, s * 0.48, 0.06, -0.57, -0.2],
      [0.24, 0.1, 0.36, M.mattePlastic, s * 0.86, 0.02, -0.6, 0, 0, s * 0.1],
      [0.19, 0.08, 0.32, M.rubber, s * 0.92, 0.05, -0.58, 0, 0, s * 0.12],
    ]);
    addCyl(avengerCockpitGroup, 0.016, 0.022, 0.66, M.chrome, s * 0.9, 0.28, -0.56, 0, -s * 0.44);
    addRoundMirror(avengerCockpitGroup, s * 0.98, 0.6, -0.42, 0.085, 0.035, 0.07, 0.02, -0.02);
    addCyl(avengerCockpitGroup, 0.036, 0.03, 1.05, M.chrome, s * 0.3, -0.62, -1.24, 0.46);
  }
  addRoundHeadlight(avengerCockpitGroup, -0.36, -1.52, 0.17, 0.2, 0.145, 0.15, 0.013);
  addBox(avengerCockpitGroup, 0.3, 0.035, 0.16, M.chrome, 0, -0.16, -1.56, 0.3);

  // Хром-ободки круглых приборов (видны только при hudStyle === 'round').
  roundDashBezelGroup = childGroup(bikeCockpitGroup);
  addTorus(roundDashBezelGroup, 0.119, 0.009, M.chrome, -0.145, -0.375, -0.807, -0.22, 0, 0, 6, 22);
  addTorus(roundDashBezelGroup, 0.104, 0.009, M.chrome, 0.131, -0.375, -0.807, -0.22, 0, 0, 6, 22);
  roundDashBezelGroup.visible = false;

  quteSteeringWheelPivot = new THREE.Group();
  quteYuraInteriorNeon = new THREE.Group();
  const quteCockpitWindshieldMesh = buildQuteCockpit(quteDashMat);

  // Каждая группа, которую показывают отдельно или крутят, склеивается сама по себе.
  const bikeGroups = [
    pulsarCockpitGroup,
    bikeCockpitHandlebarGroup,
    boxerCockpitGroup,
    dominarCockpitGroup,
    avengerCockpitGroup,
    roundDashBezelGroup,
    tuneBikeWindshieldCockpit,
  ];
  const quteGroups = [quteSteeringWheelPivot, quteYuraInteriorNeon];
  for (const group of [...bikeGroups, ...quteGroups]) mergeStatic(group, { live: true });
  mergeStatic(bikeCockpitGroup, { keep: [...bikeGroups, tuneBikeMasterCylCockpit], live: true });
  mergeStatic(quteCockpitGroup, { keep: [...quteGroups, quteCockpitWindshieldMesh], live: true });

  return { tuneBikeWindshieldCockpit, tuneBikeMasterCylCockpit, quteCockpitWindshieldMesh };
}

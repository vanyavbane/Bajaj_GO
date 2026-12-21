import * as THREE from 'three';
import { G } from '../../state.js';
import { FRONT_Z, SIDES, bx, cl, torus } from './kit.js';
import { getPlateMat } from '../../render/canvasTexture.js';
import { accentMat, tailLightBrakeMat, tankMat } from '../../bike.js';

/** Рама, мотор, вилка, бак, сиденье и руль одной версии. */

export interface WheelStyleOpts {
  spokes?: number;
  spokeW?: number;
  spokeD?: number;
  spokeMat?: THREE.Material;
  whitewall?: boolean;
  disc?: boolean;
  perf?: boolean;
  drum?: boolean;
}

export interface BikeSpec {
  id?: string;
  family: import('../../game-state.js').BikeVariant;
  style: string;
  goldShocks?: boolean;
  forwardControls?: boolean;
  chainGuard?: boolean;
  liquid?: boolean;
  fins?: number;
  radiator?: boolean;
  oilCooler?: boolean;
  darkExhaust?: boolean;
  dualExhaust?: boolean;
  sideVents?: boolean;
  zAxle?: number;
  zHead?: number;
  darkFork?: boolean;
  forkGaiters?: boolean;
  fenderKind?: string;
  caliperGold?: boolean;
  headlight?: string;
  sportFairing?: boolean;
  windscreen?: boolean;
  tail?: string;
  spoiler?: boolean;
  bars?: string;
  roundDash?: boolean;
  twinGauges?: boolean;
  aluPegs?: boolean;
  extras?: string;
  tank?: {
    kind?: string;
    w?: number;
    h?: number;
    len?: number;
    y?: number;
    z?: number;
    stripe?: boolean;
    goldMold?: boolean;
    pads?: boolean;
  };
  seat?: { kind?: string; leather?: boolean; stripe?: boolean };
}

function radial(count: number, r: number, fn: (a: number, y: number, z: number) => void, phase = 0): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + phase;
    fn(a, Math.cos(a) * r, Math.sin(a) * r);
  }
}

export function buildWheelStyle(radius: number, width: number, opts: WheelStyleOpts): THREE.Group {
  const M = G.M;
  const group = new THREE.Group();
  const face = width / 2 + 0.012;
  const spokeMat = opts.spokeMat || M.chrome;
  for (const s of SIDES) {
    torus(group, M.chrome, radius * 0.73, 0.014, s * face, 0, 0);
    radial(opts.spokes || 5, radius * 0.37, (a, y, z) => {
      bx(group, spokeMat, opts.spokeW || 0.05, radius * 0.66, opts.spokeD || 0.08, s * face, y, z).rotation.x = a;
    });
    cl(group, M.chrome, radius * 0.2, radius * 0.2, width + 0.08, 0, 0, 0, 'x', 10);
    radial(5, radius * 0.28, (_, y, z) => bx(group, M.metalDark, 0.03, 0.035, 0.035, s * (face + 0.012), y, z));
    if (opts.whitewall) torus(group, M.plateMat, radius * 0.84, 0.012, s * (face - 0.004), 0, 0);
    if (opts.disc) {
      cl(group, M.chrome, radius * 0.74, radius * 0.74, 0.022, s * (face + 0.018), 0, 0, 'x', 16);
      cl(group, M.metalDark, radius * 0.46, radius * 0.46, 0.03, s * (face + 0.012), 0, 0, 'x', 12);
      if (opts.perf)
        radial(6, radius * 0.53, (_, y, z) => bx(group, M.metalDark, 0.05, 0.05, 0.03, s * (face + 0.032), y, z));
      radial(
        5,
        radius * 0.29,
        (_, y, z) => cl(group, M.chrome, 0.018, 0.018, 0.034, s * (face + 0.03), y, z, 'x', 6),
        0.3
      );
      torus(group, M.chrome, radius * 0.72, 0.008, s * (face + 0.026), 0, 0, 'x');
    }
    if (opts.drum) {
      cl(group, M.metalDark, radius * 0.42, radius * 0.42, 0.05, s * face, 0, 0, 'x', 12);
      cl(group, M.chrome, radius * 0.16, radius * 0.16, 0.065, s * (face + 0.03), 0, 0, 'x', 8);
      radial(8, radius * 0.42, (_, y, z) => bx(group, M.metalDark, 0.018, 0.02, 0.05, s * (face + 0.02), y, z));
    }
  }
  return group;
}

/* ---------- общие узлы ---------- */

export function buildFrame(v: THREE.Object3D, spec: BikeSpec): void {
  const M = G.M;
  const shockMat = spec.goldShocks ? M.goldMetal : M.chrome;
  const pegZ = spec.forwardControls ? -0.98 : 0.02;
  for (const s of SIDES) {
    bx(v, M.metalDark, 0.05, 0.06, 0.62, s * 0.115, 0.83, -0.78, 0.24);
    bx(v, M.metalDark, 0.05, 0.06, 0.58, s * 0.13, 0.68, -0.3, 0.12);
    bx(v, M.metalDark, 0.055, 0.075, 0.66, s * 0.17, 0.45, 0.4, -0.13);
    cl(v, shockMat, 0.028, 0.032, 0.52, s * 0.25, 0.56, 0.46, 'y', 8).rotation.x = -0.22;
    for (let i = 0; i < 3; i++)
      torus(v, shockMat, 0.045, 0.011, s * 0.25, 0.42 + i * 0.1, 0.38 + i * 0.025, 'y').rotation.x -= 0.22;
    cl(v, M.rubber, 0.036, 0.036, 0.12, s * 0.25, 0.72, 0.52, 'y', 8).rotation.x = -0.22;
    bx(v, M.metalDark, 0.05, 0.03, 0.06, s * 0.25, 0.82, 0.55);
    if (spec.forwardControls) {
      bx(v, M.chrome, 0.05, 0.05, 0.46, s * 0.3, 0.33, -0.82, 0.05);
      bx(v, M.chrome, 0.028, 0.03, 0.42, s * 0.24, 0.3, -0.74, 0.25);
    }
    bx(v, M.metalDark, 0.2, 0.045, 0.07, s * 0.32, 0.34, pegZ);
    bx(v, M.rubber, 0.13, 0.035, 0.075, s * 0.38, 0.34, pegZ);
    bx(v, M.metalDark, 0.16, 0.04, 0.06, s * 0.31, 0.44, 0.42);
    bx(v, M.rubber, 0.1, 0.03, 0.065, s * 0.36, 0.44, 0.42);
  }
  bx(v, M.metalDark, 0.36, 0.055, 0.07, 0, 0.92, -1.06);
  bx(v, M.metalDark, 0.42, 0.05, 0.07, 0, 0.63, -0.28);
  bx(v, M.metalDark, 0.3, 0.05, 0.06, 0, 0.5, 0.24);
  cl(v, M.metalDark, 0.07, 0.07, 0.3, 0, 1.0, -1.13, 'y', 8);
  for (let i = 0; i < 3; i++) bx(v, M.metalDark, 0.025, 0.025, 0.5, -0.15, 0.43 + i * 0.012, 0.26 + i * 0.08);
  if (spec.chainGuard) bx(v, M.chrome, 0.035, 0.055, 0.82, -0.18, 0.5, 0.3);
}

export function buildEngine(v: THREE.Object3D, spec: BikeSpec): void {
  const M = G.M;
  bx(v, M.metalDark, 0.44, 0.3, 0.52, 0, 0.42, -0.42, 0, 0, 0, true);
  cl(v, M.chrome, 0.115, 0.115, 0.05, 0.245, 0.42, -0.42, 'x', 12);
  cl(v, M.metalDark, 0.1, 0.1, 0.04, -0.245, 0.42, -0.42, 'x', 10);

  if (spec.liquid) {
    bx(v, M.metalDark, 0.34, 0.42, 0.34, 0, 0.72, -0.5, 0, 0, 0, true);
    bx(v, M.chrome, 0.36, 0.06, 0.36, 0, 0.94, -0.5);
  } else {
    bx(v, M.metalDark, 0.31, 0.36, 0.32, 0, 0.7, -0.5, 0, 0, 0, true);
    for (let i = 0; i < (spec.fins || 4); i++) bx(v, M.metalDark, 0.36, 0.018, 0.36, 0, 0.55 + i * 0.075, -0.5);
    bx(v, M.chrome, 0.32, 0.06, 0.34, 0, 0.9, -0.5);
  }
  bx(v, M.metalDark, 0.28, 0.12, 0.3, 0, 0.88, -0.5);
  cl(v, M.metalDark, 0.035, 0.035, 0.1, 0.1, 0.95, -0.5, 'y', 8);

  if (spec.radiator) {
    bx(v, M.metalDark, 0.38, 0.36, 0.06, 0, 0.7, -0.83, 0, 0, 0, true);
    for (let i = 0; i < 5; i++) bx(v, M.chrome, 0.34, 0.012, 0.03, 0, 0.56 + i * 0.07, -0.87);
  }
  if (spec.oilCooler) {
    bx(v, M.metalDark, 0.3, 0.15, 0.05, 0, 0.61, -0.86);
    for (const y of [0.57, 0.63]) bx(v, M.chrome, 0.28, 0.012, 0.03, 0, y, -0.89);
  }
  bx(v, M.mattePlastic, 0.17, 0.19, 0.3, -0.29, 0.62, -0.25);
  bx(v, M.metalDark, 0.14, 0.13, 0.18, -0.2, 0.62, -0.42);
  bx(v, M.chrome, 0.15, 0.11, 0.02, -0.2, 0.62, -0.52);
  cl(v, M.metalDark, 0.012, 0.012, 0.2, -0.14, 0.72, -0.38, 'y', 6);
  cl(v, M.chrome, 0.03, 0.03, 0.025, -0.2, 0.69, -0.42, 'y', 8);

  const pipeMat = spec.darkExhaust ? M.metalDark : M.chrome;
  cl(v, pipeMat, 0.036, 0.03, 0.74, 0.2, 0.53, -0.28, 'z', 8).rotation.x -= 0.22;
  cl(v, pipeMat, 0.075, 0.06, 0.94, 0.29, 0.36, 0.24, 'z', 10, true).rotation.x += 0.02;
  for (let i = 0; i < 3; i++) bx(v, M.metalDark, 0.02, 0.06, 0.22, 0.345, 0.42, -0.02 + i * 0.22);
  cl(v, M.metalDark, 0.055, 0.045, 0.16, 0.29, 0.36, 0.78, 'z', 8);
  if (spec.dualExhaust) {
    cl(v, pipeMat, 0.033, 0.028, 0.7, -0.2, 0.52, -0.3, 'z', 8).rotation.x -= 0.22;
    cl(v, pipeMat, 0.07, 0.055, 0.88, -0.29, 0.37, 0.22, 'z', 10, true).rotation.x += 0.02;
    for (const z of [0, 0.3]) bx(v, M.metalDark, 0.02, 0.05, 0.2, -0.345, 0.43, z);
  }

  for (const s of SIDES) {
    bx(v, tankMat, 0.06, 0.22, 0.34, s * 0.3, 0.66, -0.02, 0, 0, 0, true);
    bx(v, M.metalDark, 0.02, 0.06, 0.16, s * 0.335, 0.7, -0.04);
    bx(v, M.chrome, 0.012, 0.018, 0.26, s * 0.338, 0.735, -0.02);
    bx(v, accentMat, 0.012, 0.035, 0.07, s * 0.339, 0.66, -0.08);
    if (spec.sideVents) for (const z of [-0.14, -0.06]) bx(v, M.mattePlastic, 0.025, 0.1, 0.02, s * 0.336, 0.66, z);
  }
}

export function buildFork(v: THREE.Object3D, spec: BikeSpec, fenderGroup: THREE.Object3D): void {
  const M = G.M;
  const zAxle = spec.zAxle || FRONT_Z;
  const zTop = spec.zHead || -1.14;
  const dy = 1.05 - 0.34;
  const dz = zTop - zAxle;
  const len = Math.hypot(dy, dz);
  const angle = Math.asin(dz / len);
  const midY = (1.05 + 0.34) / 2;
  const midZ = (zTop + zAxle) / 2;
  const forkMat = spec.darkFork ? M.metalDark : M.chrome;

  for (const s of SIDES) {
    cl(v, forkMat, 0.032, 0.036, len, s * 0.11, midY, midZ, 'y', 8).rotation.x = angle;
    bx(v, M.rubber, 0.075, 0.1, 0.08, s * 0.11, 0.43, zAxle + 0.07);
    if (spec.forkGaiters) {
      for (let i = 0; i < 3; i++) {
        const y = 0.5 + i * 0.1;
        bx(v, M.rubber, 0.07, 0.05, 0.07, s * 0.11, y, midZ + (y - midY) * (dz / dy));
      }
    }
    const calMat = spec.caliperGold ? M.goldMetal : s > 0 ? M.filterRed : M.metalDark;
    bx(v, calMat, s > 0 ? 0.06 : 0.055, s > 0 ? 0.12 : 0.1, s > 0 ? 0.12 : 0.1, s * 0.135, 0.41, zAxle + 0.12);
    bx(v, M.metalDark, 0.02, 0.05, 0.06, s * 0.135, 0.375, zAxle + 0.12);
    cl(v, M.chrome, 0.012, 0.012, 0.03, s * 0.168, 0.455, zAxle + 0.12, 'x', 6);
  }
  bx(v, M.metalDark, 0.32, 0.055, 0.1, 0, 1.03, zTop - 0.01);
  bx(v, M.chrome, 0.28, 0.035, 0.08, 0, 1.0, zTop);
  bx(v, M.metalDark, 0.055, 0.1, 0.1, 0.135, 0.42, 0.56);
  bx(v, M.filterRed, 0.05, 0.08, 0.08, 0.135, 0.4, 0.585);

  buildHeadlight(v, spec, zAxle);

  const wing = spec.fenderKind || 'plain';
  bx(fenderGroup, tankMat, 0.25, 0.09, 0.52, 0, 0.66, zAxle, 0.14, 0, 0, true);
  bx(fenderGroup, tankMat, 0.21, 0.06, 0.24, 0, 0.59, zAxle - 0.24, 0.3);
  if (wing === 'chrome') bx(fenderGroup, M.chrome, 0.05, 0.025, 0.38, 0, 0.715, zAxle, 0.14);
  else if (wing === 'accent') {
    bx(fenderGroup, accentMat, 0.2, 0.02, 0.3, 0, 0.705, zAxle, 0.14);
    bx(fenderGroup, M.mattePlastic, 0.27, 0.02, 0.08, 0, 0.63, zAxle + 0.18, 0.14);
  } else if (wing === 'cruiser') {
    bx(fenderGroup, tankMat, 0.26, 0.08, 0.34, 0, 0.61, zAxle + 0.24, 0.2);
    bx(fenderGroup, M.chrome, 0.045, 0.025, 0.62, 0, 0.695, zAxle + 0.02, 0.12);
  } else bx(fenderGroup, M.chrome, 0.04, 0.02, 0.3, 0, 0.7, zAxle, 0.14);
}

function buildHeadlight(v: THREE.Object3D, spec: BikeSpec, zAxle: number): void {
  const M = G.M;
  const kind = spec.headlight || 'round';
  if (kind === 'round' || kind === 'cruiser') {
    const big = kind === 'cruiser';
    const r = big ? 0.16 : 0.135;
    cl(v, M.chrome, r, r * 0.9, big ? 0.2 : 0.16, 0, 0.93, zAxle - 0.04, 'z', 16, true);
    cl(v, M.goldMetal, r * 0.78, r * 0.7, 0.02, 0, 0.93, zAxle - 0.1, 'z', 14);
    cl(v, M.headlightMat, r * 0.42, r * 0.42, 0.035, 0, 0.93, zAxle - 0.125, 'z', 10);
    cl(v, M.glass, r * 0.86, r * 0.86, 0.03, 0, 0.93, zAxle - 0.14, 'z', 16);
    torus(v, M.chrome, r * 0.9, 0.012, 0, 0.93, zAxle - 0.15, 'z');
    torus(v, M.drlMat, r * 0.8, 0.007, 0, 0.93, zAxle - 0.155, 'z');
    bx(v, M.chrome, big ? 0.3 : 0.24, 0.035, 0.16, 0, big ? 1.11 : 1.05, zAxle - 0.06, 0.28);
    bx(v, M.metalDark, 0.05, 0.08, 0.12, 0, 0.93, zAxle + 0.08, 0.1);
  } else if (kind === 'claw' || kind === 'led') {
    const sport = kind === 'led' && spec.sportFairing;
    for (const s of SIDES) {
      bx(
        v,
        tankMat,
        0.2,
        0.24,
        sport ? 0.26 : 0.2,
        s * 0.15,
        0.98,
        zAxle + 0.02,
        sport ? 0.22 : 0.12,
        s * 0.24,
        s * 0.12,
        true
      );
      bx(v, accentMat, 0.02, 0.1, 0.13, s * 0.255, 0.99, zAxle - 0.04, 0.12, s * 0.24, s * 0.12);
    }
    bx(v, M.mattePlastic, 0.3, 0.16, 0.09, 0, 0.9, zAxle - 0.05, 0.1);
    bx(v, M.headlightMat, kind === 'led' ? 0.24 : 0.2, kind === 'led' ? 0.09 : 0.13, 0.04, 0, 0.9, zAxle - 0.11);
    bx(v, M.drlMat, 0.22, 0.018, 0.03, 0, kind === 'led' ? 0.97 : 0.99, zAxle - 0.12);
    if (kind === 'led') {
      bx(v, M.tankMat, 0.36, 0.1, 0.2, 0, 1.12, zAxle + 0.05, 0.2);
      if (spec.windscreen) bx(v, M.smokedGlass, 0.4, 0.28, 0.02, 0, 1.26, zAxle + 0.12, -0.42);
    } else bx(v, M.tankMat, 0.3, 0.05, 0.24, 0, 1.11, zAxle + 0.06, 0.16);
  }
  for (const s of SIDES) {
    bx(v, M.chrome, 0.02, 0.02, 0.2, s * 0.29, 0.91, zAxle - 0.02);
    bx(v, M.amberMat, 0.055, 0.05, 0.07, s * 0.33, 0.91, zAxle - 0.1);
  }
}

/* ---------- бак, сиденье, хвост ---------- */

export function buildTank(tp: THREE.Object3D, spec: BikeSpec): void {
  const M = G.M;
  const t = spec.tank || {};
  const kind = t.kind || 'plain';
  const w = t.w || 0.52;
  const h = t.h || 0.36;
  const len = t.len || 0.68;
  const y = t.y || 0.95;
  const z = t.z || -0.52;

  if (kind === 'plain') {
    bx(tp, tankMat, w, h, len, 0, y, z, 0, 0, 0, true);
    bx(tp, tankMat, w * 0.82, 0.08, len * 0.9, 0, y + h / 2 + 0.03, z, 0.04);
    cl(tp, M.chrome, 0.06, 0.06, 0.035, 0, y + h / 2 + 0.09, z - len * 0.18, 'y', 10);
    for (const s of SIDES) {
      if (t.stripe !== false) bx(tp, accentMat, 0.018, 0.06, len * 0.7, s * (w / 2 + 0.012), y - 0.02, z);
      if (t.goldMold) bx(tp, M.goldMetal, 0.02, 0.025, len * 0.72, s * (w / 2 + 0.02), y + 0.08, z);
    }
  } else if (kind === 'clinch') {
    bx(tp, tankMat, w, h, len * 0.68, 0, y + 0.02, z - 0.05, 0.08, 0, 0, true);
    bx(tp, tankMat, w * 0.8, h * 0.66, len * 0.45, 0, y - 0.06, z + len * 0.46, 0.14);
    bx(tp, tankMat, w * 0.9, h * 0.5, len * 0.3, 0, y + 0.11, z - len * 0.5, 0.22);
    cl(tp, M.chrome, 0.06, 0.06, 0.035, 0, y + h / 2 + 0.13, z - 0.08, 'y', 10);
    for (const s of SIDES) {
      bx(tp, accentMat, 0.02, 0.08, len * 0.55, s * (w / 2 + 0.012), y + 0.02, z, 0.1);
      if (t.pads) bx(tp, M.mattePlastic, 0.06, 0.19, 0.3, s * (w / 2 + 0.035), y - 0.04, z + 0.02);
    }
  } else if (kind === 'muscular') {
    bx(tp, tankMat, w, h, len, 0, y + 0.02, z, 0, 0, 0, true);
    bx(tp, tankMat, w * 0.86, 0.12, len * 0.8, 0, y + h / 2 + 0.05, z);
    for (const s of SIDES) {
      bx(tp, tankMat, 0.08, h * 0.78, len * 0.7, s * (w / 2 + 0.03), y - 0.03, z, 0, s * 0.12, 0, true);
      bx(tp, M.mattePlastic, 0.03, 0.1, len * 0.5, s * (w / 2 + 0.075), y - 0.06, z);
      bx(tp, accentMat, 0.018, 0.05, len * 0.62, s * (w / 2 + 0.045), y + 0.1, z);
    }
    cl(tp, M.chrome, 0.065, 0.065, 0.04, 0, y + h / 2 + 0.13, z - 0.12, 'y', 10);
  } else if (kind === 'sport') {
    bx(tp, tankMat, w, h, len * 0.7, 0, y + 0.08, z - 0.02, 0.3, 0, 0, true);
    bx(tp, tankMat, w * 0.82, h * 0.7, len * 0.48, 0, y - 0.08, z + len * 0.4, 0.12);
    bx(tp, tankMat, w * 0.88, 0.1, len * 0.5, 0, y + h / 2 + 0.1, z - 0.06, 0.3);
    for (const s of SIDES) {
      bx(tp, M.mattePlastic, 0.06, 0.18, len * 0.5, s * (w / 2 + 0.03), y - 0.02, z + 0.04, 0.2);
      bx(tp, accentMat, 0.02, 0.06, len * 0.5, s * (w / 2 + 0.04), y + 0.1, z, 0.2);
    }
    cl(tp, M.chrome, 0.055, 0.055, 0.035, 0, y + h / 2 + 0.18, z - 0.12, 'y', 10);
  } else if (kind === 'teardrop') {
    bx(tp, tankMat, w, h, len * 0.55, 0, y + 0.02, z - 0.14, 0, 0, 0, true);
    bx(tp, tankMat, w * 1.04, h * 0.84, len * 0.5, 0, y - 0.03, z + 0.22);
    bx(tp, tankMat, w * 0.74, h * 0.5, len * 0.44, 0, y - 0.08, z + 0.55);
    cl(tp, M.chrome, 0.07, 0.07, 0.045, 0, y + h / 2 + 0.13, z - 0.18, 'y', 10);
    for (const s of SIDES) {
      bx(tp, accentMat, 0.02, 0.07, len * 0.95, s * (w / 2 + 0.025), y - 0.02, z + 0.12);
      bx(tp, M.chrome, 0.02, 0.025, len * 0.8, s * (w / 2 + 0.04), y + 0.1, z + 0.1);
    }
    bx(tp, M.chrome, 0.025, 0.03, len * 1.02, 0, y + h / 2 + 0.15, z + 0.12);
    bx(tp, M.chrome, 0.09, 0.055, 0.12, 0, y + 0.04, z - 0.62);
  }
  for (const s of SIDES) {
    bx(tp, accentMat, 0.015, 0.045, 0.14, s * (w / 2 + 0.05), y + 0.04, z - 0.1);
    bx(tp, M.chrome, 0.012, 0.02, 0.1, s * (w / 2 + 0.062), y + 0.085, z + 0.08);
  }
  cl(tp, M.chrome, 0.075, 0.075, 0.012, 0, y + h / 2 + 0.075, z - 0.18, 'y', 14);
}

export function buildSeatTail(tp: THREE.Object3D, spec: BikeSpec): void {
  const M = G.M;
  const seat = spec.seat || {};
  const kind = seat.kind || 'step';
  const leather = seat.leather ? M.leather : M.mattePlastic;

  if (kind === 'flat') {
    bx(tp, leather, 0.42, 0.13, 0.94, 0, 0.88, 0.2, 0, 0, 0, true);
    bx(tp, M.chrome, 0.3, 0.014, 0.82, 0, 0.95, 0.2);
    bx(tp, M.chrome, 0.04, 0.03, 0.3, 0.22, 0.92, 0.38);
    if (seat.leather) for (const s of SIDES) bx(tp, M.goldMetal, 0.012, 0.014, 0.8, s * 0.085, 0.948, 0.18);
  } else if (kind === 'cruiser') {
    bx(tp, leather, 0.44, 0.14, 0.54, 0, 0.78, 0.06, 0, 0, 0, true);
    bx(tp, leather, 0.42, 0.16, 0.42, 0, 0.86, 0.45, 0, 0, 0, true);
    bx(tp, M.chrome, 0.3, 0.014, 0.72, 0, 0.855, 0.24);
    for (const s of SIDES) {
      bx(tp, M.chrome, 0.035, 0.44, 0.05, s * 0.28, 1.08, 0.73);
      bx(tp, M.chrome, 0.035, 0.05, 0.32, s * 0.2, 1.28, 0.66, -0.4);
    }
    bx(tp, M.mattePlastic, 0.32, 0.16, 0.12, 0, 1.24, 0.79);
    bx(tp, M.chrome, 0.33, 0.04, 0.13, 0, 1.33, 0.79);
  } else {
    bx(tp, leather, 0.4, 0.12, 0.5, 0, 0.9, 0.02, 0, 0, 0, true);
    bx(tp, leather, 0.36, 0.13, 0.36, 0, 0.98, 0.38, 0, 0, 0, true);
    bx(tp, M.chrome, 0.26, 0.012, 0.72, 0, 0.955, 0.2);
    if (seat.stripe) bx(tp, accentMat, 0.22, 0.014, 0.5, 0, 0.965, 0.05);
    for (const s of SIDES) bx(tp, M.metalDark, 0.05, 0.045, 0.28, s * 0.22, 0.94, 0.44);
  }

  const tailKind = spec.tail || 'flat';
  if (tailKind === 'long') {
    bx(tp, tankMat, 0.3, 0.09, 0.56, 0, 0.68, 0.72, -0.08, 0, 0, true);
    bx(tp, tankMat, 0.28, 0.08, 0.4, 0, 0.62, 0.94, -0.28);
    bx(tp, M.chrome, 0.04, 0.022, 0.5, 0, 0.735, 0.74, -0.08);
    bx(tp, M.chrome, 0.03, 0.02, 0.3, 0, 0.665, 0.96, -0.28);
    bx(tp, tankMat, 0.32, 0.16, 0.42, 0, 0.82, 0.98, -0.34, 0, 0, true);
    bx(tp, tankMat, 0.26, 0.12, 0.3, 0, 0.92, 1.16, -0.3);
    cl(tp, M.chrome, 0.075, 0.075, 0.07, 0, 0.9, 1.2, 'z', 12);
    cl(tp, tailLightBrakeMat, 0.06, 0.06, 0.04, 0, 0.9, 1.24, 'z', 12);
    bx(tp, M.chrome, 0.34, 0.02, 0.06, 0, 0.75, 1.12, -0.22);
  } else {
    bx(tp, tankMat, 0.3, 0.09, 0.46, 0, 0.72, 0.7, -0.06, 0, 0, true);
    bx(tp, M.chrome, 0.035, 0.02, 0.4, 0, 0.775, 0.7, -0.06);
    if (tailKind === 'flat') {
      bx(tp, tankMat, 0.32, 0.12, 0.34, 0, 0.84, 0.7, 0.1);
      bx(tp, tailLightBrakeMat, 0.24, 0.09, 0.06, 0, 0.86, 0.9);
      bx(tp, M.chrome, 0.27, 0.02, 0.07, 0, 0.92, 0.9);
    } else if (tailKind === 'sharp') {
      bx(tp, tankMat, 0.34, 0.16, 0.46, 0, 0.94, 0.62, 0.2, 0, 0, true);
      bx(tp, tankMat, 0.24, 0.1, 0.3, 0, 1.04, 0.87, 0.26);
      for (const s of SIDES) {
        bx(tp, accentMat, 0.04, 0.13, 0.24, s * 0.18, 0.97, 0.66, 0.2);
        bx(tp, tailLightBrakeMat, 0.07, 0.1, 0.03, s * 0.15, 0.93, 0.99);
      }
      bx(tp, tailLightBrakeMat, 0.26, 0.055, 0.03, 0, 0.99, 1.0);
      bx(tp, M.mattePlastic, 0.24, 0.07, 0.06, 0, 0.84, 1.02, -0.3);
    } else if (tailKind === 'x') {
      bx(tp, tankMat, 0.36, 0.17, 0.48, 0, 0.96, 0.62, 0.18, 0, 0, true);
      bx(tp, tankMat, 0.26, 0.1, 0.28, 0, 1.05, 0.88, 0.24);
      bx(tp, tailLightBrakeMat, 0.05, 0.22, 0.03, 0, 0.97, 1.0, 0, 0, 0.6).renderOrder = 1;
      bx(tp, tailLightBrakeMat, 0.05, 0.22, 0.03, 0, 0.97, 1.005, 0, 0, -0.6).renderOrder = 1;
      bx(tp, M.mattePlastic, 0.28, 0.08, 0.06, 0, 0.84, 1.02, -0.32);
      if (spec.spoiler) bx(tp, tankMat, 0.4, 0.04, 0.24, 0, 1.14, 0.92, 0.4);
    }
  }
  bx(tp, getPlateMat(spec.id), 0.2, 0.1, 0.018, 0, 0.75, 1.04, -0.18);
  bx(tp, M.chrome, 0.22, 0.02, 0.03, 0, 0.805, 1.04, -0.18);
  for (const s of SIDES) {
    bx(tp, M.drlMat, 0.035, 0.016, 0.02, s * 0.08, 0.81, 1.03);
    bx(tp, M.chrome, 0.015, 0.015, 0.16, s * 0.287, 0.94, 0.92);
    bx(tp, M.chrome, 0.02, 0.02, 0.03, s * 0.305, 0.91, 0.95);
    bx(tp, M.amberMat, 0.055, 0.05, 0.06, s * 0.305, 0.94, 0.98);
    bx(tp, M.filterRed, 0.05, 0.03, 0.02, s * 0.24, 0.62, 1.02);
  }
  bx(tp, M.rubber, 0.24, 0.16, 0.05, 0, 0.52, 0.94);
  bx(tp, M.chrome, 0.25, 0.02, 0.055, 0, 0.6, 0.94);
}

export function buildBars(tp: THREE.Object3D, spec: BikeSpec): void {
  const M = G.M;
  const kind = spec.bars || 'flat';
  const mirror = (
    s: -1 | 1,
    x: number,
    y: number,
    z: number,
    r: number,
    d: number,
    gr: number,
    gd: number,
    seg = 10
  ) => {
    cl(tp, M.chrome, r, r, d, s * x, y, z, 'z', seg);
    cl(tp, M.glass, gr, gr, gd, s * x, y, z - 0.02, 'z', seg);
  };
  if (kind === 'high') {
    bx(tp, M.chrome, 0.72, 0.045, 0.055, 0, 1.1, -1.02);
    for (const s of SIDES) {
      bx(tp, M.chrome, 0.05, 0.08, 0.12, s * 0.15, 1.03, -1.02, 0.2);
      bx(tp, M.rubber, 0.13, 0.055, 0.06, s * 0.37, 1.1, -1.02);
      bx(tp, M.chrome, 0.14, 0.015, 0.025, s * 0.32, 1.11, -1.08);
      bx(tp, M.chrome, 0.02, 0.02, 0.03, s * 0.3, 1.1, -1.02);
      bx(tp, M.chrome, 0.02, 0.16, 0.025, s * 0.34, 1.2, -1.0, 0, 0, -s * 0.2);
      mirror(s, 0.38, 1.3, -0.98, 0.065, 0.03, 0.055, 0.02);
    }
  } else if (kind === 'cruiser') {
    bx(tp, M.chrome, 0.5, 0.045, 0.055, 0, 1.04, -1.0);
    for (const s of SIDES) {
      bx(tp, M.chrome, 0.22, 0.04, 0.05, s * 0.36, 1.09, -0.97, 0, s * 0.25, s * 0.34);
      bx(tp, M.chrome, 0.04, 0.22, 0.05, s * 0.48, 1.18, -0.92, -0.2);
      bx(tp, M.rubber, 0.09, 0.05, 0.11, s * 0.5, 1.25, -0.9, 0, 0, s * 0.2);
      bx(tp, M.chrome, 0.02, 0.02, 0.04, s * 0.45, 1.16, -0.95);
      bx(tp, M.chrome, 0.015, 0.2, 0.02, s * 0.48, 1.33, -0.95, 0, 0, -s * 0.3);
      mirror(s, 0.52, 1.43, -0.94, 0.075, 0.035, 0.062, 0.02, 12);
    }
  } else {
    bx(tp, M.chrome, 0.62, 0.04, 0.05, 0, 1.05, -1.03);
    for (const s of SIDES) {
      bx(tp, M.metalDark, 0.04, 0.08, 0.1, s * 0.18, 1.0, -1.04);
      bx(tp, M.rubber, 0.12, 0.05, 0.055, s * 0.34, 1.05, -1.03);
      bx(tp, M.chrome, 0.12, 0.014, 0.022, s * 0.3, 1.06, -1.08);
      bx(tp, M.chrome, 0.018, 0.14, 0.02, s * 0.31, 1.14, -1.02, 0, 0, -s * 0.24);
      mirror(s, 0.36, 1.22, -1.0, 0.055, 0.028, 0.047, 0.018);
    }
  }
  if (spec.roundDash) {
    bx(tp, M.mattePlastic, 0.18, 0.11, 0.1, 0, 1.12, -1.12);
    cl(tp, M.chrome, 0.07, 0.07, 0.03, 0, 1.14, -1.06, 'z', 12);
    cl(tp, M.mattePlastic, 0.062, 0.062, 0.034, 0, 1.14, -1.06, 'z', 12);
    cl(tp, M.goldMetal, 0.008, 0.008, 0.05, 0.02, 1.155, -1.06, 'z', 6);
    if (spec.twinGauges) {
      cl(tp, M.chrome, 0.05, 0.05, 0.025, 0.14, 1.12, -1.08, 'z', 10);
      cl(tp, M.mattePlastic, 0.044, 0.044, 0.028, 0.14, 1.12, -1.08, 'z', 10);
    }
  }
}

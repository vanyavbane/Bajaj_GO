/** Лицо каждой версии: бак с боковинами, фара и обтекатель. Контуры сбоку — точки, а не наклонённые коробки. */
import type * as THREE from 'three';
import type { BikeFrame } from '../../engine/ride/bikeFrame.js';
import { G } from '../../state.js';
import { accentMat, tankMat } from '../playerMaterials.js';
import { SIDES, type Yz, beam, profile } from '../shapes.js';
import { bx, cl, torus } from './kit.js';
import type { BikeSpec, TankKind } from './parts.js';
import { tankBox } from './specs.js';

/** Контур бака в долях: высота снизу вверх, длина спереди назад. */
const TANK_LINES: Record<TankKind, readonly Yz[]> = {
  // Boxer: длинный ровный бак дорожного мотоцикла.
  plain: [
    [0, 0.04],
    [0, 1],
    [0.6, 1],
    [0.9, 0.88],
    [1, 0.65],
    [1, 0.2],
    [0.75, 0],
  ],
  // Pulsar NS: клин, острый нос и крутой спад к седлу.
  clinch: [
    [0.12, 0],
    [0, 0.35],
    [0, 1],
    [0.35, 1.04],
    [0.7, 0.9],
    [1.05, 0.5],
    [1.02, 0.12],
    [0.65, -0.1],
  ],
  // Dominar и N250: высокий горб.
  muscular: [
    [0.05, 0],
    [0, 0.4],
    [0, 1],
    [0.5, 1.02],
    [0.85, 0.88],
    [1.12, 0.52],
    [1.12, 0.12],
    [0.75, -0.12],
  ],
  // 1000RR: нос вниз, полка под грудь.
  sport: [
    [0.1, 0],
    [0, 0.4],
    [0, 1],
    [0.5, 1.02],
    [0.8, 0.88],
    [1.15, 0.45],
    [1, 0],
    [0.6, -0.12],
  ],
  // Avenger: капля, сходит на нет к седлу.
  teardrop: [
    [0.2, 0],
    [0, 0.25],
    [0, 0.9],
    [0.22, 1.3],
    [0.5, 1.15],
    [0.85, 0.75],
    [1.02, 0.4],
    [0.95, 0.1],
    [0.6, -0.05],
  ],
};

export function buildTank(tp: THREE.Object3D, spec: BikeSpec, f: BikeFrame): void {
  const M = G.M;
  const { w, h, len, y, z } = tankBox(spec, f);
  const front = z - len / 2;
  const line = TANK_LINES[spec.tank.kind];
  const at = ([fy, fz]: Yz, lift = 0): Yz => [y + (fy - 0.5) * h + (fy > 0.5 ? lift : 0), front + fz * len];
  // Бока плоские, на них наклейки; середина выше — верх бака скруглён.
  profile(
    tp,
    tankMat,
    line.map((p) => at(p)),
    -w / 2,
    w / 2
  );
  profile(
    tp,
    tankMat,
    line.map((p) => at(p, 0.04)),
    -w * 0.34,
    w * 0.34
  );
  const top = Math.max(...line.map((p) => at(p, 0.04)[0]));
  cl(tp, M.chrome, 0.055, 0.06, 0.03, 0, top + 0.01, front + len * 0.4, 'y', 12);

  if (spec.tank.kind === 'plain') {
    // Полоса и накладка для колена.
    for (const s of SIDES) {
      bx(tp, accentMat, 0.012, 0.03, len * 0.86, (s * w) / 2, y - h * 0.36, z);
      bx(tp, M.chrome, 0.014, 0.012, len * 0.86, (s * w) / 2, y - h * 0.29, z);
    }
  } else if (spec.tank.kind === 'teardrop') {
    // Хромированная консоль по хребту.
    beam(tp, M.chrome, 0.09, 0.02, 0, at([1.06, 0.45], 0.04), at([0.62, 1.05], 0.04));
    for (const s of SIDES) bx(tp, accentMat, 0.012, 0.03, len * 0.7, (s * w) / 2, y - h * 0.34, z);
  } else {
    buildShrouds(tp, spec, w, front);
  }
}

/** Боковины от бака вниз к радиатору. Не заходят на бока бака: там наклейки. */
function buildShrouds(tp: THREE.Object3D, spec: BikeSpec, w: number, front: number): void {
  const big = spec.tank.kind !== 'clinch';
  const line: Yz[] = big
    ? [
        [0.98, front + 0.06],
        [1.05, front - 0.06],
        [0.82, front - 0.16],
        [0.52, front - 0.02],
        [0.56, front + 0.1],
        [0.77, front + 0.16],
      ]
    : [
        [0.98, front + 0.05],
        [1.02, front - 0.05],
        [0.86, front - 0.15],
        [0.62, front - 0.04],
        [0.68, front + 0.08],
        [0.78, front + 0.12],
      ];
  const slash: Yz[] = [
    [0.93, front - 0.06],
    [0.84, front - 0.13],
    [0.66, front - 0.02],
    [0.72, front + 0.02],
  ];
  for (const s of SIDES) {
    const x = (s * w) / 2 - (s > 0 ? 0.05 : 0);
    profile(tp, tankMat, line, x, x + 0.05);
    const edge = (s * w) / 2 - 0.006;
    profile(tp, accentMat, slash, edge, edge + 0.012);
  }
}

/** Спортивный обтекатель 1000RR: от фары до поддона, с жабрами. */
export function buildSideFairing(v: THREE.Object3D): void {
  const line: Yz[] = [
    [1.0, -0.5],
    [1.02, -0.8],
    [0.8, -0.78],
    [0.46, -0.52],
    [0.27, -0.42],
    [0.25, 0],
    [0.38, 0.06],
    [0.56, -0.2],
    [0.74, -0.24],
  ];
  for (const s of SIDES) {
    const x = s * 0.27 - 0.02;
    profile(v, tankMat, line, x, x + 0.04);
    for (const [i, y] of [0.62, 0.54, 0.46].entries())
      bx(v, G.M.mattePlastic, 0.012, 0.03, 0.18, s * 0.292, y, -0.38 + i * 0.03, -0.25);
    beam(v, accentMat, 0.012, 0.05, s * 0.292, [0.95, -0.74], [0.72, -0.34]);
  }
}

/** Фара; `z` — середина корпуса перед вилкой. */
export function buildHeadlight(v: THREE.Object3D, spec: BikeSpec, z: number): void {
  const M = G.M;
  const kind = spec.headlight;
  const mask = (line: readonly Yz[], half: number) => profile(v, tankMat, line, -half, half);
  if (kind === 'round' || kind === 'cruiser') {
    const big = kind === 'cruiser';
    const r = big ? 0.16 : 0.135;
    cl(v, M.chrome, r, r * 0.9, big ? 0.2 : 0.16, 0, 0.93, z - 0.04, 'z', 16, true);
    cl(v, M.headlightMat, r * 0.82, r * 0.82, 0.02, 0, 0.93, z - (big ? 0.14 : 0.12), 'z', 16);
    torus(v, M.chrome, r * 0.92, 0.014, 0, 0.93, z - (big ? 0.145 : 0.125), 'z');
    bx(v, M.chrome, big ? 0.3 : 0.24, 0.02, 0.14, 0, 0.93 + r + 0.015, z - 0.08, 0.2);
    bx(v, M.metalDark, 0.05, 0.08, 0.12, 0, 0.93, z + 0.08);
  } else if (kind === 'square') {
    // Boxer 150: прямоугольная фара в малом обтекателе с козырьком.
    mask(
      [
        [1.16, z + 0.06],
        [1.08, z - 0.06],
        [0.8, z - 0.06],
        [0.82, z + 0.06],
      ],
      0.17
    );
    bx(v, M.chrome, 0.27, 0.19, 0.03, 0, 0.93, z - 0.07);
    bx(v, M.headlightMat, 0.23, 0.15, 0.03, 0, 0.93, z - 0.08);
    beam(v, M.smokedGlass, 0.26, 0.02, 0, [1.09, z - 0.05], [1.22, z + 0.02]);
  } else if (kind === 'wolf') {
    // Pulsar NS: широкая линза, над ней два прищуренных огня.
    mask(
      [
        [1.1, z + 0.1],
        [1.05, z - 0.04],
        [0.95, z - 0.12],
        [0.8, z - 0.08],
        [0.83, z + 0.06],
      ],
      0.13
    );
    for (const s of SIDES) {
      const x = s * 0.155 - 0.025;
      profile(
        v,
        tankMat,
        [
          [1.06, z + 0.1],
          [1.02, z - 0.02],
          [0.9, z - 0.07],
          [0.88, z + 0.08],
        ],
        x,
        x + 0.05
      );
      bx(v, M.drlMat, 0.1, 0.028, 0.03, s * 0.075, 1.0, z - 0.09, 0, 0, s * 0.45);
    }
    bx(v, M.mattePlastic, 0.25, 0.14, 0.04, 0, 0.88, z - 0.105);
    bx(v, M.headlightMat, 0.21, 0.09, 0.03, 0, 0.89, z - 0.12);
    beam(v, M.smokedGlass, 0.2, 0.02, 0, [1.06, z - 0.03], [1.18, z + 0.05]);
  } else if (kind === 'projector') {
    // N250: круглая линза по центру и две ходовые «молнии».
    mask(
      [
        [1.12, z + 0.1],
        [1.06, z - 0.06],
        [0.93, z - 0.13],
        [0.78, z - 0.06],
        [0.82, z + 0.06],
      ],
      0.14
    );
    bx(v, M.mattePlastic, 0.24, 0.2, 0.04, 0, 0.91, z - 0.11);
    cl(v, M.chrome, 0.07, 0.07, 0.04, 0, 0.89, z - 0.125, 'z', 14);
    cl(v, M.headlightMat, 0.055, 0.055, 0.04, 0, 0.89, z - 0.135, 'z', 14);
    for (const s of SIDES) {
      bx(v, M.drlMat, 0.024, 0.1, 0.03, s * 0.1, 0.96, z - 0.12, 0, 0, -s * 0.5);
      bx(v, M.drlMat, 0.024, 0.09, 0.03, s * 0.1, 0.88, z - 0.12, 0, 0, s * 0.35);
    }
  } else if (kind === 'led') {
    // Dominar: высокий щит, две линзы одна над другой между вертикальными огнями.
    mask(
      [
        [1.18, z + 0.08],
        [1.12, z - 0.06],
        [0.95, z - 0.12],
        [0.76, z - 0.08],
        [0.78, z + 0.06],
      ],
      0.16
    );
    bx(v, M.mattePlastic, 0.27, 0.29, 0.04, 0, 0.93, z - 0.105);
    for (const y of [1.0, 0.87]) bx(v, M.headlightMat, 0.17, 0.085, 0.03, 0, y, z - 0.125);
    for (const s of SIDES) bx(v, M.drlMat, 0.022, 0.25, 0.03, s * 0.115, 0.935, z - 0.125);
    bx(v, M.chrome, 0.2, 0.014, 0.03, 0, 0.935, z - 0.13);
    if (spec.windscreen) beam(v, M.smokedGlass, 0.28, 0.02, 0, [1.14, z - 0.04], [1.34, z + 0.08]);
  } else {
    // 1000RR: острый нос, две щели и высокое стекло.
    mask(
      [
        [1.14, z + 0.14],
        [1.08, z - 0.06],
        [0.95, z - 0.22],
        [0.86, z - 0.18],
        [0.78, z + 0.08],
      ],
      0.16
    );
    for (const s of SIDES) {
      bx(v, M.headlightMat, 0.13, 0.04, 0.04, s * 0.085, 0.985, z - 0.18, 0, 0, s * 0.28);
      bx(v, M.drlMat, 0.13, 0.014, 0.04, s * 0.085, 1.02, z - 0.15, 0, 0, s * 0.28);
      const x = s * 0.185 - 0.025;
      profile(
        v,
        tankMat,
        [
          [1.1, z + 0.14],
          [1.04, z - 0.03],
          [0.92, z - 0.12],
          [0.84, z + 0.08],
        ],
        x,
        x + 0.05
      );
    }
    bx(v, M.mattePlastic, 0.14, 0.05, 0.03, 0, 0.9, z - 0.2);
    beam(v, M.smokedGlass, 0.3, 0.02, 0, [1.09, z - 0.06], [1.36, z + 0.16]);
  }
  for (const s of SIDES) {
    bx(v, M.metalDark, 0.24, 0.02, 0.02, s * 0.2, 0.91, z - 0.02);
    bx(v, M.amberMat, 0.055, 0.05, 0.07, s * 0.33, 0.91, z - 0.02);
  }
}

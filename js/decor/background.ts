/**
 * BACKGROUND WORLD — второй и дальний планы всех открытых биомов.
 *
 * Ближние модели остаются нетронутыми. Этот слой строится теми же дорожными
 * кусками, но складывается в общие InstancedMesh-пулы: силуэты кварталов,
 * промзон, лесных массивов, полей и горных хребтов продолжают мир за основным
 * декором и не создают отдельный draw call на каждый объект.
 */
import * as THREE from 'three';
import { smooth01 } from '../engine/road/profile.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import { makeRandom } from '../engine/random.js';
import { decorBuilders } from './builders.js';
import { defineKind } from './instanced.js';
import { hash01 } from './place.js';

const CITY = biomeIndexOf('city');
const FIELD = biomeIndexOf('field');
const FOREST = biomeIndexOf('forest');
const MOUNTAIN = biomeIndexOf('mountain');
const EMBANKMENT = biomeIndexOf('embankment');

const CFG = {
  VIEW: 700,
  MIN_DEPTH: 34,
  MAX_DEPTH: 158,
} as const;

const dummy = new THREE.Object3D();
const matrix = new THREE.Matrix4();

/** Низкополигональный горный хребет с несколькими острыми вершинами. */
function ridgeGeometry(): THREE.BufferGeometry {
  const peaks: Array<[number, number, number]> = [
    [-0.5, -0.5, 0],
    [-0.34, 0.08, -0.08],
    [-0.19, -0.12, 0.06],
    [-0.03, 0.5, -0.04],
    [0.14, 0.13, 0.08],
    [0.31, 0.38, -0.06],
    [0.5, -0.5, 0],
  ];
  const front = -0.5;
  const back = 0.5;
  const positions: number[] = [];
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]): void => {
    positions.push(...a, ...b, ...c);
  };
  for (let i = 0; i < peaks.length - 1; i++) {
    const a = peaks[i]!;
    const b = peaks[i + 1]!;
    const af: [number, number, number] = [a[0], -0.5, front];
    const bf: [number, number, number] = [b[0], -0.5, front];
    const ab: [number, number, number] = [a[0], -0.5, back];
    const bb: [number, number, number] = [b[0], -0.5, back];
    tri(af, a, b);
    tri(af, b, bf);
    tri(ab, bb, b);
    tri(ab, b, a);
    tri(af, ab, bb);
    tri(af, bb, bf);
  }
  const first = peaks[0]!;
  const last = peaks[peaks.length - 1]!;
  tri([first[0], -0.5, front], [first[0], -0.5, back], first);
  tri([last[0], -0.5, front], last, [last[0], -0.5, back]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Неровная низкополигональная поверхность для непрерывного дальнего грунта. */
function groundGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, 4, 2);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const wave = Math.sin(x * 13.7 + z * 8.1) * Math.cos(z * 17.3 - x * 4.9);
    position.setY(i, wave * 0.018);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function biomeWeight(mix: { from: number; to: number; t: number }, index: number): number {
  const weight = (mix.from === index ? 1 - mix.t : 0) + (mix.to === index ? mix.t : 0);
  return smooth01((weight - 0.025) / 0.42);
}

export function initBackgroundWorld(): void {
  // Дальний город — разные высоты и силуэты, без оконной геометрии на этой дистанции.
  // Все 18 дальних пулов делят один MeshLambertMaterial через instanceColor (1 шейдерная программа).
  const sharedMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, fog: true });
  const block = new THREE.BoxGeometry(1, 1, 1);
  const tower = new THREE.CylinderGeometry(0.42, 0.58, 1, 7, 1);
  const hill = new THREE.DodecahedronGeometry(1, 0);
  const broadTree = new THREE.IcosahedronGeometry(1, 0);
  const conifer = new THREE.ConeGeometry(1, 1, 6, 1);
  const massif = ridgeGeometry();
  const snow = new THREE.ConeGeometry(0.52, 1, 5, 1);
  const ground = groundGeometry();

  // Большие панели перекрываются на 2 м: издалека это единый грунт, а не островки.
  defineKind('bg:groundCity', ground, sharedMat, { color: 0x65645f, max: 900, view: CFG.VIEW, rise: 3 });
  defineKind('bg:groundField', ground, sharedMat, { color: 0x68764a, max: 900, view: CFG.VIEW, rise: 3 });
  defineKind('bg:groundForest', ground, sharedMat, { color: 0x38553a, max: 900, view: CFG.VIEW, rise: 3 });
  defineKind('bg:groundMountain', ground, sharedMat, { color: 0x5b625e, max: 900, view: CFG.VIEW, rise: 3 });
  defineKind('bg:groundBank', ground, sharedMat, { color: 0x77766b, max: 420, view: CFG.VIEW, rise: 3 });

  defineKind('bg:cityBlock', block, sharedMat, { color: 0x596574, max: 900, view: CFG.VIEW, rise: 40 });
  defineKind('bg:cityBlockWarm', block, sharedMat, { color: 0x746c68, max: 650, view: CFG.VIEW, rise: 40 });
  defineKind('bg:cityTower', tower, sharedMat, { color: 0x485563, max: 220, view: CFG.VIEW, rise: 52 });
  defineKind('bg:mkadWarehouse', block, sharedMat, { color: 0x56616a, max: 500, view: CFG.VIEW });
  defineKind('bg:mkadTower', block, sharedMat, { color: 0x46525e, max: 240, view: CFG.VIEW, rise: 48 });
  defineKind('bg:fieldHill', hill, sharedMat, { color: 0x77734b, max: 180, view: CFG.VIEW });
  defineKind('bg:fieldTrees', conifer, sharedMat, { color: 0x526849, max: 900, view: CFG.VIEW });
  defineKind('bg:forestBroad', broadTree, sharedMat, { color: 0x315b3b, max: 1800, view: CFG.VIEW });
  defineKind('bg:forestConifer', conifer, sharedMat, { color: 0x244b35, max: 1800, view: CFG.VIEW });
  defineKind('bg:mountainMassif', massif, sharedMat, { color: 0x626a70, max: 420, view: CFG.VIEW, rise: 65 });
  defineKind('bg:mountainDark', massif, sharedMat, { color: 0x454e56, max: 280, view: CFG.VIEW, rise: 65 });
  defineKind('bg:mountainSnow', snow, sharedMat, { color: 0xe0e7eb, max: 160, view: CFG.VIEW, rise: 65 });
  defineKind('bg:embankmentBlock', block, sharedMat, { color: 0x777b80, max: 240, view: CFG.VIEW, rise: 40 });

  decorBuilders.push(function* ({ rp, from, to, put }) {
    const start = rp.road.pose(from);
    const seed = Math.floor(hash01(Math.round(start.x * 2), Math.round(start.z * 2), 0x6b31) * 4294967295);
    const rng = makeRandom(seed);

    const add = (
      kind: string,
      s: number,
      side: -1 | 1,
      depth: number,
      sx: number,
      sy: number,
      sz: number,
      yaw = 0,
      lift = 0
    ): boolean => {
      if (depth < CFG.MIN_DEPTH || depth > CFG.MAX_DEPTH || !rp.decorWild(s, side, depth)) return false;
      // Берём описывающую окружность полного footprint: объект может быть повёрнут
      // относительно дороги, поэтому проверка только короткой стороны пропускает
      // выступающие на полотно углы широких зданий и горных массивов.
      const footprintRadius = Math.hypot(sx, sz) * 0.5 + 2;
      const flank = rp.flank(s, side, depth, footprintRadius, footprintRadius, true);
      if (!flank) return false;
      rp.place(dummy, s, flank.lat, rp.ground(s, flank.lat), yaw);
      dummy.position.y += sy * 0.5 + lift;
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      put(kind, matrix.copy(dummy.matrix));
      return true;
    };

    const addGround = (
      kind: string,
      s: number,
      side: -1 | 1,
      depth: number,
      width: number,
      length: number,
      yaw = 0
    ): boolean => {
      const flank = rp.flank(s, side, depth, width * 0.5 + 0.5, length * 0.5 + 0.5, true);
      if (!flank) return false;
      rp.place(dummy, s, flank.lat, rp.ground(s, flank.lat) + 0.015, yaw);
      // Плоскость повторяет общий уклон откоса: с обеих сторон земля уходит от дороги вниз.
      dummy.rotateZ(-side * 0.07);
      dummy.scale.set(width, 1, length);
      dummy.updateMatrix();
      put(kind, matrix.copy(dummy.matrix));
      return true;
    };

    const len = to - from;
    const steps = Math.ceil(len / 10);
    for (let i = 0; i < steps; i++) {
      yield;
      const s = from + Math.min(len - 0.1, (i + 0.5) * 10);
      if (s < from || s >= to) continue;
      const mix = rp.mix(s);
      const city = biomeWeight(mix, CITY);
      const field = biomeWeight(mix, FIELD);
      const forest = biomeWeight(mix, FOREST);
      const mountain = biomeWeight(mix, MOUNTAIN);
      const embankment = biomeWeight(mix, EMBANKMENT);

      for (const side of [-1, 1] as const) {
        const chance = (salt: number): number => rp.rand(s, side * salt);

        // Единый слой земли под дальним миром. Центр на 70 м, края — примерно 45–95 м.
        // Водная сторона набережной намеренно остаётся открытой.
        if (embankment < 0.2 || side < 0) {
          const groundKind =
            city > 0.2
              ? 'bg:groundCity'
              : mountain > 0.2
                ? 'bg:groundMountain'
                : forest > 0.2
                  ? 'bg:groundForest'
                  : field > 0.2
                    ? 'bg:groundField'
                    : 'bg:groundBank';
          if (i % 2 === 0) {
            addGround(groundKind, s, side, 70 + rng() * 3, 50, 18, (rng() - 0.5) * 0.035);
          }
        }

        // ГОРОД: за первым рядом домов появляется второй квартал, а за ним — силуэт центра.
        if (city > 0.02 && i % 2 === 0 && chance(101) < city * 0.98) {
          const depth = 46 + rng() * 40;
          const h = (13 + rng() * 23) * (0.72 + city * 0.28);
          const w = 10 + rng() * 11;
          add(
            rng() < 0.52 ? 'bg:cityBlock' : 'bg:cityBlockWarm',
            s,
            side,
            depth,
            w,
            h,
            9 + rng() * 8,
            (rng() - 0.5) * 0.18
          );
        }
        if (city > 0.18 && i % 6 === 0 && chance(103) < city * 0.92) {
          const depth = 100 + rng() * 48;
          const h = 38 + rng() * 42;
          add('bg:cityTower', s, side, depth, 15 + rng() * 10, h, 14 + rng() * 8, (rng() - 0.5) * 0.12);
        }

        // МКАД: широкие склады и логистические корпуса, за ними — офисные башни.
        if (rp.mkad(s) > 0.03 && i % 2 === 0 && chance(107) < rp.mkad(s) * 0.98) {
          const depth = 48 + rng() * 44;
          add(
            'bg:mkadWarehouse',
            s,
            side,
            depth,
            24 + rng() * 24,
            8 + rng() * 7,
            16 + rng() * 12,
            (rng() - 0.5) * 0.08
          );
        }
        if (rp.mkad(s) > 0.16 && i % 6 === 0 && chance(109) < rp.mkad(s) * 0.88) {
          const depth = 108 + rng() * 42;
          add('bg:mkadTower', s, side, depth, 18 + rng() * 12, 28 + rng() * 30, 16 + rng() * 12, (rng() - 0.5) * 0.1);
        }

        // ПОЛЯ: дальние холмы и лесополосы разрывают плоский горизонт.
        if (field > 0.03 && i % 5 === 0 && chance(113) < field * 0.96) {
          const depth = 82 + rng() * 58;
          const w = 20 + rng() * 16;
          const h = 3.5 + rng() * 4;
          add('bg:fieldHill', s, side, depth, w, h, 24 + rng() * 18, rng() * Math.PI, h * 0.5);
        }
        if (field > 0.03 && chance(127) < field * 0.88) {
          const depth = 48 + rng() * 78;
          const h = 8 + rng() * 9;
          add('bg:fieldTrees', s, side, depth, 3.5 + rng() * 3, h, 3.5 + rng() * 3, rng() * Math.PI);
        }

        // ЛЕС: второй и третий ярус крон за существующей лесной стеной.
        if (forest > 0.02 && chance(131) < forest * 0.98) {
          const depth = 76 + rng() * 72;
          const h = 4.5 + rng() * 6.5;
          const broad = rng() < 0.48;
          add(
            broad ? 'bg:forestBroad' : 'bg:forestConifer',
            s,
            side,
            depth,
            5 + rng() * 5,
            h,
            5 + rng() * 5,
            rng() * Math.PI,
            broad ? h * 0.5 : 0
          );
          if (chance(133) < forest * 0.72) {
            const secondDepth = 58 + rng() * 32;
            const secondHeight = 5 + rng() * 7;
            add(
              rng() < 0.5 ? 'bg:forestBroad' : 'bg:forestConifer',
              s + (rng() - 0.5) * 6,
              side,
              secondDepth,
              4 + rng() * 4,
              secondHeight,
              4 + rng() * 4,
              rng() * Math.PI,
              secondHeight * 0.45
            );
          }
        }

        // ГОРЫ: несколько дальних скальных гряд разной высоты, часть вершин заснежена.
        if (mountain > 0.02 && i % 3 === 0 && chance(137) < mountain * 0.98) {
          const depth = 58 + rng() * 66;
          const h = 42 + rng() * 66;
          const w = 34 + rng() * 42;
          const d = 22 + rng() * 28;
          const dark = rng() < 0.38;
          const kind = dark ? 'bg:mountainDark' : 'bg:mountainMassif';
          if (add(kind, s, side, depth, w, h, d, (rng() - 0.5) * 0.25)) {
            // Нижние отдельные скальные выходы связывают большие массивы с землёй.
            if (chance(139) < 0.82) {
              add(
                dark ? 'bg:mountainDark' : 'bg:mountainMassif',
                s + 5 + rng() * 5,
                side,
                48 + rng() * 28,
                13 + rng() * 15,
                16 + rng() * 24,
                12 + rng() * 15,
                (rng() - 0.5) * 0.3
              );
            }
            if (h > 78 && rng() < 0.42) {
              add('bg:mountainSnow', s, side, depth + 0.4, w * 0.2, h * 0.22, d * 0.2, 0, h * 0.76);
            }
          }
        }

        // НАБЕРЕЖНАЯ: дальняя линия домов только на сухом берегу; вода остаётся открытой.
        if (embankment > 0.08 && side < 0 && i % 5 === 0 && chance(149) < embankment * 0.72) {
          const depth = 68 + rng() * 48;
          const h = 16 + rng() * 22;
          add('bg:embankmentBlock', s, side, depth, 13 + rng() * 12, h, 10 + rng() * 8, (rng() - 0.5) * 0.1);
        }
      }
    }
  });
}

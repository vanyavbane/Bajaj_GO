/* =========================================================================
 * ДЕКОР: ВАНТОВЫЙ МОСТ
 * -------------------------------------------------------------------------
 * Пролёт лежит на самом шоссе биома моста (Highway.bridge): 600 м прямой
 * дороги, четыре полосы (2+2), пилоны вне проезжей части, веер вант,
 * стальная балка под полотном, ограждение, фонари, берега. Строится кусками
 * дороги, экземплярами (decor/instanced.ts), видно на всю дальность кусков.
 * Вода под мостом и проявление пролёта по мере приближения — по байку
 * (updateCableBridge).
 * ========================================================================= */
import * as THREE from 'three';
import { mixWeight } from '../engine/road/dressing.js';
import { smooth01 } from '../engine/road/profile.js';
import { box, cylinder } from '../geom.js';
import { decorBuilders } from '../roadSurface/chunk.js';
import { G } from '../state.js';
import { defineKind } from './instanced.js';
import { fxRandom } from '../engine/random.js';
import { createCanvasTexture } from '../render/canvasTexture.js';
import { nightGlowLevel } from '../lighting.js';
import { BIOMES } from '../engine/world/biomes.js';

const CHUNK_M = 50;
const VIEW_AHEAD = 900;
const RIBBON_HALF = 9.5;
/** Палуба в точности повторяет проезжую часть: 19 м, как в городе. */
const DECK_HALF = RIBBON_HALF;
const WATER_Y = -14;
/** Ноги пилона держат ту же пропорцию к полотну, что и до сужения моста. */
const PYLON_LAT = RIBBON_HALF * 2.2;
const PYLON_H = 44;
const PYLON_STEP = 150;
const RAIL_POST_STEP = 5;
const RIB_STEP = 10;
const JOINT_STEP = 60;
const LAMP_STEP = 40;
const BANK_LAT = 165;

/** Пролёт виден дальше остального декора. */
const BRIDGE_VIEW_M = 700;

/** Шаги, которые собирает init вместе с мешами и текстурами (живые привязки ESM). */
export let updateCableBridge: (dt: number) => void = () => {
  throw new Error('updateCableBridge: модуль не инициализирован');
};
export let resetCableBridge: () => void = () => {
  throw new Error('resetCableBridge: модуль не инициализирован');
};

export function initCableBridgeDecor(): void {
  const BRIDGE_INDEX = (BIOMES || []).findIndex((b: { id: string }) => b.id === 'cable_bridge');

  const waterTex = createCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#18354d';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 240; i++) {
        const x = fxRandom() * w;
        const y = fxRandom() * h;
        const len = 10 + fxRandom() * 34;
        ctx.strokeStyle = `rgba(150,205,240,${0.04 + fxRandom() * 0.14})`;
        ctx.lineWidth = 1 + fxRandom() * 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + len, y + (fxRandom() - 0.5) * 3);
        ctx.stroke();
      }
    },
    5,
    12
  );
  waterTex.wrapS = THREE.RepeatWrapping;
  waterTex.wrapT = THREE.RepeatWrapping;

  const mat = (color: number, opacity = 1, extra: THREE.MeshLambertMaterialParameters = {}) =>
    new THREE.MeshLambertMaterial(
      Object.assign(
        {
          color,
          transparent: true,
          opacity,
          depthWrite: opacity > 0.9,
        },
        extra
      )
    );

  const mats = {
    deck: mat(0x40505a, 0.16, { depthWrite: false }),
    joint: mat(0x161c22, 0.85),
    steel: mat(0x6b7882),
    steelDark: mat(0x3a4650),
    concrete: mat(0x9aa5ab),
    rail: mat(0xcbd5db),
    cable: mat(0x9aa8b2),
    lamp: mat(0xfff2c8, 0.9, { emissive: 0xffd98a, emissiveIntensity: 0.9 }),
    water: new THREE.MeshLambertMaterial({
      map: waterTex,
      color: 0x2b5c84,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
    bank: mat(0x37464b, 0.9),
  };

  const unitBox = box(1, 1, 1);
  const unitCyl = cylinder(1, 1, 1, 6);
  const kind = (name: string, geo: THREE.BufferGeometry, material: THREE.Material, max: number) =>
    defineKind('bridge:' + name, geo, material, { max, view: BRIDGE_VIEW_M });
  kind('deck', unitBox, mats.deck, 64);
  kind('joint', unitBox, mats.joint, 64);
  kind('beam', unitBox, mats.steelDark, 256);
  kind('rib', unitBox, mats.steel, 320);
  kind('curb', unitBox, mats.concrete, 128);
  kind('railPost', unitBox, mats.rail, 640);
  kind('railBar', unitBox, mats.rail, 256);
  kind('pylon', unitBox, mats.concrete, 256);
  kind('cable', unitCyl, mats.cable, 1400);
  kind('lampPole', unitCyl, mats.steelDark, 160);
  kind('lampHead', unitBox, mats.lamp, 160);
  kind('bank', unitBox, mats.bank, 128);

  const water = new THREE.Mesh(new THREE.PlaneGeometry(620, 1500), mats.water);
  water.rotation.order = 'YXZ';
  water.rotation.x = -Math.PI / 2;
  water.renderOrder = -1;
  water.frustumCulled = false;
  water.visible = false;
  G.scene.add(water);

  const dummy = new THREE.Object3D();
  const UP = new THREE.Vector3(0, 1, 0);
  const _dir = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const m = new THREE.Matrix4();

  /** Вес биома моста по маршруту под байком: для проявления и воды. */
  function presenceAt(s: number): number {
    if (BRIDGE_INDEX < 0 || !G.roads) return 0;
    const w = G.roads.weights(s)[BRIDGE_INDEX] || 0;
    return w >= 0.4 ? w : 0;
  }
  function weightOnRoute(s: number): number {
    return presenceAt(s) > 0 ? G.roads.bridgeWeight(s) : 0;
  }
  /** Ближайший чанк моста впереди. По нему плавно проявляется весь пролёт. */
  function bridgeAhead(playerS: number): number {
    const last = Math.floor((playerS + VIEW_AHEAD) / CHUNK_M);
    for (let ci = Math.ceil(playerS / CHUNK_M); ci <= last; ci++) {
      const center = (ci + 0.5) * CHUNK_M;
      if (weightOnRoute(center) >= 0.9) return Math.max(0, center - playerS);
    }
    return Infinity;
  }

  decorBuilders.push(({ rp, from, to, put: sink }) => {
    if (BRIDGE_INDEX < 0) return;
    /** Вес моста на этой дороге: пролёт лежит на шоссе биома моста. */
    const weightAt = (s: number) => (mixWeight(rp.mix(s), BRIDGE_INDEX) >= 0.4 ? rp.road.bridgeWeight(s) : 0);
    if (Math.max(weightAt(from), weightAt((from + to) / 2), weightAt(to)) <= 0) return;
    const put = (
      key: string,
      s: number,
      lat: number,
      y: number,
      sx: number,
      sy: number,
      sz: number,
      extraYaw = 0
    ): void => {
      rp.place(dummy, s, lat, y, extraYaw);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      sink('bridge:' + key, m.copy(dummy.matrix));
    };
    /** Тонкий цилиндр между двумя точками: ванты и столбы фонарей. */
    const line = (key: string, a: THREE.Vector3, b: THREE.Vector3, radius: number): void => {
      _dir.copy(b).sub(a);
      const len = _dir.length();
      if (!(len > 0.01)) return;
      _dir.multiplyScalar(1 / len);
      _q.setFromUnitVectors(UP, _dir);
      dummy.position.copy(a).add(b).multiplyScalar(0.5);
      dummy.quaternion.copy(_q);
      dummy.scale.set(radius, len, radius);
      dummy.updateMatrix();
      sink('bridge:' + key, m.copy(dummy.matrix));
    };
    const point = (s: number, lat: number, h: number): THREE.Vector3 => {
      const p = rp.road.embed(s, lat);
      return new THREE.Vector3(p.x, p.y + h, p.z);
    };

    /** Один 50-метровый чанк. Всё внутри пролёта, вне его чанк пустой. */
    function buildPiece(start: number, end: number): void {
      const center = (start + end) * 0.5;
      if (weightAt(center) < 0.9) return;

      put('deck', center, 0, 0.012, DECK_HALF * 2 - 0.4, 0.012, CHUNK_M);
      for (let s = Math.ceil(start / JOINT_STEP) * JOINT_STEP; s < end; s += JOINT_STEP) {
        if (weightAt(s) < 0.9) continue;
        put('joint', s, 0, 0.14, DECK_HALF * 2, 0.05, 0.36);
      }

      // Продольные балки под палубой, не за её кромкой.
      for (const lat of [-0.75, -0.375, 0, 0.375, 0.75].map((k) => k * DECK_HALF)) {
        put('beam', center, lat, -1.5, 0.7, 1.3, CHUNK_M);
      }
      for (let s = start + RIB_STEP * 0.5; s < end; s += RIB_STEP) {
        if (weightAt(s) < 0.9) continue;
        put('rib', s, 0, -2.1, DECK_HALF * 2, 0.7, 0.55);
      }

      for (const side of [-1, 1] as const) {
        const edge = side * (DECK_HALF + 0.4);
        put('curb', center, edge, 0.24, 0.85, 0.48, CHUNK_M);
        put('railBar', center, edge, 1.9, 0.16, 0.16, CHUNK_M);
        put('railBar', center, edge, 1.2, 0.1, 0.1, CHUNK_M);
        for (let s = start; s < end; s += RAIL_POST_STEP) {
          if (weightAt(s) < 0.9) continue;
          put('railPost', s, edge, 1.05, 0.18, 2.1, 0.18);
        }
      }

      // H-пилоны стоят вне полотна: две ноги и поперечные ригели над дорогой.
      const firstPylon = Math.ceil(start / PYLON_STEP) * PYLON_STEP;
      for (let s = firstPylon; s < end; s += PYLON_STEP) {
        if (weightAt(s) < 0.9) continue;
        for (const side of [-1, 1] as const) {
          put('pylon', s, side * PYLON_LAT, PYLON_H * 0.5, 2.4, PYLON_H, 2.8);
        }
        put('pylon', s, 0, PYLON_H - 1, PYLON_LAT * 2 + 2, 1.8, 2.4);
        put('pylon', s, 0, PYLON_H * 0.62, PYLON_LAT * 2 + 2, 1.1, 1.8);

        // Веер вант: от макушки каждой ноги к кромке полотна вперёд и назад.
        for (const side of [-1, 1] as const) {
          const top = point(s, side * PYLON_LAT, PYLON_H - 1.5);
          for (let k = 1; k <= 7; k++) {
            for (const dir of [-1, 1] as const) {
              const anchorS = s + dir * k * 12;
              if (weightAt(anchorS) < 0.9) continue;
              line('cable', top, point(anchorS, side * (DECK_HALF - 0.6), 1.85), 0.085);
            }
          }
        }
      }

      for (let s = start + LAMP_STEP * 0.5; s < end; s += LAMP_STEP) {
        if (weightAt(s) < 0.9) continue;
        const side = Math.round(s / LAMP_STEP) % 2 === 0 ? -1 : 1;
        const edge = side * (DECK_HALF + 1.1);
        const base = point(s, edge, 0.5);
        const top = point(s, edge, 6.4);
        line('lampPole', base, top, 0.12);
        put('lampHead', s, edge - side * 0.4, 6.5, 0.5, 0.32, 0.5);
      }

      for (const side of [-1, 1] as const) {
        put('bank', center, side * BANK_LAT, -6, 90, 16, CHUNK_M);
      }
    }

    for (let start = from; start < to; start += CHUNK_M) buildPiece(start, Math.min(to, start + CHUNK_M));
  });

  function updateCableBridgeImpl(dt: number): void {
    void dt;
    const playerS = G.playerS || 0;
    const ahead = bridgeAhead(playerS);
    // Первый чанк строится за VIEW_AHEAD. Пролёт проявляется за 300 м до него,
    // а не в момент въезда на мост; позади игрока полотно держится до выхода из вида.
    // Позади пролёт держится, пока байк не отъехал на 200 м.
    const vis =
      Number.isFinite(ahead) || weightOnRoute(playerS) > 0 || weightOnRoute(playerS - 200) > 0
        ? Number.isFinite(ahead)
          ? smooth01((VIEW_AHEAD - ahead) / 300)
          : 1
        : 0;
    const anyVisible = vis > 0.02;
    water.visible = anyVisible;
    mats.water.opacity = vis * 0.92;
    for (const matKey of Object.keys(mats) as Array<keyof typeof mats>) {
      if (matKey === 'water' || matKey === 'lamp') continue;
      mats[matKey].opacity = (matKey === 'deck' ? 0.16 : 1) * vis;
    }
    const night = nightGlowLevel || 0;
    mats.lamp.opacity = vis;
    mats.lamp.emissiveIntensity = 0.25 + 0.9 * night;

    if (anyVisible) {
      const pose = G.roads.embed(playerS, 0);
      water.position.set(pose.x, WATER_Y, pose.z);
      water.rotation.set(-Math.PI / 2, Math.atan2(-pose.fx, -pose.fz), 0);
    }
  }

  updateCableBridge = updateCableBridgeImpl;
  resetCableBridge = () => {
    water.visible = false;
  };
}

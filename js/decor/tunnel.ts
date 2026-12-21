/* =========================================================================
 * ДЕКОР: ТОННЕЛЬ
 * -------------------------------------------------------------------------
 * Закрытый тоннель-биом: бетонные стены/потолок, натриевые лампы, разметка
 * 4 полос (рисуется roadSurface), технические детали. Портал-скала на
 * переходе в/из тоннеля. Всё процедурное/инстансное, детализация по пресету.
 * ========================================================================= */
import * as THREE from 'three';
import { box } from '../geom.js';
import { decorBuilders } from '../roadSurface/chunk.js';
import { G } from '../state.js';
import { defineKind } from './instanced.js';
import type { roadPlace } from './place.js';
import { BIOMES } from '../engine/world/biomes.js';

type RoadPlace = ReturnType<typeof roadPlace>;
type SinkFn = (kind: string, matrix: THREE.Matrix4) => void;

const TUNNEL_ID = (): number => (BIOMES || []).findIndex((b: { id: string }) => b.id === 'tunnel');
const STEP = 10; // шаг сегмента оболочки, м
/** Оболочка кончается порталом за столько метров до развязки. */
const JUNCTION_GAP_M = 30;
const LAMP_STEP = 18; // шаг ламп, м

function detailLevel(): number {
  const g = G.graphics;
  const p = g.preset;
  if (p === 'low') return 0;
  if (p === 'medium') return 1;
  if (p === 'ultra') return 3;
  if (p === 'high') return 2;
  // custom: ориентируемся на postfx/shadows
  if (g.postfx && (g.shadows === 'ultra' || g.shadows === 'high')) return 2;
  return 1;
}

export function initTunnelDecor(): void {
  const tunnelIndex = TUNNEL_ID();
  if (tunnelIndex < 0) return;

  const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.86, metalness: 0.08 }, extra));
  const mats = {
    wall: mat(0x8a7a6a, { roughness: 0.92 }),
    wallDark: mat(0x5f5752, { roughness: 0.95 }),
    ceiling: mat(0x5a4a3e, { roughness: 0.96 }),
    curb: mat(0x6a6662, { roughness: 0.9 }),
    seam: mat(0x4a4440, { roughness: 0.95 }),
    lamp: new THREE.MeshStandardMaterial({
      color: 0xffd39a,
      emissive: 0xff9a3a,
      emissiveIntensity: 2.6,
      roughness: 0.35,
      metalness: 0.1,
    }),
    lampOff: mat(0x6a6058),
    green: new THREE.MeshStandardMaterial({
      color: 0x7dff9a,
      emissive: 0x2dff5a,
      emissiveIntensity: 1.8,
      roughness: 0.4,
    }),
    grate: mat(0x2e2f33, { roughness: 0.7, metalness: 0.35 }),
    niche: mat(0x1f1f22, { roughness: 0.95 }),
    sensor: mat(0x3a3f45, { roughness: 0.5, metalness: 0.35 }),
    rock: mat(0x8f8a82, { roughness: 0.98 }),
    rockDark: mat(0x5a5753, { roughness: 1.0 }),
    rockLight: mat(0xb6aea2, { roughness: 0.96 }),
    grass: mat(0x4f7a3a, { roughness: 1.0 }),
    sign: mat(0xdde3ea, { roughness: 0.6, metalness: 0.1 }),
    signRed: mat(0xd84535, { roughness: 0.6 }),
  };

  const unitBox = box(1, 1, 1);
  const kind = (name: string, material: THREE.Material, max: number) =>
    defineKind('tunnel:' + name, unitBox, material, { max, view: 900 });

  kind('wall', mats.wall, 1600);
  kind('wallDark', mats.wallDark, 900);
  kind('ceiling', mats.ceiling, 900);
  kind('curb', mats.curb, 700);
  kind('seam', mats.seam, 1200);
  kind('lamp', mats.lamp, 700);
  kind('lampOff', mats.lampOff, 300);
  kind('green', mats.green, 300);
  kind('grate', mats.grate, 300);
  kind('niche', mats.niche, 160);
  kind('sensor', mats.sensor, 260);
  kind('rock', mats.rock, 1200);
  kind('rockDark', mats.rockDark, 900);
  kind('rockLight', mats.rockLight, 700);
  kind('grass', mats.grass, 160);
  kind('sign', mats.sign, 60);
  kind('signRed', mats.signRed, 60);

  const up = new THREE.Vector3(0, 1, 0);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  const pos = new THREE.Vector3();

  function placeAt(
    rp: RoadPlace,
    s: number,
    lat: number,
    y: number,
    sx: number,
    sy: number,
    sz: number,
    yawOff = 0
  ): THREE.Matrix4 {
    const p = rp.road.pose(s);
    pos.set(p.x + p.rx * lat, p.y + y, p.z + p.rz * lat);
    const yaw = Math.atan2(p.fx, -p.fz) + yawOff;
    q.setFromAxisAngle(up, yaw);
    scl.set(sx, sy, sz);
    m.compose(pos, q, scl);
    return m;
  }

  function placeBox(
    put: SinkFn,
    kindName: string,
    rp: RoadPlace,
    s: number,
    lat: number,
    y: number,
    sx: number,
    sy: number,
    sz: number,
    yawOff = 0
  ): void {
    put('tunnel:' + kindName, placeAt(rp, s, lat, y, sx, sy, sz, yawOff).clone());
  }

  /** Вес тоннеля. Развязка всегда под открытым небом: стены перегородили бы съезд, а свод лёг бы на мост. */
  function tunnelWeight(rp: RoadPlace, s: number): number {
    if (G.roads.net.inJunction(rp.road, s, JUNCTION_GAP_M)) return 0;
    const mix = rp.mix(s);
    return (mix.from === tunnelIndex ? 1 - mix.t : 0) + (mix.to === tunnelIndex ? mix.t : 0);
  }

  function addPortal(put: SinkFn, rp: RoadPlace, s: number): void {
    const det = detailLevel();
    // Портал — на первом и последнем сегменте оболочки.
    const covered = (at: number) => tunnelWeight(rp, at) >= 0.5;
    if (!covered(s) || (covered(s - STEP) && covered(s + STEP))) return;
    const eL = rp.edge(s, -1);
    const eR = rp.edge(s, 1);
    const roadW = eR - eL;
    const center = (eL + eR) * 0.5;
    const h = 6.2;
    const depth = 4.5;
    // Keep rocks outside drivable edges (with small shoulder gap).
    const l0 = eL - 1.6; // inner face near left edge
    const r0 = eR + 1.6; // inner face near right edge

    // Left side (lighter, with overhang)
    placeBox(put, 'rockLight', rp, s, l0 - 1.8, h * 0.45, 3.6, h * 0.9, depth);
    placeBox(put, 'rockLight', rp, s, l0 - 3.2, h * 0.35, 2.8, h * 0.7, depth * 1.1);
    placeBox(put, 'rock', rp, s, l0 - 0.8, h + 0.6, 3.4, 1.6, depth * 0.9, 0);
    placeBox(put, 'rockLight', rp, s, l0 - 2.4, h + 1.0, 3.2, 1.4, depth, 0.15);
    // Right side (darker monolith)
    placeBox(put, 'rockDark', rp, s, r0 + 1.6, h * 0.5, 3.2, h, depth);
    placeBox(put, 'rockDark', rp, s, r0 + 3.2, h * 0.45, 3.0, h * 0.9, depth * 1.2);
    placeBox(put, 'rockDark', rp, s, r0 + 0.8, h + 0.5, 3.0, 1.5, depth * 0.9, -0.08);
    // Top arch / irregular rocks (span over road, high up)
    placeBox(put, 'rock', rp, s, center - 1.2, h + 1.8, roadW * 0.65, 1.8, depth * 1.1, 0.05);
    placeBox(put, 'rockDark', rp, s, center + roadW * 0.22, h + 2.2, roadW * 0.35, 1.6, depth, -0.08);
    placeBox(put, 'rockLight', rp, s, center - roadW * 0.28, h + 2.0, roadW * 0.25, 1.2, depth * 0.9, 0.12);

    // Parapet left at entrance (outside road edge)
    placeBox(put, 'rock', rp, s - 6, eL - 1.0, 0.45, 0.8, 0.9, 10);
    placeBox(put, 'rock', rp, s - 14, eL - 1.0, 0.45, 0.8, 0.9, 10);
    // Grass strip right
    placeBox(put, 'grass', rp, s - 8, eR + 1.2, 0.05, 1.6, 0.12, 14);

    // Height limit sign "4.0m" on right side before entrance
    const signS = s - 10;
    placeBox(put, 'signRed', rp, signS, eR + 2.0, 2.2, 0.12, 1.2, 1.0);
    placeBox(put, 'sign', rp, signS, eR + 2.0, 2.2, 0.14, 0.9, 0.75);
    placeBox(put, 'rockDark', rp, signS, eR + 2.0, 1.0, 0.12, 2.0, 0.12);

    if (det >= 2) {
      // extra rock rubble / slope hints
      placeBox(put, 'rockDark', rp, s + 2, l0 - 4.2, 0.7, 2.2, 1.4, 3.2, 0.2);
      placeBox(put, 'rockLight', rp, s + 3, l0 - 3.2, h + 2.8, 2.2, 1.0, 2.2, 0.28);
      placeBox(put, 'rockDark', rp, s - 2, r0 + 4.4, 1.2, 2.8, 2.4, 3.0, -0.15);
      placeBox(put, 'grass', rp, s + 1, r0 + 3.8, h + 2.5, 2.6, 0.6, 2.2);
      placeBox(put, 'grass', rp, s - 2, r0 + 4.8, h + 3.1, 2.0, 0.5, 1.8);
    }
  }

  decorBuilders.push(({ rp, from, to, put }) => {
    if (!rp || !rp.road || rp.road.kind !== 'highway') return;
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return;
    // Guard against pathological ranges causing a freeze.
    const range = to - from;
    if (range > 400) return;

    const det = detailLevel();
    // Skip if no tunnel influence nearby
    let hasTunnel = false;
    for (let s = from; s <= to; s += STEP) {
      if (tunnelWeight(rp, s) > 0.02) {
        hasTunnel = true;
        break;
      }
    }
    if (!hasTunnel) return;

    const start = Math.floor(from / STEP) * STEP;
    let guard = 0;
    for (let s = start; s <= to + 0.001; s += STEP) {
      if (++guard > 120) break;
      const w = tunnelWeight(rp, s);
      if (w <= 0.02) continue;

      // Portal at boundary
      addPortal(put, rp, s);

      // Interior shell only where mostly inside tunnel
      if (w < 0.55) continue;
      const eL = rp.edge(s, -1);
      const eR = rp.edge(s, 1);
      const roadW = eR - eL;
      const center = (eL + eR) * 0.5;
      const wallH = 5.2;
      const wallTh = 0.7;
      const ceilY = wallH;

      // Walls
      placeBox(put, 'wall', rp, s, eL - 1.1, wallH * 0.5, wallTh, wallH, STEP + 0.2);
      placeBox(put, 'wall', rp, s, eR + 1.1, wallH * 0.5, wallTh, wallH, STEP + 0.2);
      // Ceiling
      placeBox(put, 'ceiling', rp, s, center, ceilY + 0.25, roadW + 3.0, 0.5, STEP + 0.2);

      // Curbs / technical shoulders
      placeBox(put, 'curb', rp, s, eL - 0.45, 0.18, 0.8, 0.36, STEP + 0.2);
      placeBox(put, 'curb', rp, s, eR + 0.45, 0.18, 0.8, 0.36, STEP + 0.2);

      if (det >= 1) {
        // Vertical panel seams
        placeBox(put, 'seam', rp, s, eL - 0.76, wallH * 0.5, 0.06, wallH - 0.2, 0.18);
        placeBox(put, 'seam', rp, s, eR + 0.76, wallH * 0.5, 0.06, wallH - 0.2, 0.18);
        // dark base strip
        placeBox(put, 'wallDark', rp, s, eL - 0.82, 0.7, 0.18, 1.4, STEP + 0.2);
        placeBox(put, 'wallDark', rp, s, eR + 0.82, 0.7, 0.18, 1.4, STEP + 0.2);
      }

      // Lamps (both sides, staggered visually by placement)
      if (Math.abs((s / LAMP_STEP) % 1) < (STEP / LAMP_STEP) * 0.6) {
        const lampY = ceilY - 0.15;
        placeBox(put, 'lamp', rp, s, eL + 1.8, lampY, 1.4, 0.18, 0.7);
        placeBox(put, 'lamp', rp, s, eR - 1.8, lampY, 1.4, 0.18, 0.7);
      }

      if (det >= 1) {
        // Green evacuation indicators / small lights
        if (Math.round(s / STEP) % 6 === 0) {
          placeBox(put, 'green', rp, s, eL - 0.72, 1.2, 0.08, 0.18, 0.35);
        }
        if (Math.round(s / STEP) % 7 === 0) {
          placeBox(put, 'green', rp, s, eR + 0.72, 0.7, 0.08, 0.18, 0.35);
        }
        // Drain grates on right shoulder
        if (Math.round(s / STEP) % 4 === 0) {
          placeBox(put, 'grate', rp, s, eR + 0.55, 0.03, 0.5, 0.06, 0.8);
        }
      }

      if (det >= 2) {
        // Sensors/cameras on left wall
        if (Math.round(s / STEP) % 8 === 0) {
          placeBox(put, 'sensor', rp, s, eL - 0.62, 2.8, 0.25, 0.22, 0.35);
          placeBox(put, 'sensor', rp, s, eL - 0.58, 2.55, 0.12, 0.45, 0.12);
        }
        // Right wall niche/technical door
        if (Math.round(s / STEP) % 18 === 0) {
          placeBox(put, 'niche', rp, s, eR + 0.62, 1.5, 0.35, 3.0, 1.6);
        }
        // Ceiling stains / fixtures
        if (Math.round(s / STEP) % 5 === 0) {
          placeBox(put, 'wallDark', rp, s, center + (s % 20 === 0 ? -2.5 : 2.2), ceilY - 0.02, 1.8, 0.06, 1.2);
        }
      }

      if (det >= 3) {
        // Extra panel seams for richer look
        placeBox(put, 'seam', rp, s, eL - 0.76, wallH * 0.5, 0.04, wallH - 0.2, STEP * 0.45);
        placeBox(put, 'seam', rp, s, eR + 0.76, wallH * 0.5, 0.04, wallH - 0.2, STEP * 0.45);
        // Extra ceiling lamp housings
        if (Math.abs((s / LAMP_STEP) % 1) < (STEP / LAMP_STEP) * 0.6) {
          placeBox(put, 'lampOff', rp, s, eL + 1.8, ceilY - 0.02, 1.6, 0.08, 0.9);
          placeBox(put, 'lampOff', rp, s, eR - 1.8, ceilY - 0.02, 1.6, 0.08, 0.9);
        }
      }
    }
  });
}

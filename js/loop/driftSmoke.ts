/* =========================================================================
 * ЦИКЛ: ДЫМ ДРИФТА
 * -------------------------------------------------------------------------
 * Пул из 18 шариков за задним колесом. Создаётся при первом дрифте.
 * ========================================================================= */
import * as THREE from 'three';
import { fxRandom } from '../engine/random.js';
import { G } from '../state.js';
import { driftSmoke } from './index.js';

export type DriftSmokeParticle = THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;

const _back = new THREE.Vector3();
const _right = new THREE.Vector3();
const _base = new THREE.Vector3();
let dualTireToggle = 1;

function ensureDriftSmoke(): void {
  if (driftSmoke.length) return;
  const geo = new THREE.SphereGeometry(0.28, 7, 6);
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: 0xdedede, transparent: true, opacity: 0, depthWrite: false })
    );
    m.visible = false;
    m.userData.life = 0;
    m.userData.vx = 0;
    m.userData.vy = 0;
    m.userData.vz = 0;
    G.scene.add(m);
    driftSmoke.push(m);
  }
}

const SMOKE_COLOR = 0xdedede;
const DUST_COLOR = 0xb39a76;

function emit(at: THREE.Vector3, jitter: number, color: number): void {
  ensureDriftSmoke();
  const p = driftSmoke.find((x) => (x.userData.life as number) <= 0);
  if (!p) return;
  p.material.color.setHex(color);
  p.position.copy(at);
  p.position.x += (fxRandom() - 0.5) * jitter;
  p.position.z += (fxRandom() - 0.5) * jitter;
  p.scale.setScalar(0.4 + fxRandom() * 0.4);
  p.material.opacity = 0.35;
  p.visible = true;
  p.userData.life = 0.7 + fxRandom() * 0.5;
  p.userData.vy = 0.6 + fxRandom() * 0.6;
  p.userData.vx = (fxRandom() - 0.5) * 0.8;
  p.userData.vz = (fxRandom() - 0.5) * 0.8;
}

/** Клуб из-под скользящего тела: дым с асфальта или пыль с обочины. */
export function puffSmoke(at: { x: number; y: number; z: number }, kind: 'smoke' | 'dust'): void {
  _base.set(at.x, at.y, at.z);
  emit(_base, 0.6, kind === 'dust' ? DUST_COLOR : SMOKE_COLOR);
}

function spawnDriftSmoke(isFourWheel: boolean): void {
  _back.set(0, 0, 0);
  G.bikeRoot.getWorldDirection(_back).multiplyScalar(isFourWheel ? 0.72 : 1.1);
  _base.copy(G.bikeRoot.position).add(_back);
  if (isFourWheel) {
    // Парный след из-под левого и правого задних колёс Qute (±0.68 м).
    dualTireToggle = -dualTireToggle;
    _right
      .set(1, 0, 0)
      .applyQuaternion(G.bikeRoot.quaternion)
      .multiplyScalar(dualTireToggle * 0.68);
    _base.add(_right);
  }
  _base.y = Math.max(G.roads.y(G.playerS) + 0.15, _base.y - 0.45);
  emit(_base, isFourWheel ? 0.24 : 0.5, SMOKE_COLOR);
}

export function resetDriftSmoke(): void {
  for (const p of driftSmoke) {
    p.visible = false;
    p.userData.life = 0;
    if (p.material) p.material.opacity = 0;
  }
}

export function updateDriftSmoke(dt: number, active: boolean, isFourWheel = false): void {
  if (!driftSmoke.length) {
    if (active) ensureDriftSmoke();
    return;
  }
  const rate = isFourWheel ? 26 : 18;
  if (active && fxRandom() < dt * rate) spawnDriftSmoke(isFourWheel);
  for (const p of driftSmoke) {
    const life = (p.userData.life as number) - dt;
    if ((p.userData.life as number) <= 0) {
      p.visible = false;
      continue;
    }
    p.userData.life = life;
    p.position.x += (p.userData.vx as number) * dt;
    p.position.y += (p.userData.vy as number) * dt;
    p.position.z += (p.userData.vz as number) * dt;
    p.scale.multiplyScalar(1 + dt * 1.2);
    p.material.opacity = Math.max(0, life * 0.35);
    if (life <= 0) {
      p.visible = false;
      p.material.opacity = 0;
    }
  }
}

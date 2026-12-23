/** Кубики перелёта и осколки удара. */
import * as THREE from 'three';
import { fxRandom } from '../engine/random.js';
import { G } from '../state.js';

interface JumpParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

/** Пул частиц перелёта; меши создаёт initEffects. */
const jumpParticles: JumpParticle[] = [];

export function spawnOverflyParticles(worldPos: THREE.Vector3): void {
  spawnParticles(worldPos, 1.6, 8);
}

/** Осколки от удара тела об асфальт или машину. */
export function spawnImpactParticles(worldPos: { x: number; y: number; z: number }): void {
  spawnParticles(worldPos, 0, 4);
}

function spawnParticles(worldPos: { x: number; y: number; z: number }, lift: number, count: number): void {
  let spawned = 0;
  for (const p of jumpParticles) {
    if (p.life <= 0) {
      p.life = 0.65;
      p.mesh.visible = true;
      p.mesh.position.set(worldPos.x, worldPos.y + lift, worldPos.z);
      p.vx = (fxRandom() - 0.5) * 9;
      p.vy = 2.5 + fxRandom() * 5.5;
      p.vz = (fxRandom() - 0.5) * 9;
      if (++spawned >= count) break;
    }
  }
}

export function tickJumpParticles(dt: number): void {
  for (const p of jumpParticles) {
    if (p.life > 0) {
      p.life -= dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 14 * dt;
      p.mesh.rotation.x += 6 * dt;
      p.mesh.rotation.y += 6 * dt;
      if (p.life <= 0) p.mesh.visible = false;
    }
  }
}

/** Частицы перелёта: пул мешей в сцене, скрытых до первого прыжка. */
export function initEffects(): void {
  const partGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  for (let i = 0; i < 24; i++) {
    const pm = new THREE.Mesh(partGeo, i % 2 === 0 ? G.M.neonCyan : G.M.neonYellow);
    pm.visible = false;
    G.scene.add(pm);
    jumpParticles.push({ mesh: pm, vx: 0, vy: 0, vz: 0, life: 0 });
  }
}

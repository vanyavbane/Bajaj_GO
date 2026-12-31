/**
 * ВОДЯНАЯ ПЫЛЬ ИЗ-ПОД КОЛЁС ТРАФИКА
 * -------------------------------------------------------------------------
 * Один общий GPU-пул мягких точечных частиц на сцену. Частицы появляются
 * только на влажной дороге, наследуют скорость машины, сносятся назад
 * и темнеют ночью/в тоннеле.
 */
import * as THREE from 'three';
import { smoothstep } from '../engine/math.js';
import { fxRandom } from '../engine/random.js';
import { isTrafficMoto } from '../engine/traffic/moto.js';
import { isTrafficScooter } from '../engine/traffic/scooter.js';
import type { TrafficCar } from '../game-state.d.ts';
import { createCanvasTexture } from '../render/canvasTexture.js';
import { getRenderFocus } from '../render/focus.js';
import { playerInTunnel } from '../roads/roof.js';
import { sunBody } from '../environment/sky.js';
import { G } from '../state.js';
import { weather } from '../environment/weather.js';

interface SprayParticle {
  index: number;
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  size0: number;
  opacity: number;
  opacity0: number;
}

const MAX_PARTICLES = 260;
const MIN_SPEED_KMH = 24;
const NEAR_PLAYER_M = 145;
const NEAR_PLAYER_SQ = NEAR_PLAYER_M * NEAR_PLAYER_M;
const DAY_COLOR = new THREE.Color(0.7, 0.8, 0.86);
const NIGHT_COLOR = new THREE.Color(0.18, 0.22, 0.28);

const particles: SprayParticle[] = [];
const sizes = new Float32Array(MAX_PARTICLES);
const opacities = new Float32Array(MAX_PARTICLES);
const geometry = new THREE.BufferGeometry();
const positions = new Float32Array(MAX_PARTICLES * 3);
geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage));
geometry.setAttribute('aOpacity', new THREE.BufferAttribute(opacities, 1).setUsage(THREE.DynamicDrawUsage));

function makeSprayTexture(): THREE.CanvasTexture {
  return createCanvasTexture(
    64,
    64,
    (ctx, w, h) => {
      const gradient = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
      gradient.addColorStop(0, 'rgba(255,255,255,0.82)');
      gradient.addColorStop(0.28, 'rgba(255,255,255,0.42)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    },
    1,
    1,
    false
  );
}

function createSprayMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: makeSprayTexture() },
      uPixelScale: { value: 800 },
      uColor: { value: DAY_COLOR.clone() },
    },
    vertexShader: `
    attribute float aSize;
    attribute float aOpacity;
    uniform float uPixelScale;
    varying float vOpacity;
    void main() {
      vOpacity = aOpacity;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = clamp(aSize * uPixelScale / max(0.5, -mv.z), 0.0, 48.0);
      gl_Position = projectionMatrix * mv;
    }
  `,
    fragmentShader: `
    uniform sampler2D uMap;
    uniform vec3 uColor;
    varying float vOpacity;
    void main() {
      float alpha = texture2D(uMap, gl_PointCoord).a * vOpacity;
      if (alpha < 0.004) discard;
      gl_FragColor = vec4(uColor, alpha);
      #include <colorspace_fragment>
    }
  `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    toneMapped: false,
  });
}

let material: THREE.ShaderMaterial | null = null;
let points: THREE.Points | null = null;
let initialized = false;
let hadLive = false;
let cursor = 0;
const timers = new WeakMap<TrafficCar, number>();
const _local = new THREE.Vector3();
const _world = new THREE.Vector3();
const _back = new THREE.Vector3();
const _side = new THREE.Vector3();

function ensureSystem(): void {
  if (initialized || !G.scene || !G.renderer) return;
  material = createSprayMaterial();
  points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  points.visible = false;
  G.scene.add(points);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles.push({
      index: i,
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      size: 0,
      size0: 0,
      opacity: 0,
      opacity0: 0,
    });
  }
  initialized = true;
}

/** Инициализация до warmAll(): шейдер брызг прогревается на старте, а не в первый дождь. */
export function initTrafficWaterSpray(): void {
  ensureSystem();
}

/** Сброс всех активных частиц при старте заезда и входе/выходе из реплея. */
export function resetTrafficWaterSpray(): void {
  if (!initialized) return;
  for (const p of particles) {
    p.active = false;
    p.size = 0;
    p.opacity = 0;
    sizes[p.index] = 0;
    opacities[p.index] = 0;
  }
  cursor = 0;
  hadLive = false;
  geometry.attributes.aSize.needsUpdate = true;
  geometry.attributes.aOpacity.needsUpdate = true;
  if (points) points.visible = false;
}

function claimParticle(): SprayParticle {
  for (let n = 0; n < MAX_PARTICLES; n++) {
    const i = (cursor + n) % MAX_PARTICLES;
    if (!particles[i].active) {
      cursor = (i + 1) % MAX_PARTICLES;
      return particles[i];
    }
  }
  let oldest = particles[0];
  for (const p of particles) if (p.life < oldest.life) oldest = p;
  return oldest;
}

function spawnAtWheel(car: TrafficCar, x: number, y: number, z: number): void {
  const root = car.model.root;
  _local.set(x, y, z);
  _world.copy(_local).applyQuaternion(root.quaternion).add(root.position);
  _back.set(0, 0, 1).applyQuaternion(root.quaternion);
  _side.set(1, 0, 0).applyQuaternion(root.quaternion);

  const speed = Math.max(0, car.speedKmh / 3.6);
  const p = claimParticle();
  p.active = true;
  p.x = _world.x + (fxRandom() - 0.5) * 0.12;
  p.y = _world.y + fxRandom() * 0.1;
  p.z = _world.z + (fxRandom() - 0.5) * 0.12;

  // Частица наследует скорость кузова, поэтому остаётся позади машины,
  // а не зависает на месте при быстром движении.
  const inherited = speed * 0.82;
  const sprayBack = 1.0 + fxRandom() * 2.2;
  const side = (fxRandom() - 0.5) * (isTrafficMoto(car.model.type) ? 1.0 : 1.8);
  p.vx = _back.x * (inherited + sprayBack) + _side.x * side;
  p.vy = 0.45 + fxRandom() * 1.15;
  p.vz = _back.z * (inherited + sprayBack) + _side.z * side;

  p.maxLife = 0.32 + fxRandom() * 0.3;
  p.life = p.maxLife;
  p.size0 = 0.11 + fxRandom() * 0.17;
  p.size = p.size0;
  p.opacity0 = 0.22 + Math.min(0.2, speed * 0.0015);
  p.opacity = p.opacity0;
}

/** Две точки у двухколёсного транспорта и четыре у автомобилей/тяжёлой техники. */
function spawnVehicleSpray(car: TrafficCar): void {
  const { halfWidth, halfLength, wheelRadius } = car.model;
  const x = Math.max(0.28, halfWidth * 0.78);
  const z = Math.max(0.35, halfLength * 0.72);
  const y = Math.max(0.08, wheelRadius * 0.55);
  if (isTrafficMoto(car.model.type) || isTrafficScooter(car.model.type)) {
    spawnAtWheel(car, 0, y, z);
    spawnAtWheel(car, 0, y, -z);
    return;
  }
  spawnAtWheel(car, -x, y, z);
  spawnAtWheel(car, x, y, z);
  spawnAtWheel(car, -x, y, -z);
  spawnAtWheel(car, x, y, -z);
}

function updateParticle(p: SprayParticle, dt: number): void {
  if (!p.active) return;
  p.life -= dt;
  if (p.life <= 0) {
    p.active = false;
    p.size = 0;
    p.opacity = 0;
    return;
  }
  const age = 1 - p.life / p.maxLife;
  p.vx *= 1 - Math.min(0.35, dt * 0.5);
  p.vy -= 2.8 * dt;
  p.vz *= 1 - Math.min(0.35, dt * 0.5);
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.z += p.vz * dt;
  p.size = p.size0 * (1 + age * 1.1);
  p.opacity = p.opacity0 * (1 - age) ** 1.6;
}

function writeAttributes(): number {
  const posAttr = geometry.attributes.position as THREE.BufferAttribute;
  let live = 0;
  for (const p of particles) {
    const i = p.index;
    if (p.active) {
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;
      sizes[i] = p.size;
      opacities[i] = p.opacity;
      live++;
    } else {
      sizes[i] = 0;
      opacities[i] = 0;
    }
  }
  if (live === 0 && !hadLive) {
    if (points) points.visible = false;
    return 0;
  }
  hadLive = live > 0;
  posAttr.needsUpdate = true;
  geometry.attributes.aSize.needsUpdate = true;
  geometry.attributes.aOpacity.needsUpdate = true;
  if (points) points.visible = hadLive;
  return live;
}

/** Влажная дорога + скорость + близость к игроку — обязательные условия эффекта. */
export function updateTrafficWaterSpray(dt: number): void {
  ensureSystem();
  if (!initialized || !material) return;

  const renderer = G.renderer;
  const camera = G.camera;
  if (renderer && camera) {
    const h = renderer.domElement.height || 1;
    const fov = Math.max(1, camera.fov || 70);
    material.uniforms.uPixelScale.value = h / (2 * Math.tan((fov * Math.PI) / 360));
  }
  const day = playerInTunnel ? 0 : smoothstep(8, 70, sunBody.position.y);
  (material.uniforms.uColor.value as THREE.Color).lerpColors(NIGHT_COLOR, DAY_COLOR, day);

  for (const p of particles) updateParticle(p, dt);

  const wetness = weather.wet;
  const canSpawn = G.started && !G.ended && !G.paused && !G.uiModal && wetness > 0.18;
  if (canSpawn && G.trafficPool) {
    const focus = getRenderFocus();
    for (const car of G.trafficPool) {
      if (!car.active || car.motoCrash || car.scooterCrash || car.speedKmh < MIN_SPEED_KMH) continue;
      const root = car.model.root;
      if (!root.visible) continue;
      const dx = root.position.x - focus.x;
      const dz = root.position.z - focus.z;
      if (dx * dx + dz * dz > NEAR_PLAYER_SQ) continue;

      let timer = (timers.get(car) ?? 0) - dt;
      if (timer <= 0) {
        const speedFactor = Math.min(1, car.speedKmh / 100);
        const rate = 0.075 + (1 - speedFactor) * 0.055;
        // На высокой скорости распыление чаще; влажность управляет плотностью.
        if (fxRandom() < wetness * (0.62 + speedFactor * 0.38)) {
          spawnVehicleSpray(car);
        }
        timer = rate;
      }
      timers.set(car, timer);
    }
  }

  writeAttributes();
}

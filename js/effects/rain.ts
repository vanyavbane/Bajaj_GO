/** Брызги дождя и водяная пыль от колёс трафика: один общий GPU-пул. */
import * as THREE from 'three';
import { fxRandom } from '../engine/random.js';
import type { TrafficCar } from '../game-state.d.ts';
import { G } from '../state.js';

const MAX_PARTICLES = 640;
const positions = new Float32Array(MAX_PARTICLES * 3);
const sizes = new Float32Array(MAX_PARTICLES);
const opacities = new Float32Array(MAX_PARTICLES);
const colors = new Float32Array(MAX_PARTICLES * 3);
const vx = new Float32Array(MAX_PARTICLES);
const vy = new Float32Array(MAX_PARTICLES);
const vz = new Float32Array(MAX_PARTICLES);
const life = new Float32Array(MAX_PARTICLES);
const maxLife = new Float32Array(MAX_PARTICLES);
const timers = new WeakMap<TrafficCar, number>();
let cursor = 0;
let points: THREE.Points | null = null;
let geometry: THREE.BufferGeometry | null = null;
const pixelScale = { value: 800 };

function ensureSystem(): void {
  if (points || !G.scene) return;
  geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aOpacity', new THREE.BufferAttribute(opacities, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.ShaderMaterial({
    uniforms: { uPixelScale: pixelScale },
    vertexShader: `
      attribute float aSize;
      attribute float aOpacity;
      attribute vec3 aColor;
      uniform float uPixelScale;
      varying float vOpacity;
      varying vec3 vColor;
      void main() {
        vOpacity = aOpacity;
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uPixelScale / max(0.7, -mv.z), 1.0, 42.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying float vOpacity;
      varying vec3 vColor;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float r = length(p) * 2.0;
        float alpha = (1.0 - smoothstep(0.48, 1.0, r)) * vOpacity;
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(vColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 2;
  G.scene.add(points);
}

function emit(
  x: number,
  y: number,
  z: number,
  vx0: number,
  vy0: number,
  vz0: number,
  size: number,
  opacity: number,
  r: number,
  g: number,
  b: number,
  duration: number
): void {
  const i = cursor;
  cursor = (cursor + 1) % MAX_PARTICLES;
  const at = i * 3;
  positions[at] = x;
  positions[at + 1] = y;
  positions[at + 2] = z;
  vx[i] = vx0;
  vy[i] = vy0;
  vz[i] = vz0;
  sizes[i] = size;
  opacities[i] = opacity;
  colors[at] = r;
  colors[at + 1] = g;
  colors[at + 2] = b;
  life[i] = duration;
  maxLife[i] = duration;
}

export function spawnRainImpact(x: number, y: number, z: number): void {
  if (!points) return;
  const count = 4 + Math.floor(fxRandom() * 3);
  for (let n = 0; n < count; n++) {
    const angle = fxRandom() * Math.PI * 2;
    const speed = 0.65 + fxRandom() * 1.65;
    emit(
      x,
      y + 0.025,
      z,
      Math.cos(angle) * speed,
      0.45 + fxRandom() * 1.35,
      Math.sin(angle) * speed,
      0.055 + fxRandom() * 0.045,
      0.58 + fxRandom() * 0.2,
      0.68,
      0.82,
      0.94,
      0.16 + fxRandom() * 0.13
    );
  }
}

/** Вызывается после постановки машины на дорожную сеть; таймер хранится без изменения TrafficCar. */
export function spawnTrafficWaterSpray(car: TrafficCar, rain: number, dt: number): void {
  if (!points || rain < 0.18 || !car.active || car.rampAir || car.speedKmh < 22) return;
  if (car.motoCrash || car.scooterCrash) return;
  const timer = (timers.get(car) ?? 0) - dt;
  if (timer > 0) {
    timers.set(car, timer);
    return;
  }
  const speed = Math.min(1.5, car.speedKmh / 75);
  const interval = 0.13 + (1 - speed) * 0.12;
  timers.set(car, interval);
  const root = car.model.root;
  const yaw = root.rotation.y;
  const backX = Math.sin(yaw);
  const backZ = Math.cos(yaw);
  const sideX = Math.cos(yaw);
  const sideZ = -Math.sin(yaw);
  const heavy = car.model.halfWidth > 1.05;
  const count = heavy ? 5 : 3;
  const spread = car.model.halfWidth * 0.48;
  for (let n = 0; n < count; n++) {
    const side = (n % 2 === 0 ? -1 : 1) * (spread * (0.55 + fxRandom() * 0.55));
    const x = root.position.x + backX * car.model.halfLength * 0.72 + sideX * side;
    const y = root.position.y + 0.16 + fxRandom() * 0.22;
    const z = root.position.z + backZ * car.model.halfLength * 0.72 + sideZ * side;
    const drift = 2.1 + speed * 2.8 + fxRandom() * 1.2;
    emit(
      x,
      y,
      z,
      backX * drift + sideX * (fxRandom() - 0.5) * 1.5,
      0.18 + fxRandom() * 0.75,
      backZ * drift + sideZ * (fxRandom() - 0.5) * 1.5,
      (heavy ? 0.28 : 0.19) + fxRandom() * 0.16,
      (0.12 + fxRandom() * 0.08) * rain,
      0.62,
      0.72,
      0.8,
      0.42 + fxRandom() * 0.42
    );
  }
}

export function updateRainEffects(dt: number): void {
  if (!points || !geometry) return;
  const renderer = G.renderer;
  const camera = G.camera;
  if (renderer && camera) {
    const height = renderer.domElement.height || 1;
    const fov = Math.max(1, camera.fov || 70);
    pixelScale.value = height / (2 * Math.tan((fov * Math.PI) / 360));
  }
  let live = false;
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (life[i] <= 0) {
      opacities[i] = 0;
      continue;
    }
    life[i] -= dt;
    if (life[i] <= 0) {
      opacities[i] = 0;
      continue;
    }
    live = true;
    const at = i * 3;
    positions[at] += vx[i] * dt;
    positions[at + 1] += vy[i] * dt;
    positions[at + 2] += vz[i] * dt;
    // Всплески быстро падают, водяная пыль дольше держится в воздухе.
    vy[i] -= (maxLife[i] < 0.4 ? 8.5 : 1.15) * dt;
    const fade = Math.min(1, life[i] / Math.max(0.001, maxLife[i] * 0.42));
    opacities[i] *= fade;
  }
  geometry.attributes.position.needsUpdate = true;
  geometry.attributes.aOpacity.needsUpdate = true;
  points.visible = live;
}

export function initRainEffects(): void {
  ensureSystem();
}

export function resetRainEffects(): void {
  life.fill(0);
  opacities.fill(0);
  if (geometry) geometry.attributes.aOpacity.needsUpdate = true;
  if (points) points.visible = false;
}

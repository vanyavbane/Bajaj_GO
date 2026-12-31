/* =========================================================================
 * ТРАФИК: ДЫМ ИЗ ВЫХЛОПА
 * -------------------------------------------------------------------------
 * Один общий пул частиц на сцену (THREE.Points, один ShaderMaterial).
 * Текстура мягкого круга процедурная, создаётся один раз. Флаг `smokes`
 * бросается при рождении машины, поэтому в течение жизни он не мигает.
 * Частицы обновляются в общем кадре `updateTrafficExhaust` после трафика.
 * ========================================================================= */
import * as THREE from 'three';
import { type PlayerSmoke, playerSmoke } from '../customization/apply.js';
import { fxRandom } from '../engine/random.js';
import { EXHAUST_PARAMS } from '../engine/traffic/exhaust.js';
import type { TrafficCar } from '../game-state.d.ts';
import { createCanvasTexture } from '../render/canvasTexture.js';
import { getRenderFocus } from '../render/focus.js';
import { G } from '../state.js';

let trafficExhaust: TrafficExhaustSystem;

interface ExhaustParticle {
  index: number;
  active: boolean;
  car: TrafficCar | null;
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
  cr: number;
  cg: number;
  cb: number;
}

interface TrafficExhaustSystem {
  points: THREE.Points;
  particles: ExhaustParticle[];
  pixelScaleUniform: { value: number };
}

const P = EXHAUST_PARAMS;
const MAX = P.maxParticles;

let points: THREE.Points | null = null;
let geometry: THREE.BufferGeometry | null = null;
let material: THREE.ShaderMaterial | null = null;
const sizes = new Float32Array(MAX);
const opacities = new Float32Array(MAX);
const colors = new Float32Array(MAX * 3);
const particles: ExhaustParticle[] = [];
let cursor = 0;
let hadLive = false;

const TRAFFIC_SMOKE_COLOR = 0x34383c;

const _local = new THREE.Vector3();
const _world = new THREE.Vector3();
const _back = new THREE.Vector3();
const _side = new THREE.Vector3();
const _color = new THREE.Color();

function setParticleColor(p: ExhaustParticle, hex: number): void {
  _color.setHex(hex & 0xffffff);
  p.cr = _color.r;
  p.cg = _color.g;
  p.cb = _color.b;
}

function makeSmokeTexture(): THREE.CanvasTexture {
  return createCanvasTexture(
    64,
    64,
    (ctx, w, h) => {
      const gradient = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
      gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
      gradient.addColorStop(0.45, 'rgba(255,255,255,0.55)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    },
    1,
    1,
    false
  );
}

function ensureSystem(): void {
  if (points || !G.scene) return;

  geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(MAX * 3);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aOpacity', new THREE.BufferAttribute(opacities, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));

  const uPixelScale = { value: 800 };
  material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: makeSmokeTexture() },
      uPixelScale,
      tDepth: { value: null },
      uNear: { value: 0.1 },
      uFar: { value: 560 },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uSoftDistance: { value: 0.45 },
    },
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
        gl_PointSize = clamp(aSize * uPixelScale / max(0.5, -mv.z), 0.0, 96.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform sampler2D tDepth;
      uniform float uNear;
      uniform float uFar;
      uniform vec2 uResolution;
      uniform float uSoftDistance;
      varying float vOpacity;
      varying vec3 vColor;
      float linearDepth(float depth01) {
        return (uNear * uFar) / (uFar - (uFar - uNear) * depth01);
      }
      void main() {
        float alpha = texture2D(uMap, gl_PointCoord).a * vOpacity;
        vec2 uv = gl_FragCoord.xy / uResolution;
        float sceneDepth = linearDepth(texture2D(tDepth, uv).x);
        float particleDepth = linearDepth(gl_FragCoord.z);
        float softFade = clamp((sceneDepth - particleDepth) / max(0.001, uSoftDistance), 0.0, 1.0);
        alpha *= softFade;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(vColor * alpha, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.NormalBlending,
    toneMapped: false,
  });

  points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.layers.set(2);
  points.renderOrder = 2;
  points.visible = false;
  G.scene.add(points);
  trafficExhaust = { points, particles, pixelScaleUniform: uPixelScale };

  for (let i = 0; i < MAX; i++) {
    particles.push({
      index: i,
      active: false,
      car: null,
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
      cr: 0.2,
      cg: 0.22,
      cb: 0.24,
    });
  }
}

/** Свободная частица или самая старая, если пул заполнен. */
function claimParticle(): ExhaustParticle {
  for (let n = 0; n < MAX; n++) {
    const i = (cursor + n) % MAX;
    const p = particles[i];
    if (!p.active) {
      cursor = (i + 1) % MAX;
      return p;
    }
  }
  let oldest = particles[0];
  for (const p of particles) {
    if (p.life < oldest.life) oldest = p;
  }
  return oldest;
}

function deactivate(p: ExhaustParticle): void {
  p.active = false;
  p.car = null;
  p.size = 0;
  p.opacity = 0;
}

function spawnOne(car: TrafficCar): void {
  const model = car.model;
  const roots = model.exhaust;
  if (!roots || !roots.length) return;
  const root = model.root;
  const local = roots.length === 1 ? roots[0] : roots[(fxRandom() * roots.length) | 0];
  _local.copy(local);
  _world.copy(_local).applyQuaternion(root.quaternion).add(root.position);

  const p = claimParticle();
  p.active = true;
  p.car = car;
  p.x = _world.x + (fxRandom() - 0.5) * 0.08;
  p.y = _world.y + (fxRandom() - 0.5) * 0.08;
  p.z = _world.z + (fxRandom() - 0.5) * 0.08;

  // Назад — локальная +Z модели, вбок — её локальная +X.
  _back.set(0, 0, 1).applyQuaternion(root.quaternion);
  _side.set(1, 0, 0).applyQuaternion(root.quaternion);
  const backSpeed = P.backSpeedMinMps + fxRandom() * (P.backSpeedMaxMps - P.backSpeedMinMps);
  const sideSpeed = (fxRandom() - 0.5) * P.sideSpeedMps;
  p.vx = _back.x * backSpeed + _side.x * sideSpeed;
  p.vy = P.upSpeedMinMps + fxRandom() * (P.upSpeedMaxMps - P.upSpeedMinMps);
  p.vz = _back.z * backSpeed + _side.z * sideSpeed;

  p.maxLife = P.lifeMinS + fxRandom() * (P.lifeMaxS - P.lifeMinS);
  p.life = p.maxLife;
  p.size0 = P.startSizeMinM + fxRandom() * (P.startSizeMaxM - P.startSizeMinM);
  p.size = p.size0;
  p.opacity0 = P.startOpacityMin + fxRandom() * (P.startOpacityMax - P.startOpacityMin);
  p.opacity = p.opacity0;
  setParticleColor(p, TRAFFIC_SMOKE_COLOR);
}

/** Дым из выхлопа игрока: тот же пул, но цвет и частота — из кастомизации. */
function spawnPlayerSmoke(config: PlayerSmoke): void {
  const root = G.bikeRoot;
  if (!root) return;
  const p = claimParticle();
  _local.set(0.29, 0.36, 0.78);
  _world.copy(_local).applyQuaternion(root.quaternion).add(root.position);

  p.active = true;
  p.car = null;
  p.x = _world.x + (fxRandom() - 0.5) * 0.06;
  p.y = _world.y + (fxRandom() - 0.5) * 0.06;
  p.z = _world.z + (fxRandom() - 0.5) * 0.06;

  _back.set(0, 0, 1).applyQuaternion(root.quaternion);
  _side.set(1, 0, 0).applyQuaternion(root.quaternion);
  const backSpeed = 1.1 + fxRandom() * 1.4;
  const sideSpeed = (fxRandom() - 0.5) * 0.35;
  p.vx = _back.x * backSpeed + _side.x * sideSpeed;
  p.vy = 0.55 + fxRandom() * 0.5;
  p.vz = _back.z * backSpeed + _side.z * sideSpeed;

  p.maxLife = 0.75 + fxRandom() * 0.6;
  p.life = p.maxLife;
  p.size0 = Math.max(0.08, Number(config.size) || 0.22) * (0.85 + fxRandom() * 0.3);
  p.size = p.size0;
  p.opacity0 = 0.46 + fxRandom() * 0.14;
  p.opacity = p.opacity0;
  setParticleColor(p, Number(config.colorHex) || TRAFFIC_SMOKE_COLOR);
}

/** Отпустить все частицы конкретной машины: машина ушла в пул или родилась заново. */
export function releaseTrafficExhaust(car: TrafficCar): void {
  for (const p of particles) {
    if (p.active && p.car === car) deactivate(p);
  }
}

function updateParticle(p: ExhaustParticle, dt: number): boolean {
  if (!p.active) {
    p.size = 0;
    p.opacity = 0;
    return false;
  }
  p.life -= dt;
  if (p.life <= 0) {
    deactivate(p);
    return false;
  }
  const age = 1 - p.life / p.maxLife;
  const damp = 1 - Math.min(0.8, dt * 0.55);
  p.vx *= damp;
  p.vy = p.vy * damp + 0.16 * dt;
  p.vz *= damp;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.z += p.vz * dt;
  p.size = p.size0 * (1 + age * P.growthPerLife);
  p.opacity = p.opacity0 * (1 - age) ** P.fadePower;
  return true;
}

function writeAttributes(): number {
  if (!geometry || !points) return 0;
  const posAttr = geometry.attributes.position as THREE.BufferAttribute;
  const pos = posAttr.array as Float32Array;
  let live = 0;
  for (const p of particles) {
    const i = p.index;
    if (p.active) {
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
      sizes[i] = p.size;
      opacities[i] = p.opacity;
      colors[i * 3] = p.cr;
      colors[i * 3 + 1] = p.cg;
      colors[i * 3 + 2] = p.cb;
      live++;
    } else {
      sizes[i] = 0;
      opacities[i] = 0;
    }
  }
  if (live === 0 && !hadLive) {
    points.visible = false;
    return 0;
  }
  hadLive = live > 0;
  posAttr.needsUpdate = true;
  geometry.attributes.aSize.needsUpdate = true;
  geometry.attributes.aOpacity.needsUpdate = true;
  geometry.attributes.aColor.needsUpdate = true;
  points.visible = hadLive;
  return live;
}

/** До следующего клуба из трубы игрока, с. */
let playerSmokeTimer = 0;

/** Дым: обновление пула и рождение новых частиц в существующем кадре. */
export function updateTrafficExhaust(dt: number, _now?: number): void {
  ensureSystem();
  if (!points) return;

  const renderer = G.renderer;
  const camera = G.camera;
  if (renderer && camera && trafficExhaust) {
    const h = renderer.domElement.height || 1;
    const fov = Math.max(1, camera.fov || 70);
    trafficExhaust.pixelScaleUniform.value = h / (2 * Math.tan((fov * Math.PI) / 360));
  }

  const trafficEnabled = !G.graphics || G.graphics.trafficExhaust !== false;
  if (!trafficEnabled) {
    for (const p of particles) if (p.active && p.car) deactivate(p);
  }

  for (const p of particles) updateParticle(p, dt);

  const canSpawn = !!(G.started && !G.ended && !G.paused && !G.uiModal);
  if (trafficEnabled && canSpawn && G.trafficPool) {
    const focus = getRenderFocus();
    for (const car of G.trafficPool) {
      if (!car.active || !car.smokes) continue;
      const timer = (car.smokeTimer || 0) - dt;
      car.smokeTimer = timer;
      if (car.speedKmh < P.minSpeedKmh) {
        if (car.smokeTimer < 0.08) car.smokeTimer = 0.08;
        continue;
      }
      if (timer > 0) continue;
      car.smokeTimer = P.spawnMinS + fxRandom() * (P.spawnMaxS - P.spawnMinS);
      const pos = car.model.root.position;
      if (Math.hypot(pos.x - focus.x, pos.z - focus.z) > P.nearPlayerM) continue;
      spawnOne(car);
    }
  }

  // Дым игрока: активен только при выбранном «спортивном» выхлопе.
  if (canSpawn && playerSmoke) {
    playerSmokeTimer = G.speed > 1.5 ? playerSmokeTimer - dt : 0;
    if (playerSmokeTimer < 0) {
      playerSmokeTimer = playerSmoke.interval;
      spawnPlayerSmoke(playerSmoke);
    }
  }

  writeAttributes();
}

/** Инициализация при старте трафика: один пул и один материал на всю сцену. */
export function initTrafficExhaust(): void {
  ensureSystem();
}

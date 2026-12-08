/* =========================================================================
 * ТРАФИК: ДЫМ ИЗ ВЫХЛОПА
 * -------------------------------------------------------------------------
 * Один общий пул частиц на сцену (THREE.Points, один ShaderMaterial).
 * Текстура мягкого круга процедурная, создаётся один раз. Флаг `smokes`
 * бросается при рождении машины, поэтому в течение жизни он не мигает.
 * Частицы обновляются в общем кадре `G.updateTrafficExhaust` после трафика.
 * ========================================================================= */
import * as THREE from 'three';
import { EXHAUST_PARAMS } from '../engine/traffic/exhaust.js';
import { G } from '../state.js';

const P = EXHAUST_PARAMS;
const MAX = P.maxParticles;

let points = null;
let geometry = null;
let material = null;
const sizes = new Float32Array(MAX);
const opacities = new Float32Array(MAX);
const particles = [];
let cursor = 0;

const _local = new THREE.Vector3();
const _world = new THREE.Vector3();
const _back = new THREE.Vector3();
const _side = new THREE.Vector3();

function makeSmokeTexture() {
  return G.createCanvasTexture(64, 64, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
    gradient.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }, 1, 1, false);
}

function ensureSystem() {
  if (points || !G.scene) return;

  geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(MAX * 3);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aOpacity', new THREE.BufferAttribute(opacities, 1).setUsage(THREE.DynamicDrawUsage));

  const uPixelScale = { value: 800 };
  material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: makeSmokeTexture() },
      uColor: { value: new THREE.Color(0x34383c) },
      uPixelScale,
    },
    vertexShader: `
      attribute float aSize;
      attribute float aOpacity;
      uniform float uPixelScale;
      varying float vOpacity;
      void main() {
        vOpacity = aOpacity;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uPixelScale / max(0.5, -mv.z), 0.0, 96.0);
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

  points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 2;
  points.visible = false;
  G.scene.add(points);
  G.trafficExhaust = { points, particles, pixelScaleUniform: uPixelScale };

  for (let i = 0; i < MAX; i++) {
    particles.push({
      index: i,
      active: false,
      car: null,
      x: 0, y: 0, z: 0,
      vx: 0, vy: 0, vz: 0,
      life: 0,
      maxLife: 1,
      size: 0,
      size0: 0,
      opacity: 0,
      opacity0: 0,
    });
  }
}

/** Свободная частица или самая старая, если пул заполнен. */
function claimParticle() {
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

function deactivate(p) {
  p.active = false;
  p.car = null;
  p.size = 0;
  p.opacity = 0;
}

function spawnOne(car) {
  const model = car.model;
  const roots = model.exhaust;
  if (!roots || !roots.length) return;
  const root = model.root;
  const local = roots.length === 1 ? roots[0] : roots[(Math.random() * roots.length) | 0];
  _local.copy(local);
  _world.copy(_local).applyQuaternion(root.quaternion).add(root.position);

  const p = claimParticle();
  p.active = true;
  p.car = car;
  p.x = _world.x + (Math.random() - 0.5) * 0.08;
  p.y = _world.y + (Math.random() - 0.5) * 0.08;
  p.z = _world.z + (Math.random() - 0.5) * 0.08;

  // Назад — локальная +Z модели, вбок — её локальная +X.
  _back.set(0, 0, 1).applyQuaternion(root.quaternion);
  _side.set(1, 0, 0).applyQuaternion(root.quaternion);
  const backSpeed = P.backSpeedMinMps + Math.random() * (P.backSpeedMaxMps - P.backSpeedMinMps);
  const sideSpeed = (Math.random() - 0.5) * P.sideSpeedMps;
  p.vx = _back.x * backSpeed + _side.x * sideSpeed;
  p.vy = P.upSpeedMinMps + Math.random() * (P.upSpeedMaxMps - P.upSpeedMinMps);
  p.vz = _back.z * backSpeed + _side.z * sideSpeed;

  p.maxLife = P.lifeMinS + Math.random() * (P.lifeMaxS - P.lifeMinS);
  p.life = p.maxLife;
  p.size0 = P.startSizeMinM + Math.random() * (P.startSizeMaxM - P.startSizeMinM);
  p.size = p.size0;
  p.opacity0 = P.startOpacityMin + Math.random() * (P.startOpacityMax - P.startOpacityMin);
  p.opacity = p.opacity0;
}

/** Отпустить все частицы конкретной машины: машина ушла в пул или родилась заново. */
export function releaseTrafficExhaust(car) {
  for (const p of particles) {
    if (p.active && p.car === car) deactivate(p);
  }
}

function updateParticle(p, dt) {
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
  p.opacity = p.opacity0 * Math.pow(1 - age, P.fadePower);
  return true;
}

function writeAttributes() {
  const pos = geometry.attributes.position.array;
  let live = 0;
  for (const p of particles) {
    const i = p.index;
    if (p.active) {
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
      sizes[i] = p.size;
      opacities[i] = p.opacity;
      live++;
    } else {
      sizes[i] = 0;
      opacities[i] = 0;
    }
  }
  geometry.attributes.position.needsUpdate = true;
  geometry.attributes.aSize.needsUpdate = true;
  geometry.attributes.aOpacity.needsUpdate = true;
  points.visible = live > 0;
  return live;
}

/** Дым: обновление пула и рождение новых частиц в существующем кадре. */
export function updateTrafficExhaust(dt, _now) {
  ensureSystem();
  if (!points) return;

  const renderer = G.renderer;
  const camera = G.camera;
  if (renderer && camera && G.trafficExhaust) {
    const h = renderer.domElement.height || 1;
    const fov = Math.max(1, camera.fov || 70);
    G.trafficExhaust.pixelScaleUniform.value = h / (2 * Math.tan((fov * Math.PI) / 360));
  }

  const enabled = !G.graphics || G.graphics.trafficExhaust !== false;
  if (!enabled) {
    for (const p of particles) if (p.active) deactivate(p);
    writeAttributes();
    return;
  }

  for (const p of particles) updateParticle(p, dt);

  const canSpawn = !!(G.started && !G.ended && !G.paused && !G.uiModal);
  if (canSpawn && G.trafficPool) {
    const player = G.bikeRoot ? G.bikeRoot.position : (G.camera ? G.camera.position : null);
    for (const car of G.trafficPool) {
      if (!car.active || !car.smokes) continue;
      const timer = (car.smokeTimer || 0) - dt;
      car.smokeTimer = timer;
      if (car.speedKmh < P.minSpeedKmh) {
        if (car.smokeTimer < 0.08) car.smokeTimer = 0.08;
        continue;
      }
      if (timer > 0) continue;
      car.smokeTimer = P.spawnMinS + Math.random() * (P.spawnMaxS - P.spawnMinS);
      if (player) {
        const pos = car.model.root.position;
        if (Math.hypot(pos.x - player.x, pos.z - player.z) > P.nearPlayerM) continue;
      }
      spawnOne(car);
    }
  }

  writeAttributes();
}

/** Инициализация при старте трафика: один пул и один материал на всю сцену. */
export function initTrafficExhaust() {
  ensureSystem();
  G.updateTrafficExhaust = updateTrafficExhaust;
  G.releaseTrafficExhaust = releaseTrafficExhaust;
}

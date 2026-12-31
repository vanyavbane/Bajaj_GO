/**
 * Световые пятна фар трафика на дороге.
 * Один аддитивный InstancedMesh вместо реальных THREE.SpotLight:
 * 0 дополнительных источников света в PBR-шейдерах и 1 вызов отрисовки на весь поток.
 */
import * as THREE from 'three';
import { smoothstep } from '../engine/math.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import type { TrafficCar } from '../game-state.d.ts';
import { createCanvasTexture } from '../render/canvasTexture.js';
import { getRenderFocus } from '../render/focus.js';
import { loadLevel } from '../render/graphicsState.js';
import { playerInTunnel } from '../roads/roof.js';
import { sunBody } from '../environment/sky.js';
import { G } from '../state.js';
import { weather } from '../environment/weather.js';

const MAX_LIT_VEHICLES = 8;
const MAX_DISTANCE = 135;
const MAX_DISTANCE_SQ = MAX_DISTANCE * MAX_DISTANCE;
const BEAM_LENGTH = 26;
const BEAM_WIDTH_CAR = 4.6;
const BEAM_WIDTH_MOTO = 2.6;
const BEAM_COLOR = new THREE.Color(0xfff1cc);

interface HeadlightSlot {
  car: TrafficCar | null;
  distanceSq: number;
}

const slots: HeadlightSlot[] = Array.from({ length: MAX_LIT_VEHICLES }, () => ({
  car: null,
  distanceSq: Number.POSITIVE_INFINITY,
}));

let beamMesh: THREE.InstancedMesh | null = null;
let beamMat: THREE.MeshBasicMaterial | null = null;
const _pos = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _color = new THREE.Color();

function makeBeamTexture(): THREE.CanvasTexture {
  return createCanvasTexture(
    128,
    256,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      // Два мягких пересекающихся пучка (левая/правая фара), затухающие вперёд и по краям.
      for (const cx of [w * 0.36, w * 0.64]) {
        ctx.save();
        ctx.translate(cx, h * 0.94);
        ctx.scale(0.55, 1.0);
        const grad = ctx.createRadialGradient(0, 0, 2, 0, -h * 0.38, h * 0.88);
        grad.addColorStop(0, 'rgba(255, 248, 224, 0.72)');
        grad.addColorStop(0.25, 'rgba(255, 242, 206, 0.34)');
        grad.addColorStop(0.65, 'rgba(255, 236, 190, 0.09)');
        grad.addColorStop(1, 'rgba(255, 230, 180, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(-w, -h * 1.1, w * 2, h * 1.2);
        ctx.restore();
      }
      // Мягкая маска по бокам и переднему краю, чтобы не было жёстких границ квада.
      ctx.globalCompositeOperation = 'destination-in';
      const edge = ctx.createLinearGradient(0, 0, 0, h);
      edge.addColorStop(0, 'rgba(255,255,255,0)');
      edge.addColorStop(0.22, 'rgba(255,255,255,0.85)');
      edge.addColorStop(0.92, 'rgba(255,255,255,1)');
      edge.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, w, h);
    },
    1,
    1,
    false
  );
}

/** Вызывается один раз при сборке пула трафика до warmAll(): один InstancedMesh и 0 источников света. */
export function initTrafficHeadlights(): void {
  if (beamMesh || !G.scene) return;
  const geo = new THREE.PlaneGeometry(1, 1);
  // Лежит на дороге (XZ), локальный -Z направлен вперёд от машины, центр смещён на половину длины пучка.
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -0.5);

  beamMat = new THREE.MeshBasicMaterial({
    map: makeBeamTexture(),
    color: 0xffffff,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });

  beamMesh = new THREE.InstancedMesh(geo, beamMat, MAX_LIT_VEHICLES);
  beamMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  beamMesh.frustumCulled = false;
  beamMesh.renderOrder = 1;
  beamMesh.count = 0;
  beamMesh.visible = false;
  // Инициализируем instanceColor один раз до warmAll(), чтобы шейдер сразу скомпилировался с USE_INSTANCING_COLOR.
  for (let i = 0; i < MAX_LIT_VEHICLES; i++) beamMesh.setColorAt(i, BEAM_COLOR);
  if (beamMesh.instanceColor) beamMesh.instanceColor.needsUpdate = true;
  G.scene.add(beamMesh);
}

/** Вызывается после расстановки трафика. Рисует световые пятна только ближайшим машинам ночью/в тоннеле. */
export function updateTrafficHeadlights(): void {
  if (!beamMesh || !beamMat) return;
  const night = playerInTunnel ? 1 : 1 - smoothstep(20, 100, sunBody.position.y);
  if (night < 0.08) {
    beamMesh.count = 0;
    beamMesh.visible = false;
    return;
  }

  let budget = G.graphics.preset === 'low' ? 3 : G.graphics.preset === 'medium' ? 5 : MAX_LIT_VEHICLES;
  if (loadLevel <= 0) budget = Math.min(budget, 2);
  else if (loadLevel < 1) budget = Math.min(budget, 4);

  for (let i = 0; i < MAX_LIT_VEHICLES; i++) {
    slots[i].car = null;
    slots[i].distanceSq = Number.POSITIVE_INFINITY;
  }

  const focus = getRenderFocus();
  const pool = G.trafficPool;
  for (let i = 0; i < pool.length; i++) {
    const car = pool[i];
    const root = car.model.root;
    if (
      !car.active ||
      !root.visible ||
      car.motoCrash ||
      car.scooterCrash ||
      car.rampAir ||
      isKnockedOver(car.oncoming)
    ) {
      continue;
    }

    const dx = root.position.x - focus.x;
    const dz = root.position.z - focus.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > MAX_DISTANCE_SQ || d2 >= slots[MAX_LIT_VEHICLES - 1].distanceSq) continue;

    let index = MAX_LIT_VEHICLES - 1;
    while (index > 0 && d2 < slots[index - 1].distanceSq) {
      slots[index].car = slots[index - 1].car;
      slots[index].distanceSq = slots[index - 1].distanceSq;
      index--;
    }
    slots[index].car = car;
    slots[index].distanceSq = d2;
  }

  const wetBoost = 1 + weather.wet * 0.25;
  beamMat.opacity = Math.min(0.62, (playerInTunnel ? 0.52 : 0.44 * night) * wetBoost);

  let drawn = 0;
  for (let i = 0; i < budget; i++) {
    const slot = slots[i];
    const car = slot.car;
    if (!car) continue;

    const distance = Math.sqrt(slot.distanceSq);
    const fade = 1 - smoothstep(82, MAX_DISTANCE, distance);
    if (fade <= 0.02) continue;

    const root = car.model.root;
    const twoWheel = car.model.type === 'moto' || car.model.type === 'scooter';
    const frontOffset = Math.max(0.4, car.model.halfLength * 0.85);
    _forward.set(0, 0, -1).applyQuaternion(root.quaternion);
    _pos.set(
      root.position.x + _forward.x * frontOffset,
      root.position.y + 0.07,
      root.position.z + _forward.z * frontOffset
    );
    const width = twoWheel ? BEAM_WIDTH_MOTO : Math.max(BEAM_WIDTH_CAR, car.model.halfWidth * 3.8);
    const length = twoWheel ? BEAM_LENGTH * 0.72 : BEAM_LENGTH;
    _scale.set(width, 1, length);
    _mat.compose(_pos, root.quaternion, _scale);
    beamMesh.setMatrixAt(drawn, _mat);

    const strength = fade * (twoWheel ? 0.78 : 1.0);
    _color.copy(BEAM_COLOR).multiplyScalar(strength);
    beamMesh.setColorAt(drawn, _color);
    drawn++;
  }

  beamMesh.count = drawn;
  beamMesh.visible = drawn > 0;
  if (drawn > 0) {
    beamMesh.instanceMatrix.needsUpdate = true;
    if (beamMesh.instanceColor) beamMesh.instanceColor.needsUpdate = true;
  }
}

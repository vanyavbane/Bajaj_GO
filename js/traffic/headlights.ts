/**
 * Дешёвое освещение дороги фарами трафика.
 * Один общий InstancedMesh с мягкой текстурой вместо SpotLight на каждую машину.
 */
import * as THREE from 'three';
import { smoothstep } from '../engine/math.js';
import type { TrafficCar } from '../game-state.d.ts';
import { loadLevel } from '../render/graphicsState.js';
import { getRenderFocus } from '../render/focus.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import { G } from '../state.js';
import { sunBody } from '../sky.js';
import { playerInTunnel } from '../roads/roof.js';

const MAX_INSTANCES = 6;
const MAX_DISTANCE = 135;
const CAR_BEAM_LENGTH = 62;
const MOTO_BEAM_LENGTH = 48;

const selected: Array<TrafficCar | null> = Array.from({ length: MAX_INSTANCES }, () => null);
const distances = new Float64Array(MAX_INSTANCES);
const up = new THREE.Vector3(0, 1, 0);
const dummy = new THREE.Object3D();
const tint = new THREE.Color();

let beams: THREE.InstancedMesh | null = null;
let beamMaterial: THREE.MeshBasicMaterial | null = null;

function makeBeamTexture(): THREE.DataTexture {
  const width = 64;
  const height = 128;
  const pixels = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    // Свет начинается у фар, быстро набирает ширину и мягко сходит на нет вдали.
    const longitudinal = smoothstep(0.0, 0.045, v) * (1 - smoothstep(0.88, 1, v));
    const spread = 0.14 + 0.86 * smoothstep(0.0, 0.78, v);
    for (let x = 0; x < width; x++) {
      const u = Math.abs((x / (width - 1)) * 2 - 1);
      const lateral = 1 - smoothstep(spread * 0.76, spread, u);
      const center = 0.76 + 0.24 * (1 - smoothstep(0, 0.78, u));
      const alpha = Math.round(255 * longitudinal * lateral * center * 0.96);
      const i = (y * width + x) * 4;
      pixels[i] = 255;
      pixels[i + 1] = 255;
      pixels[i + 2] = 255;
      pixels[i + 3] = alpha;
    }
  }

  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** Вызывается один раз при сборке пула трафика; один материал и один draw call. */
export function initTrafficHeadlights(): void {
  if (beams) return;

  const geometry = new THREE.PlaneGeometry(1, 1);
  // После поворота исходная ось Y становится локальной Z; нормаль плоскости остаётся Y.
  geometry.rotateX(-Math.PI / 2);
  beamMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe8c8,
    map: makeBeamTexture(),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  beams = new THREE.InstancedMesh(geometry, beamMaterial, MAX_INSTANCES);
  beams.name = 'TrafficRoadHeadlightPool';
  beams.count = 0;
  beams.frustumCulled = false;
  beams.castShadow = false;
  beams.receiveShadow = false;
  beams.renderOrder = 1;
  G.scene.add(beams);
}

/** Вызывать после расстановки трафика в кадре. Выбирает только ближайшие видимые машины. */
export function updateTrafficHeadlights(): void {
  if (!beams || !beamMaterial) return;

  const night = playerInTunnel ? 1 : 1 - smoothstep(20, 100, sunBody.position.y);
  if (night < 0.08) {
    beams.visible = false;
    beams.count = 0;
    beamMaterial.opacity = 0;
    return;
  }

  let budget = G.graphics.preset === 'low' ? 2 : G.graphics.preset === 'medium' ? 4 : MAX_INSTANCES;
  if (loadLevel <= 0) budget = Math.min(budget, 2);
  else if (loadLevel < 1) budget = Math.min(budget, 3);

  for (let i = 0; i < MAX_INSTANCES; i++) {
    selected[i] = null;
    distances[i] = Number.POSITIVE_INFINITY;
  }

  const focus = getRenderFocus();
  const maxDistanceSq = MAX_DISTANCE * MAX_DISTANCE;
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
    if (d2 > maxDistanceSq || d2 >= distances[MAX_INSTANCES - 1]) continue;

    let slot = MAX_INSTANCES - 1;
    while (slot > 0 && d2 < distances[slot - 1]) {
      distances[slot] = distances[slot - 1];
      selected[slot] = selected[slot - 1];
      slot--;
    }
    distances[slot] = d2;
    selected[slot] = car;
  }

  let count = 0;
  for (let i = 0; i < budget; i++) {
    const car = selected[i];
    if (!car) break;

    const root = car.model.root;
    const distance = Math.sqrt(distances[i]);
    const distanceFade = 1 - smoothstep(75, MAX_DISTANCE, distance);
    if (distanceFade <= 0.01) continue;

    up.set(0, 1, 0).applyQuaternion(root.quaternion).normalize();

    const twoWheel = car.model.type === 'moto' || car.model.type === 'scooter';
    // Ширина пучка лишь немного больше габарита машины (примерно +16%).
    // Дальность остаётся большой: сужаем только поперечный размер, не длину.
    const width = Math.max(twoWheel ? 1.0 : 2.1, Math.min(twoWheel ? 1.8 : 4.0, car.model.halfWidth * 2.32));
    const length = twoWheel ? MOTO_BEAM_LENGTH : CAR_BEAM_LENGTH;

    // Центр проекции берём с поверхности именно этой дороги, а не продолжаем
    // мировую плоскость от кузова: на горных уклонах это не даёт ей зависать.
    const road = G.roads.net.get(car.roadId);
    const direction = Math.cos(car.heading) < 0 ? -1 : 1;
    const centerS = THREE.MathUtils.clamp(
      car.roadS + direction * (car.model.halfLength + length * 0.5 + 0.12),
      road.from + 0.5,
      road.to - 0.5
    );
    const anchor = road.embed(centerS, car.lateralOffset);
    dummy.position.set(anchor.x, anchor.y, anchor.z).addScaledVector(up, 0.055);
    dummy.quaternion.copy(root.quaternion);
    // PlaneGeometry после rotateX лежит в XZ: ширина — X, длина — Z.
    dummy.scale.set(width, 1, length);
    dummy.updateMatrix();

    beams.setMatrixAt(count, dummy.matrix);
    tint.setScalar(distanceFade);
    beams.setColorAt(count, tint);
    count++;
  }

  beams.count = count;
  beams.visible = count > 0;
  beams.instanceMatrix.needsUpdate = count > 0;
  if (beams.instanceColor) beams.instanceColor.needsUpdate = count > 0;
  beamMaterial.opacity = 0.52 * night;
}

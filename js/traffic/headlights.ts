/**
 * Освещение дороги фарами трафика.
 * Использует настоящие THREE.SpotLight, как фары мотоцикла игрока.
 * Объёмные декоративные лучи и плоские InstancedMesh-пятна трафика не используются.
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

const MAX_LIT_VEHICLES = 3;
const MAX_DISTANCE = 120;
const LIGHT_DISTANCE = 92;
const BEAM_DAY = 0.7;
const BEAM_NIGHT = 4.8;
const BEAM_TUNNEL = 5.2;
const BEAM_SCALE = 6;
const LIGHT_COLOR = 0xfff6d6;

interface HeadlightSlot {
  car: TrafficCar | null;
  distanceSq: number;
  lights: [THREE.SpotLight, THREE.SpotLight];
  localPositions: [THREE.Vector3, THREE.Vector3];
  localTargets: [THREE.Vector3, THREE.Vector3];
}

const slots: HeadlightSlot[] = Array.from({ length: MAX_LIT_VEHICLES }, () => ({
  car: null,
  distanceSq: Number.POSITIVE_INFINITY,
  lights: [0, 1].map(() => {
    const light = new THREE.SpotLight(LIGHT_COLOR, 0, LIGHT_DISTANCE, Math.PI / 5, 0.62, 1.35);
    light.castShadow = false;
    light.visible = true;
    return light;
  }) as [THREE.SpotLight, THREE.SpotLight],
  localPositions: [new THREE.Vector3(), new THREE.Vector3()],
  localTargets: [new THREE.Vector3(), new THREE.Vector3()],
}));

const focus = new THREE.Vector3();

function clearLights(): void {
  for (const slot of slots) {
    slot.car = null;
    slot.distanceSq = Number.POSITIVE_INFINITY;
    slot.lights[0].intensity = 0;
    slot.lights[1].intensity = 0;
  }
}

/** Вызывается один раз при сборке пула трафика. Число SpotLight постоянно — без смены вариантов шейдера в заезде. */
export function initTrafficHeadlights(): void {
  for (const slot of slots) {
    for (const light of slot.lights) {
      G.scene.add(light);
      G.scene.add(light.target);
    }
  }
}

/** Вызывается после расстановки трафика. Освещает только ближайшие машины. */
export function updateTrafficHeadlights(): void {
  const night = playerInTunnel ? 1 : 1 - smoothstep(20, 100, sunBody.position.y);
  if (night < 0.08) {
    clearLights();
    return;
  }

  let budget = G.graphics.preset === 'low' ? 1 : G.graphics.preset === 'medium' ? 2 : MAX_LIT_VEHICLES;
  if (loadLevel <= 0) budget = 1;
  else if (loadLevel < 1) budget = Math.min(budget, 2);

  clearLights();
  getRenderFocus();
  focus.set(G.bikeRoot.position.x, G.bikeRoot.position.y, G.bikeRoot.position.z);
  const maxDistanceSq = MAX_DISTANCE * MAX_DISTANCE;

  // Вставка в три ближайших слота без сортировки всего пула и без покадровых аллокаций.
  for (let i = 0; i < G.trafficPool.length; i++) {
    const car = G.trafficPool[i];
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
    if (d2 > maxDistanceSq || d2 >= slots[MAX_LIT_VEHICLES - 1].distanceSq) continue;

    let index = MAX_LIT_VEHICLES - 1;
    while (index > 0 && d2 < slots[index - 1].distanceSq) {
      slots[index].car = slots[index - 1].car;
      slots[index].distanceSq = slots[index - 1].distanceSq;
      index--;
    }
    slots[index].car = car;
    slots[index].distanceSq = d2;
  }

  const beam = playerInTunnel ? BEAM_TUNNEL : BEAM_DAY + (BEAM_NIGHT - BEAM_DAY) * night;

  for (let i = 0; i < budget; i++) {
    const slot = slots[i];
    const car = slot.car;
    if (!car) continue;

    const root = car.model.root;
    const distance = Math.sqrt(slot.distanceSq);
    const distanceFade = 1 - smoothstep(72, MAX_DISTANCE, distance);
    if (distanceFade <= 0.01) continue;

    root.updateWorldMatrix(true, false);
    const twoWheel = car.model.type === 'moto' || car.model.type === 'scooter';
    const halfWidth = car.model.halfWidth;
    const halfLength = car.model.halfLength;
    const frontZ = -Math.max(0.35, halfLength * 0.82);
    const height = Math.max(0.58, Math.min(car.model.roofHeight * 0.72, 1.05));
    const spread = twoWheel ? 0 : Math.max(0.18, Math.min(halfWidth * 0.62, 1.15));
    const perLight = beam * BEAM_SCALE * distanceFade * (twoWheel ? 0.9 : 0.55);

    for (let side = 0; side < 2; side++) {
      const light = slot.lights[side];
      const active = !twoWheel || side === 0;
      const x = twoWheel ? 0 : side === 0 ? -spread : spread;
      const localPosition = slot.localPositions[side].set(x, height, frontZ);
      const localTarget = slot.localTargets[side].set(x * 1.35, 0.12, frontZ - 36);

      // Свет и цель переводятся из локальных координат кузова в мир:
      // прожектор поворачивается вместе с машиной, а не вдоль касательной дороги.
      light.position.copy(root.localToWorld(localPosition));
      light.target.position.copy(root.localToWorld(localTarget));
      light.intensity = active ? perLight : 0;
      light.distance = LIGHT_DISTANCE;
      light.color.setHex(LIGHT_COLOR);
    }
  }
}

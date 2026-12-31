/**
 * Фары трафика — настоящие THREE.SpotLight, настроенные под ширину полосы и рельеф дороги.
 *
 * 1 SpotLight на машину (2/3/4 слота для Low/Medium/High+, бюджет синхронизируется
 * в applyGraphics() до warmAll() без пересборки шейдеров в заезде).
 *
 * Ключевые инварианты:
 * - Источник вынесен строго перед передним бампером (`-halfLength - 0.14`) на высоте фар.
 * - Цель ведётся по реальному полотну дороги впереди машины (`road.embed`), поэтому луч
 *   не уходит вбок на поворотах и не проваливается под асфальт на подъёмах/спусках.
 * - В слоты попадают только машины на текущем маршруте и на одном уровне высоты с игроком
 *   впереди камеры — машины под эстакадой/на поперечном шоссе B не просвечивают сквозь полотно.
 */
import * as THREE from 'three';
import { smoothstep } from '../engine/math.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import { sunBody } from '../environment/sky.js';
import { weather } from '../environment/weather.js';
import type { TrafficCar } from '../game-state.d.ts';
import { getRenderFocus } from '../render/focus.js';
import { loadLevel } from '../render/graphicsState.js';
import { playerInTunnel } from '../roads/roof.js';
import { G } from '../state.js';

const MAX_LIT_VEHICLES = 4;
const MAX_DISTANCE = 115;
const MAX_DISTANCE_SQ = MAX_DISTANCE * MAX_DISTANCE;
const MAX_ELEVATION_DIFF = 3.5;
const LIGHT_DISTANCE = 62;
const LIGHT_ANGLE = 0.44;
const LIGHT_PENUMBRA = 0.62;
const LIGHT_DECAY = 1.35;
const AIM_DISTANCE = 18;
const BEAM_DAY = 0.7;
const BEAM_NIGHT = 4.8;
const BEAM_TUNNEL = 5.2;
const BEAM_SCALE = 6;
const LIGHT_COLOR = 0xfff6d6;

interface HeadlightSlot {
  car: TrafficCar | null;
  score: number;
  distanceSq: number;
  light: THREE.SpotLight;
}

const slots: HeadlightSlot[] = [];
let activeSlotLimit = MAX_LIT_VEHICLES;
let initialized = false;

const _pos = new THREE.Vector3();
const _target = new THREE.Vector3();

function clearSlots(): void {
  for (const slot of slots) {
    slot.car = null;
    slot.score = Number.POSITIVE_INFINITY;
    slot.distanceSq = Number.POSITIVE_INFINITY;
    slot.light.intensity = 0;
  }
}

/** Синхронизирует число видимых SpotLight трафика по пресету до warmAll() / при смене настроек. */
export function syncTrafficHeadlightBudget(preset: string): void {
  const want = preset === 'low' ? 2 : preset === 'medium' ? 3 : MAX_LIT_VEHICLES;
  activeSlotLimit = want;
  for (let i = 0; i < slots.length; i++) {
    const enabled = i < want;
    slots[i]!.light.visible = enabled;
    if (!enabled) slots[i]!.light.intensity = 0;
  }
}

/** Вызывается один раз при сборке пула трафика до applyGraphics() и warmAll(). */
export function initTrafficHeadlights(): void {
  if (initialized || !G.scene) return;
  initialized = true;

  for (let i = 0; i < MAX_LIT_VEHICLES; i++) {
    const light = new THREE.SpotLight(LIGHT_COLOR, 0, LIGHT_DISTANCE, LIGHT_ANGLE, LIGHT_PENUMBRA, LIGHT_DECAY);
    light.castShadow = false;
    light.visible = i < activeSlotLimit;
    G.scene.add(light);
    G.scene.add(light.target);

    slots.push({
      car: null,
      score: Number.POSITIVE_INFINITY,
      distanceSq: Number.POSITIVE_INFINITY,
      light,
    });
  }
}

/** Точка прицела фары на реальном полотне впереди машины (по кривой и высоте дороги). */
function computeTarget(car: TrafficCar, frontZ: number, ignoreActive: boolean): void {
  const root = car.model.root;
  if (!ignoreActive && G.roads.net.has(car.roadId)) {
    const road = G.roads.net.get(car.roadId);
    const flow = Math.cos(car.heading) < 0 ? -1 : 1;
    const rawAimS = car.roadS + flow * (car.model.halfLength + AIM_DISTANCE);
    const aimS = Math.max(road.from, Math.min(road.to, rawAimS));
    if (Math.abs(aimS - car.roadS) >= car.model.halfLength + 6) {
      const lat = car.lateralOffset + car.oncoming.lateral + car.startle.lateral;
      const onRoad = road.embed(aimS, lat);
      _target.set(onRoad.x, onRoad.y + 0.05, onRoad.z);
      return;
    }
  }
  _target
    .set(0, 0.05, frontZ - AIM_DISTANCE)
    .applyQuaternion(root.quaternion)
    .add(root.position);
}

/** Вызывается после расстановки трафика (в заезде, меню и реплее). Освещает ближайшие машины впереди игрока. */
export function updateTrafficHeadlights(ignoreActive = false): void {
  if (!initialized) return;
  const night = playerInTunnel ? 1 : 1 - smoothstep(20, 100, sunBody.position.y);
  if (night < 0.08) {
    clearSlots();
    return;
  }

  let budget = Math.min(activeSlotLimit, slots.length);
  if (loadLevel <= 0) budget = Math.min(budget, 2);
  else if (loadLevel < 1) budget = Math.min(budget, 3);
  if (budget <= 0) {
    clearSlots();
    return;
  }

  clearSlots();
  const focus = getRenderFocus();
  const fx = focus.fx || 0;
  const fz = focus.fz || -1;
  const pool = G.trafficPool;

  // Отбираем ближайшие машины впереди игрока на его маршруте и уровне высоты.
  for (let i = 0; i < pool.length; i++) {
    const car = pool[i]!;
    const root = car.model.root;
    if (
      (!ignoreActive && (!car.active || car.s == null)) ||
      !root.visible ||
      (!ignoreActive && (car.motoCrash || car.scooterCrash || car.rampAir || isKnockedOver(car.oncoming)))
    ) {
      continue;
    }

    if (Math.abs(root.position.y - focus.y) > MAX_ELEVATION_DIFF) continue;

    const dx = root.position.x - focus.x;
    const dz = root.position.z - focus.z;
    const along = dx * fx + dz * fz;
    // Пропускаем машины, уже уехавшие за спину игрока (их световое пятно позади камеры).
    if (along < -4) continue;

    const d2 = dx * dx + dz * dz;
    if (d2 > MAX_DISTANCE_SQ) continue;

    const score = d2;
    if (score >= slots[budget - 1]!.score) continue;

    let index = budget - 1;
    while (index > 0 && score < slots[index - 1]!.score) {
      slots[index]!.car = slots[index - 1]!.car;
      slots[index]!.score = slots[index - 1]!.score;
      slots[index]!.distanceSq = slots[index - 1]!.distanceSq;
      index--;
    }
    slots[index]!.car = car;
    slots[index]!.score = score;
    slots[index]!.distanceSq = d2;
  }

  const wet = Math.min(1, Math.max(0, weather.wet));
  const beam = playerInTunnel ? BEAM_TUNNEL : BEAM_DAY + (BEAM_NIGHT - BEAM_DAY) * night;
  const wetBoost = 1 + 0.45 * wet * night;

  for (let i = 0; i < budget; i++) {
    const slot = slots[i]!;
    const car = slot.car;
    if (!car) continue;

    const root = car.model.root;
    const distance = Math.sqrt(slot.distanceSq);
    const fade = 1 - smoothstep(78, MAX_DISTANCE, distance);
    if (fade <= 0.01) continue;

    const twoWheel = car.model.type === 'moto' || car.model.type === 'scooter';
    const frontZ = -car.model.halfLength - 0.14;
    const height = twoWheel ? 0.82 : Math.max(0.64, Math.min(car.model.roofHeight * 0.44, 0.94));

    _pos.set(0, height, frontZ).applyQuaternion(root.quaternion).add(root.position);
    computeTarget(car, frontZ, ignoreActive);

    const light = slot.light;
    light.position.copy(_pos);
    light.target.position.copy(_target);
    light.angle = LIGHT_ANGLE;
    light.penumbra = LIGHT_PENUMBRA;
    light.distance = LIGHT_DISTANCE;
    light.intensity = beam * wetBoost * BEAM_SCALE * fade * (twoWheel ? 1.2 : 1.85);
    light.updateMatrixWorld();
    light.target.updateMatrixWorld();
  }
}

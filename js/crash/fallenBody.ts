/** Упавшее тело и его модель: гонщик или байк, игрока и трафика. Шаг среди машин и поза модели. */
import * as THREE from 'three';
import {
  type BodySpec,
  createBody,
  type GroundContact,
  type RagdollBody,
  stepBody,
  type Vec3,
} from '../engine/ride/ragdoll.js';
import type { TrafficCar } from '../game-state.d.ts';
import { G } from '../state.js';
import { carBox } from '../traffic/carBox.js';

/** После стольких ударов машина проезжает над телом, а не толкает его перед собой до горизонта. */
const MAX_CAR_HITS = 3;

export interface FallenBody {
  body: RagdollBody;
  object: THREE.Object3D;
  /** Центр тела в координатах модели. */
  center: THREE.Vector3;
  /** Сколько раз каждая машина ударила тело. */
  hits: Map<TrafficCar, number>;
}

/** Тело отрывается от своей модели там, где она сейчас. `centerY` — высота центра тела в модели, м. */
export function dropBody(object: THREE.Object3D, centerY: number, spec: BodySpec, vel: Vec3, spin: Vec3): FallenBody {
  const center = new THREE.Vector3(0, centerY, 0);
  const pos = center.clone().applyQuaternion(object.quaternion).add(object.position);
  const { x, y, z, w } = object.quaternion;
  return { body: createBody(spec, pos, vel, spin, { x, y, z, w }), object, center, hits: new Map() };
}

/** Машины ближе `reachM`, которые ещё могут ударить тело. */
function carsNear({ body, hits }: FallenBody, reachM: number, skip: (car: TrafficCar) => boolean): TrafficCar[] {
  return G.trafficPool.filter((car) => {
    if (!car.active || !car.model.root.visible || skip(car) || (hits.get(car) ?? 0) >= MAX_CAR_HITS) return false;
    const p = car.model.root.position;
    return Math.abs(p.x - body.pos.x) < reachM && Math.abs(p.z - body.pos.z) < reachM;
  });
}

const _offset = new THREE.Vector3();

/** Шаг тела: полёт, машины, земля. Модель встаёт туда, куда улетело тело. */
export function stepFallen(
  fallen: FallenBody,
  dt: number,
  ground: GroundContact,
  reachM: number,
  skip: (car: TrafficCar) => boolean = () => false
): void {
  const { body, object, center, hits } = fallen;
  const cars = carsNear(fallen, reachM, skip);
  stepBody(body, dt, ground, cars.map(carBox));
  const hitter = cars[body.hitBy];
  if (hitter) hits.set(hitter, (hits.get(hitter) ?? 0) + 1);

  object.quaternion.set(body.quat.x, body.quat.y, body.quat.z, body.quat.w);
  _offset.copy(center).applyQuaternion(object.quaternion);
  object.position.set(body.pos.x - _offset.x, body.pos.y - _offset.y, body.pos.z - _offset.z);
}

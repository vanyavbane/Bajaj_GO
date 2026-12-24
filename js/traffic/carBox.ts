/** Машина трафика как коробка для физики тел и предметов: где стоит, куда смотрит, как быстро едет. */
import * as THREE from 'three';
import { worldMeters } from '../engine/ride/bike.js';
import type { CarBox } from '../engine/ride/ragdoll.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import type { TrafficCar } from '../game-state.d.ts';

const _forward = new THREE.Vector3();

export function carBox(car: TrafficCar): CarBox {
  const { root, halfLength, halfWidth, roofHeight } = car.model;
  _forward.set(0, 0, -1).applyQuaternion(root.quaternion);
  const flat = Math.hypot(_forward.x, _forward.z) || 1;
  const fx = _forward.x / flat;
  const fz = _forward.z / flat;
  // Кувыркаясь, кузов смотрит то вперёд, то назад: скорость по нему не узнать.
  const v = isKnockedOver(car.oncoming) ? 0 : worldMeters(car.speedKmh, 1);
  const { x, y, z } = root.position;
  return { x, y, z, fx, fz, halfLength, halfWidth, roofHeight, vx: fx * v, vz: fz * v };
}

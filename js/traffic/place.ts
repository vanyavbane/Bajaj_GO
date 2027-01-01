/** Поза машины трафика: место на дороге, поворот, крен, кувырок и виляние после удара. */
import * as THREE from 'three';
import { worldMeters } from '../engine/ride/bike.js';
import { crazyWobble } from '../engine/traffic/crazy.js';
import { isTrafficMoto, stepMotoLean } from '../engine/traffic/moto.js';
import { isTrafficScooter, SCOOTER_LEAN_RATE, SCOOTER_MAX_LEAN_RAD } from '../engine/traffic/scooter.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import type { TrafficCar } from '../game-state.d.ts';
import { placeOnNetwork } from '../road.js';
import { G } from '../state.js';
import { updateContactShadow } from '../render/sceneAccents.js';

/** Ставит модель на дорогу по состоянию машины. */
export function placeCar(car: TrafficCar, flow: 1 | -1, dt: number, nowMs = 0): void {
  const road = G.roads.net.get(car.roadId);
  const steer = flow * car.steerAngle;
  const scooter = isTrafficScooter(car.model.type);
  const knocked = isKnockedOver(car.oncoming);
  const leans = (isTrafficMoto(car.model.type) || scooter) && !knocked;
  if (leans) {
    const curvature = road.pose(car.roadS).curvature;
    car.motoLean = stepMotoLean(
      car.motoLean ?? 0,
      car.steerAngle,
      curvature,
      car.speedKmh,
      flow,
      dt,
      scooter ? SCOOTER_MAX_LEAN_RAD : undefined,
      scooter ? SCOOTER_LEAN_RATE : undefined
    );
  } else {
    car.motoLean = 0;
  }
  // Виляние после удара + нервное покачивание неадекватного водителя в полосе.
  const wobble =
    car.crazy && !knocked && !car.repairQueued
      ? crazyWobble(car.model.type, car.speedKmh, nowMs * 0.001, car.crazyPhase)
      : { offset: 0, rate: 0 };
  const totalLat = car.startle.lateral + wobble.offset;
  const totalDrift = car.startle.drift + wobble.rate;
  const swayYaw = totalDrift === 0 ? 0 : -flow * Math.atan2(totalDrift, Math.max(6, worldMeters(car.speedKmh, 1)));
  const swayRoll = flow * totalLat * (leans ? 0.5 : -0.12);
  placeOnNetwork(
    car.model.root,
    road,
    car.roadS,
    car.lateralOffset + car.oncoming.lateral + totalLat,
    car.oncoming.height + (car.rampHeight ?? 0),
    car.heading + car.laneYaw - steer * 0.45 + swayYaw,
    car.oncoming.pitch + (car.rampPitch ?? 0),
    car.oncoming.roll + (leans ? car.motoLean : 0) + swayRoll
  );
  car.model.root.visible = true;
  const shadow = car.model.root.getObjectByName('fake-contact-shadow');
  if (shadow instanceof THREE.Mesh) updateContactShadow(shadow, car.oncoming.height + (car.rampHeight ?? 0));
}

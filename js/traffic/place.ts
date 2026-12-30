/** Поза машины трафика: место на дороге, поворот, крен, кувырок и виляние после удара. */
import { worldMeters } from '../engine/ride/bike.js';
import { isTrafficMoto, stepMotoLean } from '../engine/traffic/moto.js';
import { isTrafficScooter, SCOOTER_LEAN_RATE, SCOOTER_MAX_LEAN_RAD } from '../engine/traffic/scooter.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import type { TrafficCar } from '../game-state.d.ts';
import { placeOnNetwork } from '../road.js';
import { G } from '../state.js';
import { weather } from '../weather.js';
import { spawnTrafficWaterSpray } from '../effects/rain.js';

/** Ставит модель на дорогу по состоянию машины. */
export function placeCar(car: TrafficCar, flow: 1 | -1, dt: number): void {
  const road = G.roads.net.get(car.roadId);
  const steer = flow * car.steerAngle;
  const scooter = isTrafficScooter(car.model.type);
  const leans = (isTrafficMoto(car.model.type) || scooter) && !isKnockedOver(car.oncoming);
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
  // Виляние после удара: нос смотрит вдоль пути, кузов кренится наружу, мотоцикл — внутрь.
  const { lateral, drift } = car.startle;
  const swayYaw = drift === 0 ? 0 : -flow * Math.atan2(drift, Math.max(6, worldMeters(car.speedKmh, 1)));
  const swayRoll = flow * lateral * (leans ? 0.5 : -0.12);
  placeOnNetwork(
    car.model.root,
    road,
    car.roadS,
    car.lateralOffset + car.oncoming.lateral + lateral,
    car.oncoming.height + (car.rampHeight ?? 0),
    car.heading + car.laneYaw - steer * 0.45 + swayYaw,
    car.oncoming.pitch + (car.rampPitch ?? 0),
    car.oncoming.roll + (leans ? car.motoLean : 0) + swayRoll
  );
  car.model.root.visible = true;
  spawnTrafficWaterSpray(car, weather.rain, dt);
}

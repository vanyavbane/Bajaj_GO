/** Машину выбило из потока: кувырок на обочину, где она остаётся лежать. */
import { ambulanceKnockOffset } from '../engine/traffic/ambulance.js';
import { beginKnockedTumble } from '../engine/traffic/oncoming.js';
import { createStartle } from '../engine/traffic/startle.js';
import type { TrafficCar } from '../game-state.d.ts';

export function knockAside(car: TrafficCar, shoulderLat: number): void {
  // Сдвиг виляния уходит в саму машину, иначе кузов прыгнет вбок.
  car.lateralOffset += car.startle.lateral;
  car.startle = createStartle();
  const { dir, distanceM } = ambulanceKnockOffset(car.lateralOffset, shoulderLat);
  beginKnockedTumble(car.oncoming, dir, distanceM);
  car.changingLane = false;
  car.targetLaneIdx = car.laneIdx;
  car.ambulanceYield = false;
  car.model.alertSprite.visible = false;
  for (const blinker of car.model.blinkers ?? []) blinker.visible = false;
}

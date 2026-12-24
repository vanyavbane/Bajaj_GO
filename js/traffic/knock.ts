/** Машину выбило из потока: кувырок на обочину, где она остаётся лежать. */

import { clamp } from '../engine/math.js';
import { worldMeters } from '../engine/ride/bike.js';
import { beginKnockedTumble, knockOffset, stepOncomingDown, stepOncomingTumble } from '../engine/traffic/oncoming.js';
import { createStartle } from '../engine/traffic/startle.js';
import type { TrafficCar } from '../game-state.d.ts';
import { G } from '../state.js';
import { hide } from './spawn.js';

/** Трение кузова о дорогу при кувырке: доля скорости за секунду и км/ч за секунду. */
const TUMBLE_DRAG = 1;
const TUMBLE_BRAKE_KMH = 14;

export function knockAside(car: TrafficCar, shoulderLat: number): void {
  // Сдвиг виляния уходит в саму машину, иначе кузов прыгнет вбок.
  car.lateralOffset += car.startle.lateral;
  car.startle = createStartle();
  const { dir, distanceM } = knockOffset(car.lateralOffset, shoulderLat);
  beginKnockedTumble(car.oncoming, dir, distanceM);
  car.changingLane = false;
  car.targetLaneIdx = car.laneIdx;
  car.ambulanceYield = false;
  car.model.alertSprite.visible = false;
  for (const blinker of car.model.blinkers ?? []) blinker.visible = false;
}

/**
 * Кувырок и лежание: обычное движение выключено, но машина остаётся активной
 * и твёрдой для столкновения с байком. false — машину убрали.
 */
export function stepKnockedOver(car: TrafficCar, flow: 1 | -1, dt: number): boolean {
  const wasTumbling = car.oncoming.phase === 'tumble';
  // Кувыркаясь, машина скользит дальше по ходу и гасит скорость, а не встаёт на месте.
  if (wasTumbling && car.speedKmh > 0) {
    const road = G.roads.net.get(car.roadId);
    car.speedKmh = Math.max(0, car.speedKmh * Math.exp(-dt * TUMBLE_DRAG) - TUMBLE_BRAKE_KMH * dt);
    car.roadS = clamp(car.roadS + flow * worldMeters(car.speedKmh, dt), road.from + 1, road.to - 1);
    car.s = G.roads.odoOf(car.roadId, car.roadS);
  } else {
    car.speedKmh = 0;
  }
  stepOncomingTumble(car.oncoming, dt);
  if (wasTumbling && car.oncoming.phase === 'down' && car.oncoming.knocked) {
    // Приземлилась на обочине: переносим смещение в саму машину, чтобы
    // обычный трафик больше не считал её блокером полосы.
    car.lateralOffset += car.oncoming.lateral;
    car.oncoming.lateral = 0;
    car.changingLane = false;
    car.targetLaneIdx = car.laneIdx;
  }
  const over = car.oncoming.phase === 'down' && stepOncomingDown(car.oncoming, dt);
  // Сбитая скорой лежит, пока игрок не проедет мимо.
  const behind = car.oncoming.knocked && car.s != null && car.s < G.playerS - 220;
  if (over || behind) hide(car);
  return !over && !behind;
}

/** Машины трафика возвращаются: уехала из вида — встаёт впереди байка, не нужна биому — прячется. */
import { runStream } from '../engine/random.js';
import type { TrafficCar } from '../game-state.d.ts';
import { getRenderFocus } from '../render/focus.js';
import { G } from '../state.js';
import { activeMask } from './fleet.js';
import { hide, respawnAhead } from './spawn.js';

/** Вернувшаяся машина встаёт впереди фокуса, вне видимости, строго внутри окна trafficRecycle (≤ +340 м). */
const AHEAD_M = 230;
const AHEAD_SPREAD_M = 85;
/** Случайность подсистемы «traffic»: свой поток от зерна заезда. */
const trafficRandom = runStream('traffic');

/** Машина уехала из вида: возвращается впереди байка, а лишняя в этом биоме прячется. */
export function recycle(car: TrafficCar, base: number, spread: number): void {
  if (car.retiring) hide(car);
  else respawnAhead(car, base + trafficRandom() * spread);
}

/** Потерялась вдали от маршрута: встаёт впереди фокуса (райдера), вне видимости. */
export function returnAhead(car: TrafficCar): void {
  recycle(car, getRenderFocus().s + AHEAD_M, AHEAD_SPREAD_M);
}

/** Машина с номером i в пуле нужна не всякому биому. false — в этом кадре её нет. */
export function keepForBiome(car: TrafficCar, i: number, mask: Uint8Array): boolean {
  const net = G.roads.net;
  if (car.active && !net.has(car.roadId)) hide(car);
  const mix = car.active ? net.get(car.roadId).biome(car.roadS) : null;
  const wanted = ((mix && activeMask[mix.t < 0.5 ? mix.from : mix.to]) || mask)[i] === 1;
  // Машины пробки у ремонта держатся, даже если биом их больше не просит.
  if (wanted || car.repairQueued) {
    car.retiring = false;
    if (car.active) return true;
    // Машина возвращается в биом далеко впереди, вне видимости игрока.
    respawnAhead(car, getRenderFocus().s + AHEAD_M + trafficRandom() * AHEAD_SPREAD_M);
    return true;
  }
  if (!car.active) return false;
  // Лишняя доезжает и прячется, когда уйдёт из окна вокруг байка (recycle), а не на глазах.
  car.retiring = true;
  return true;
}

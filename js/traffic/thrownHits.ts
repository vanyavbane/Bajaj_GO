/* =========================================================================
 * ТРАФИК: ГИРЯ И МУСОР БЬЮТ ПО МАШИНАМ
 * -------------------------------------------------------------------------
 * Отскок и сила удара — engine/traffic/thrownCar.ts. Здесь последствия:
 * водитель тормозит и виляет, мотоциклист падает, машина у обочины
 * переворачивается. Машины сзади тормозят сами (followSpeed).
 * ========================================================================= */
import { playSfx } from '../audio/sfx.js';
import { spawnImpactParticles } from '../effects/particles.js';
import { isTrafficMoto } from '../engine/traffic/moto.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import { startle } from '../engine/traffic/startle.js';
import type { Thrown } from '../engine/traffic/thrown.js';
import { bounceOffCar, type CarHit, hitOutcome } from '../engine/traffic/thrownCar.js';
import type { TrafficCar } from '../game-state.d.ts';
import { G } from '../state.js';
import { carBox } from './carBox.js';
import { knockAside } from './knock.js';
import { triggerMotoCrash } from './motoCrash.js';
import { isCarOncoming } from './spawn.js';
import { say } from './speech.js';

/** Дальше этого от предмета машину не проверяем: половина автобуса и путь за кадр, м. */
const NEAR_M = 14;
/** Дальше удара не слышно, м. */
const HEAR_M = 95;
/** Центр перевёрнутой машины — на столько за кромкой дороги, м. */
const DITCH_M = 1.4;
/** Обочина дальше этого — машина в средней полосе: через чужие полосы её не перекидывает, м. */
const DITCH_REACH_M = 4.6;

function sound(item: Thrown): void {
  const bike = G.bikeRoot.position;
  const volume = 1 - Math.hypot(item.pos.x - bike.x, item.pos.z - bike.z) / HEAR_M;
  if (volume <= 0.05) return;
  if (item.kind === 'kettlebell') playSfx('jump_land', { volume, rate: 0.8 });
  else playSfx('scrape', { volume: volume * 0.5, rate: 1.4 });
}

/** Перевернуть машину на её обочину. False — до обочины чужая полоса. */
function flip(car: TrafficCar, flow: 1 | -1): boolean {
  const { left, right } = G.roads.net.get(car.roadId).section(car.roadS);
  const ditch = flow > 0 ? right + DITCH_M : left - DITCH_M;
  if (Math.abs(ditch - car.lateralOffset) > DITCH_REACH_M) return false;
  knockAside(car, ditch);
  return true;
}

function react(car: TrafficCar, item: Thrown, hit: CarHit): void {
  const moto = isTrafficMoto(car.model.type);
  const outcome = hitOutcome(item.kind, hit.closing, { moto, roofHeight: car.model.roofHeight });
  if (outcome.kind === 'none') return;
  spawnImpactParticles(item.pos);
  sound(item);
  const flow = isCarOncoming(car) ? -1 : 1;
  if (outcome.kind === 'fall' && car.model.riderGroup) {
    triggerMotoCrash(car, G.roads.net.get(car.roadId), flow);
    return;
  }
  say(car, item.kind === 'kettlebell' ? 'hitKettlebell' : 'hitTrash');
  if (outcome.kind === 'flip' && flip(car, flow)) return;
  // Удар справа от водителя дёргает машину влево; у встречной право и лево дороги поменяны.
  const dir = hit.side * flow > 0 ? -1 : 1;
  startle(car.startle, outcome.kind === 'startle' ? outcome.strength : 1, dir, car.speedKmh);
}

/**
 * Предмет сделал шаг из `from`: проверить машины рядом. `felt` — кто этот предмет уже почувствовал:
 * отскакивает он каждый раз, а водитель пугается один.
 */
export function hitTraffic(
  item: Thrown,
  from: { x: number; y: number; z: number },
  felt: Set<TrafficCar>,
  dt: number
): void {
  for (const car of G.trafficPool) {
    if (!car.active || car.motoCrash || !car.model.root.visible) continue;
    const at = car.model.root.position;
    if (Math.abs(at.x - item.pos.x) > NEAR_M || Math.abs(at.z - item.pos.z) > NEAR_M) continue;
    const hit = bounceOffCar(item, from, carBox(car), dt);
    if (!hit) continue;
    if (!felt.has(car) && !isKnockedOver(car.oncoming)) {
      if (hit.closing > 2) felt.add(car);
      react(car, item, hit);
    }
    return;
  }
}

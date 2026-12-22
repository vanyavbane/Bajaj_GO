/* =========================================================================
 * ДОРОГИ: СВОД ТОННЕЛЯ
 * -------------------------------------------------------------------------
 * Биом «Тоннель» и крыша над дорогой — не одно и то же: на развязке стен нет,
 * они перегородили бы съезд и мост. Есть ли свод, решает только этот модуль.
 * По нему ставят оболочку (decor/tunnel.ts), красят небо и свет (atmosphere.ts),
 * держат дождь снаружи (weather.ts, surface.ts) и ставят стену при падении (crash).
 * ========================================================================= */
import type { Road } from '../engine/road/road.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import { G } from '../state.js';
import { world } from './world.js';

const TUNNEL = biomeIndexOf('tunnel');
/** Оболочка кончается порталом за столько метров до развязки. */
const JUNCTION_GAP_M = 30;
/** Свет у портала меняется на отрезке ± столько метров, в столько шагов на сторону. */
const PORTAL_FADE_M = 20;
const PORTAL_STEPS = 2;

/** Доля тоннеля в точке дороги. На развязке ноль: она всегда под открытым небом. */
export function shellAt(road: Road, s: number): number {
  const mix = road.biome(s);
  const weight = (mix.from === TUNNEL ? 1 - mix.t : 0) + (mix.to === TUNNEL ? mix.t : 0);
  return weight > 0 && !G.roads.net.inJunction(road, s, JUNCTION_GAP_M) ? weight : 0;
}

/** Находится ли байк сейчас под сводом тоннеля (обновляет atmosphere.ts). */
export let playerInTunnel = false;

export function setPlayerInTunnel(value: boolean): void {
  playerInTunnel = value;
}

/** Насколько точка маршрута под сводом: 0 — открытое небо, 1 — глубоко в тоннеле. У портала меняется плавно. */
export function roof(s: number): number {
  let sum = 0;
  for (let i = -PORTAL_STEPS; i <= PORTAL_STEPS; i++) {
    const hit = world.route.at(s + (i * PORTAL_FADE_M) / PORTAL_STEPS);
    sum += shellAt(hit.road, hit.s);
  }
  return sum / (PORTAL_STEPS * 2 + 1);
}

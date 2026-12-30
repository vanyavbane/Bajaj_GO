/* =========================================================================
 * ЦИКЛ: РАСПЕРДОЛИВАНИЕ (ПЕРЕКРУТ ВЫШЕ ЛИМИТА)
 * -------------------------------------------------------------------------
 * Физика и баланс — engine/ride/overdrive.ts. Здесь — отклик:
 * тактильная вибрация, дымок, учёт удержания максимума для достижения.
 * Полоска — overdriveHud.ts.
 * ========================================================================= */

import {
  blankOverdriveState,
  type OverdriveInput,
  type OverdriveState,
  stepOverdrive,
} from '../engine/ride/overdrive.js';
import { buzz } from '../haptics.js';
import { trackMax } from '../playerStats.js';
import { G } from '../state.js';
import { puffSmoke } from './driftSmoke.js';
import { hideOverdriveHud, showOverdriveHud } from './overdriveHud.js';

let state: OverdriveState = blankOverdriveState();
let wasInSweet = false;
let wasAtMax = false;
let smokeCooldown = 0;
let buzzCooldown = 0;

export function resetOverdrive(): void {
  state = blankOverdriveState();
  wasInSweet = false;
  wasAtMax = false;
  smokeCooldown = 0;
  buzzCooldown = 0;
  hideOverdriveHud();
}

export function advanceOverdrive(input: OverdriveInput): OverdriveState {
  state = stepOverdrive(state, input);
  smokeCooldown = Math.max(0, smokeCooldown - input.dt);
  buzzCooldown = Math.max(0, buzzCooldown - input.dt);

  if (state.pumped) {
    buzz(8);
  }

  // Вход в свитспот — мягкий чёткий отклик, вход в максимум — двойной импульс.
  if (state.inSweet && !wasInSweet) {
    buzz(6);
  }
  wasInSweet = state.inSweet;

  if (state.atMax && !wasAtMax) {
    buzz([14, 24, 18]);
    buzzCooldown = 0.35;
  }
  wasAtMax = state.atMax;

  // На сильном разносе байк дымит и даёт ритмичную вибрацию в руки, но скорость не обрубает.
  if (state.strain > 0.35 && smokeCooldown <= 0) {
    smokeCooldown = state.atMax ? 0.22 : 0.38;
    puffSmoke(G.bikeRoot.position, 'smoke');
  }
  if (state.strain > 0.65 && buzzCooldown <= 0) {
    buzzCooldown = state.atMax ? 0.32 : 0.5;
    buzz(10);
  }

  // Долгое непрерывное удержание в максимуме идёт в достижение.
  if (state.maxHoldS >= 1) {
    trackMax('maxOverdriveHoldS', state.maxHoldS);
  }

  showOverdriveHud(state, input.speed, input.maxSpeed);
  return state;
}

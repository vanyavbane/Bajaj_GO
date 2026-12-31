/* =========================================================================
 * ЦИКЛ: РАСПЕРДОЛИВАНИЕ («ПИХАНИЕ / РАСКАЧКА МОТИКА»)
 * -------------------------------------------------------------------------
 * Физика маятника, резонанса и пригибания — engine/ride/overdrive.ts.
 * Здесь — живой отклик: импульс подвески, звук толчка и прострела выхлопа,
 * вибрация, дым, срыв руля при спаме на пике и телеметрия для камеры/позы.
 * ========================================================================= */

import { playPumpSfx } from '../audio/sfx.js';
import {
  blankOverdriveState,
  OVERDRIVE,
  type OverdriveInput,
  type OverdriveState,
  stepOverdrive,
} from '../engine/ride/overdrive.js';
import { impulsePump } from '../engine/ride/suspension.js';
import { buzz } from '../haptics.js';
import { trackMax } from '../playerStats.js';
import { G } from '../state.js';
import { puffSmoke } from './driftSmoke.js';
import { hideOverdriveHud, showOverdriveHud } from './overdriveHud.js';
import { motion } from './state.js';

let state: OverdriveState = blankOverdriveState();
let wasAtMax = false;
let smokeCooldown = 0;
let buzzCooldown = 0;

function syncMotion(s: OverdriveState): void {
  motion.overdriveBoost = s.boost;
  motion.overdriveTuck = s.tuck;
  motion.overdriveRock = s.rock;
  motion.overdriveStrain = s.strain;
  motion.overdriveShimmy = s.shimmy;
}

export function resetOverdrive(): void {
  state = blankOverdriveState();
  wasAtMax = false;
  smokeCooldown = 0;
  buzzCooldown = 0;
  syncMotion(state);
  hideOverdriveHud();
}

export function advanceOverdrive(input: OverdriveInput): OverdriveState {
  state = stepOverdrive(state, input);
  smokeCooldown = Math.max(0, smokeCooldown - input.dt);
  buzzCooldown = Math.max(0, buzzCooldown - input.dt);

  if (state.pumped && state.pumpKind !== 'none') {
    // Физический толчок подвески вперёд-вниз: байк ощутимо приседает и «пихается».
    const strength = state.pumpKind === 'terrain' ? 1.25 : state.pumpKind === 'resonance' ? 0.98 : 0.72;
    G.suspension = impulsePump(G.suspension, strength);
    playPumpSfx(state.pumpKind, state.boost);

    if (state.pumpKind === 'terrain') {
      buzz([12, 18, 14]);
      if (smokeCooldown <= 0) {
        smokeCooldown = 0.25;
        puffSmoke(G.bikeRoot.position, 'smoke');
      }
    } else if (state.pumpKind === 'resonance') {
      buzz(10);
    } else {
      buzz(7);
    }
  } else if (state.pumpKind === 'misfire') {
    playPumpSfx('misfire', state.boost);
    buzz(16);
    // Жадная долбёжка не в такт на самом пике срывает ритм и даёт короткий вобблинг руля.
    if (state.boost >= OVERDRIVE.MAX_HOLD_FRAC && !input.airborne) {
      G.jumpState.wobbleTimer = Math.max(G.jumpState.wobbleTimer, 0.24);
    }
  }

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

  syncMotion(state);
  showOverdriveHud(state, input.speed, input.maxSpeed, input.dt);
  return state;
}

/* =========================================================================
 * ЦИКЛ: РАСПЕРДОЛИВАНИЕ (ПЕРЕКРУТ ВЫШЕ ЛИМИТА)
 * -------------------------------------------------------------------------
 * Физика и баланс — engine/ride/overdrive.ts. Здесь — отклик:
 * вибрация, дым, отсечка с ударом по маслу и свечам. Полоски — overdriveHud.ts.
 * ========================================================================= */

import { playSfx } from '../audio/sfx.js';
import { damageEngineParts } from '../economy/store.js';
import { pushEvent } from '../effects/feed.js';
import {
  blankOverdriveState,
  OVERDRIVE,
  type OverdriveInput,
  type OverdriveState,
  stepOverdrive,
} from '../engine/ride/overdrive.js';
import { buzz } from '../haptics.js';
import { t } from '../i18n/index.js';
import { G } from '../state.js';
import { puffSmoke } from './driftSmoke.js';
import { hideOverdriveHud, showOverdriveHud } from './overdriveHud.js';

let state: OverdriveState = blankOverdriveState();
let inDanger = false;
let smokeCooldown = 0;

export function resetOverdrive(): void {
  state = blankOverdriveState();
  inDanger = false;
  smokeCooldown = 0;
  hideOverdriveHud();
}

export function advanceOverdrive(input: OverdriveInput): OverdriveState {
  state = stepOverdrive(state, input);
  smokeCooldown = Math.max(0, smokeCooldown - input.dt);

  if (state.pumped) {
    buzz(8);
    if (state.heat > 0.5 && smokeCooldown <= 0) {
      smokeCooldown = 0.22;
      puffSmoke(G.bikeRoot.position, 'smoke');
    }
  }

  const danger = state.heat >= OVERDRIVE.HEAT_DANGER && state.cooldownS <= 0;
  if (danger && !inDanger) buzz(22);
  if (danger) G.jumpState.wobbleTimer = Math.max(G.jumpState.wobbleTimer, 0.1);
  inDanger = danger;

  if (state.overheated) {
    G.speed = Math.max(30, G.speed * 0.88);
    G.jumpState.wobbleTimer = Math.max(G.jumpState.wobbleTimer, 0.55);
    damageEngineParts(OVERDRIVE.BLOWOUT_OIL_M, OVERDRIVE.BLOWOUT_PLUGS_M);
    playSfx('jump_land', { rate: 1.35, volume: 0.55 });
    puffSmoke(G.bikeRoot.position, 'smoke');
    buzz([35, 30, 50]);
    pushEvent({
      kind: 'hard',
      key: 'overdrive',
      value: t('odCut'),
      label: t('odCutLabel'),
      long: true,
    });
  }

  showOverdriveHud(state, input.speed, input.maxSpeed);
  return state;
}

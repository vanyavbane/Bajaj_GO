/* =========================================================================
 * ЦИКЛ: РАСПЕРДОЛИВАНИЕ (ПЕРЕКРУТ ВЫШЕ ЛИМИТА)
 * -------------------------------------------------------------------------
 * Физика и баланс — engine/ride/overdrive.ts. Здесь — живой индикатор,
 * виброотклик, дым при перегреве, отсечка с ударом по ресурсу масла/свечей.
 * ========================================================================= */
import { playSfx } from '../audio/sfx.js';
import { damageEngineParts } from '../economy/index.js';
import { pushEvent } from '../effects/feed.js';
import {
  OVERDRIVE,
  type OverdriveInput,
  type OverdriveState,
  blankOverdriveState,
  stepOverdrive,
} from '../engine/ride/overdrive.js';
import { G } from '../state.js';
import { puffSmoke } from './driftSmoke.js';

const $ = G.$;

let state: OverdriveState = blankOverdriveState();
let inDanger = false;
let smokeCooldown = 0;

function buzz(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* браузер без виброотклика */
  }
}

export function resetOverdrive(): void {
  state = blankOverdriveState();
  inDanger = false;
  smokeCooldown = 0;
  const box = document.getElementById('overdrive-live');
  if (box) {
    box.hidden = true;
    box.classList.remove('danger', 'cool');
  }
  const speedEl = document.getElementById('tp-speed');
  if (speedEl) speedEl.classList.remove('overdrive');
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
      value: 'ОТСЕЧКА!',
      label: 'перегрев · износ масла и свечей',
      long: true,
    });
  }

  renderOverdriveHud(input.speed, input.maxSpeed);
  return state;
}

function renderOverdriveHud(speed: number, maxSpeed: number): void {
  const speedEl = $('tp-speed');
  const overLimit = speed > maxSpeed + 1.5;
  if (speedEl) speedEl.classList.toggle('overdrive', overLimit);

  const box = $('overdrive-live');
  if (!box) return;
  const visible = state.boost >= 0.03 || state.heat >= 0.14 || state.cooldownS > 0;
  if (box.hidden !== !visible) box.hidden = !visible;
  if (!visible) return;

  const cooling = state.cooldownS > 0;
  const danger = cooling || state.heat >= OVERDRIVE.HEAT_DANGER;
  box.classList.toggle('danger', danger);
  box.classList.toggle('cool', cooling);
  box.style.setProperty('--boost', `${(state.boost * 100).toFixed(1)}%`);
  box.style.setProperty('--heat', `${(state.heat * 100).toFixed(1)}%`);

  const extraKmh = Math.max(0, Math.round(speed - maxSpeed));
  const mult = (1 + 0.5 * state.boost).toFixed(2);
  const title = cooling
    ? 'ПЕРЕГРЕВ · ОСТЫВАНИЕ'
    : extraKmh > 0
      ? `РАСПЕРДОЛ +${extraKmh} КМ/Ч · ×${mult}`
      : 'РАСПЕРДОЛ';
  const textEl = $('overdrive-live-text');
  if (textEl && textEl.textContent !== title) textEl.textContent = title;
  const heatEl = $('overdrive-live-heat');
  const heatStr = `${Math.round(state.heat * 100)}%`;
  if (heatEl && heatEl.textContent !== heatStr) heatEl.textContent = heatStr;
}

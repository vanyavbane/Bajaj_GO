import { playTone, setPitch } from '../audio/sfx.js';
import { lerp } from '../engine/math.js';
import { G } from '../state.js';

/* ---------- Slow-Mo при перелётах через 3+ машины ---------- */
const SLOWMO_TARGET = 0.4; // время мира замедляется до 40%
const SLOWMO_MAX_SECONDS = 6; // страховка, чтобы эффект не завис
let slowMoActive = false;
let slowMoEnding = false;
let slowMoUsedThisJump = false;
let factor = 1;

/** Текущий множитель времени мира: 1 — обычное, 0.4 — замедление. */
export function slowMoFactor(): number {
  return factor;
}
let slowMoElapsed = 0;

function updateSlowMoVisuals(): void {
  G.$('slowmo-vignette').classList.toggle('on', slowMoActive);
  G.$('slowmo-badge').hidden = !slowMoActive;
}

export function resetSlowMo(): void {
  slowMoActive = false;
  slowMoEnding = false;
  slowMoUsedThisJump = false;
  factor = 1;
  slowMoElapsed = 0;
  setPitch(1);
  updateSlowMoVisuals();
}

// Новый прыжок: эффект можно запустить снова, но активный не обрываем.
export function resetSlowMoJump(): void {
  slowMoUsedThisJump = false;
}

export function triggerSlowMo(): void {
  if (slowMoActive || slowMoUsedThisJump) return;
  slowMoUsedThisJump = true;
  slowMoActive = true;
  slowMoEnding = false;
  slowMoElapsed = 0;
  updateSlowMoVisuals();
  playSlowMoEnter();
}

export function endSlowMo(): void {
  if (!slowMoActive || slowMoEnding) return;
  slowMoEnding = true;
}

export function updateSlowMo(realDt: number): number {
  if (!slowMoActive) return factor;
  slowMoElapsed += realDt;
  if (slowMoElapsed > SLOWMO_MAX_SECONDS) slowMoEnding = true;
  factor = slowMoEnding
    ? lerp(factor, 1, Math.min(1, realDt * 2.4))
    : lerp(factor, SLOWMO_TARGET, Math.min(1, realDt * 9));
  if (slowMoEnding && factor > 0.985) {
    factor = 1;
    slowMoActive = false;
    slowMoEnding = false;
    updateSlowMoVisuals();
  }
  // Понижение тона звуков во время замедления (0.45…1.0)
  setPitch(0.45 + 0.55 * factor);
  return factor;
}

// Низкий «вдох» при входе в замедление.
function playSlowMoEnter(): void {
  playTone({
    freq: 320,
    sweepTo: 92,
    dur: 1,
    type: 'sawtooth',
    level: 0.07,
    filterFrom: 1400,
    filterTo: 260,
  });
  playTone({ freq: 160, sweepTo: 46, dur: 1, type: 'sine', level: 0.05 });
}

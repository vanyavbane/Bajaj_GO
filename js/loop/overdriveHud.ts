/** Полоска распердола в HUD заезда. Числа — engine/ride/overdrive.ts. */

import { OVERDRIVE, type OverdriveState, overdriveResourceRates } from '../engine/ride/overdrive.js';
import { t } from '../i18n/index.js';
import { G } from '../state.js';

const $ = G.$;
/** Скорость подсвечивается, когда она выше лимита на столько км/ч. */
const OVER_LIMIT_KMH = 1.5;
let zonesBound = false;

function setText(id: string, text: string): void {
  const el = $(id);
  if (el.textContent !== text) el.textContent = text;
}

export function hideOverdriveHud(): void {
  const box = $('overdrive-live');
  box.hidden = true;
  box.classList.remove('sweet', 'strain', 'max');
  const speedEl = $('tp-speed');
  speedEl.classList.remove('overdrive', 'overdrive-sweet', 'overdrive-max');
}

export function showOverdriveHud(state: OverdriveState, speed: number, maxSpeed: number): void {
  const speedEl = $('tp-speed');
  const overLimit = speed > maxSpeed + OVER_LIMIT_KMH;
  speedEl.classList.toggle('overdrive', overLimit && !state.inSweet && !state.atMax);
  speedEl.classList.toggle('overdrive-sweet', overLimit && state.inSweet);
  speedEl.classList.toggle('overdrive-max', overLimit && state.atMax);

  const box = $('overdrive-live');
  const visible = state.boost >= 0.03;
  if (box.hidden !== !visible) box.hidden = !visible;
  if (!visible) return;

  if (!zonesBound) {
    box.style.setProperty('--sweet-min', `${(OVERDRIVE.SWEET_MIN * 100).toFixed(1)}%`);
    box.style.setProperty('--sweet-max', `${(OVERDRIVE.SWEET_MAX * 100).toFixed(1)}%`);
    zonesBound = true;
  }

  const inStrain = !state.atMax && state.boost > OVERDRIVE.SWEET_MAX;
  box.classList.toggle('sweet', state.inSweet);
  box.classList.toggle('strain', inStrain);
  box.classList.toggle('max', state.atMax);
  box.style.setProperty('--boost', `${(state.boost * 100).toFixed(1)}%`);

  const extra = Math.max(0, Math.round(speed - maxSpeed));
  const { scoreMult } = overdriveResourceRates(state, false);
  const name = t('odName').toUpperCase();
  const running = extra > 0 ? `${name} +${extra} ${t('hudSpeedUnit')} · ×${scoreMult.toFixed(2)}` : name;
  const meta = state.atMax
    ? `${t('odMax')} · ${state.maxHoldS.toFixed(1)} ${t('unitSec')}`
    : `${Math.round(state.boost * 100)}%`;
  setText('overdrive-live-text', running);
  setText('overdrive-live-meta', meta);
}

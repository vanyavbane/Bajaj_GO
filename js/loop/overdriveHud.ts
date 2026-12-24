/** Полоски перекрута и нагрева в HUD заезда. Числа — engine/ride/overdrive.ts. */

import { OVERDRIVE, type OverdriveState, overdriveResourceRates } from '../engine/ride/overdrive.js';
import { t } from '../i18n/index.js';
import { G } from '../state.js';

const $ = G.$;
/** Скорость краснеет, когда она выше лимита на столько км/ч. */
const OVER_LIMIT_KMH = 1.5;

function setText(id: string, text: string): void {
  const el = $(id);
  if (el.textContent !== text) el.textContent = text;
}

export function hideOverdriveHud(): void {
  const box = $('overdrive-live');
  box.hidden = true;
  box.classList.remove('danger', 'cool');
  $('tp-speed').classList.remove('overdrive');
}

export function showOverdriveHud(state: OverdriveState, speed: number, maxSpeed: number): void {
  $('tp-speed').classList.toggle('overdrive', speed > maxSpeed + OVER_LIMIT_KMH);

  const box = $('overdrive-live');
  const cooling = state.cooldownS > 0;
  const visible = state.boost >= 0.03 || state.heat >= 0.14 || cooling;
  if (box.hidden !== !visible) box.hidden = !visible;
  if (!visible) return;

  box.classList.toggle('danger', cooling || state.heat >= OVERDRIVE.HEAT_DANGER);
  box.classList.toggle('cool', cooling);
  box.style.setProperty('--boost', `${(state.boost * 100).toFixed(1)}%`);
  box.style.setProperty('--heat', `${(state.heat * 100).toFixed(1)}%`);

  const extra = Math.max(0, Math.round(speed - maxSpeed));
  const { scoreMult } = overdriveResourceRates(state, false);
  const name = t('odName').toUpperCase();
  const running = extra > 0 ? `${name} +${extra} ${t('hudSpeedUnit')} · ×${scoreMult.toFixed(2)}` : name;
  setText('overdrive-live-text', cooling ? t('odCooling') : running);
  setText('overdrive-live-heat', `${Math.round(state.heat * 100)}%`);
}

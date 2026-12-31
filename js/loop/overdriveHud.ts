/** Полоска распердола и ритма раскачки в HUD заезда. Числа — engine/ride/overdrive.ts. */

import { clamp } from '../engine/math.js';
import { OVERDRIVE, type OverdriveState, overdriveResourceRates } from '../engine/ride/overdrive.js';
import { t } from '../i18n/index.js';
import { G } from '../state.js';

const $ = G.$;
/** Скорость подсвечивается, когда она выше лимита на столько км/ч. */
const OVER_LIMIT_KMH = 1.5;
/** Максимальная фаза маятника, отображаемая на полоске такта (1.0 = идеальный такт). */
const RHYTHM_MAX_PHASE = 1.4;
let zonesBound = false;
let terrainFlashS = 0;
let misfireFlashS = 0;

function setText(id: string, text: string): void {
  const el = $(id);
  if (el.textContent !== text) el.textContent = text;
}

export function hideOverdriveHud(): void {
  terrainFlashS = 0;
  misfireFlashS = 0;
  const box = $('overdrive-live');
  box.hidden = true;
  box.classList.remove('strain', 'max', 'in-beat', 'terrain', 'misfire', 'pull');
  const speedEl = $('tp-speed');
  speedEl.classList.remove('overdrive', 'overdrive-strain', 'overdrive-max');
}

export function showOverdriveHud(state: OverdriveState, speed: number, maxSpeed: number, dt = 0): void {
  terrainFlashS = Math.max(0, terrainFlashS - dt);
  misfireFlashS = Math.max(0, misfireFlashS - dt);
  if (state.pumpKind === 'terrain') terrainFlashS = 0.65;
  if (state.pumpKind === 'misfire') misfireFlashS = 0.32;

  const speedEl = $('tp-speed');
  const overLimit = speed > maxSpeed + OVER_LIMIT_KMH;
  const inStrain = !state.atMax && state.boost >= OVERDRIVE.STRAIN_START;
  speedEl.classList.toggle('overdrive', overLimit && !inStrain && !state.atMax);
  speedEl.classList.toggle('overdrive-strain', overLimit && inStrain);
  speedEl.classList.toggle('overdrive-max', overLimit && state.atMax);

  const box = $('overdrive-live');
  const pulling = state.boost < 0.03 && (state.surge >= 0.1 || state.tuck >= 0.32);
  const visible = state.boost >= 0.03 || pulling;
  if (box.hidden !== !visible) box.hidden = !visible;
  if (!visible) return;

  if (!zonesBound) {
    box.style.setProperty('--strain-start', `${(OVERDRIVE.STRAIN_START * 100).toFixed(1)}%`);
    // Окно идеального такта (вокруг phase = 1.0 на шкале 0…1.4).
    box.style.setProperty('--beat-lo', `${((0.72 / RHYTHM_MAX_PHASE) * 100).toFixed(1)}%`);
    box.style.setProperty('--beat-hi', `${((1.28 / RHYTHM_MAX_PHASE) * 100).toFixed(1)}%`);
    zonesBound = true;
  }

  box.classList.toggle('pull', pulling);
  box.classList.toggle('strain', inStrain);
  box.classList.toggle('max', state.atMax);
  box.classList.toggle('in-beat', state.inBeat);
  box.classList.toggle('terrain', terrainFlashS > 0);
  box.classList.toggle('misfire', misfireFlashS > 0);

  const barVal = pulling ? clamp(state.surge * 0.85 + state.resonance * 0.15, 0, 1) : state.boost;
  box.style.setProperty('--boost', `${(barVal * 100).toFixed(1)}%`);
  const phasePct = clamp(state.cyclePhase / RHYTHM_MAX_PHASE, 0, 1) * 100;
  box.style.setProperty('--beat', `${phasePct.toFixed(1)}%`);

  const extra = Math.max(0, Math.round(speed - maxSpeed));
  const { scoreMult } = overdriveResourceRates(state, false);
  const name = pulling ? t('odPull').toUpperCase() : t('odName').toUpperCase();
  const running =
    terrainFlashS > 0
      ? `${t('odTerrain').toUpperCase()}${extra > 0 ? ` · +${extra} ${t('hudSpeedUnit')}` : ''}`
      : extra > 0
        ? `${name} +${extra} ${t('hudSpeedUnit')} · ×${scoreMult.toFixed(2)}`
        : state.streak >= 2
          ? `${name} · ×${state.streak}`
          : name;
  const meta = state.atMax
    ? `${t('odMax')} · ${state.maxHoldS.toFixed(1)} ${t('unitSec')}`
    : pulling
      ? state.streak >= 1
        ? `×${state.streak}`
        : `${Math.round(state.tuck * 100)}%`
      : `${Math.round(state.boost * 100)}%`;
  setText('overdrive-live-text', running);
  setText('overdrive-live-meta', meta);
}

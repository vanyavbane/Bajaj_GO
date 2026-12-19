/* =========================================================================
 * СКОРАЯ: СИРЕНА
 * -------------------------------------------------------------------------
 * Один процедурный голос через общий AudioContext и игровую шину погоды:
 * пауза и меню глушат её вместе с остальным gameplay-звуком. Материалы и
 * источники не создаются в кадре; при завершении голос отключается.
 * ========================================================================= */
import { rampParam } from '../audio/core.js';
import { G } from '../state.js';

const SIREN_LEVEL = 0.2;
const WAIL_HZ = 0.85;
const WAIL_DEPTH = 260;

let voice: { osc: OscillatorNode; lfo: OscillatorNode; gain: GainNode } | null = null;

function removeVoice(): void {
  const v = voice;
  voice = null;
  if (!v) return;
  try { v.osc.stop(); } catch { /* уже остановлен */ }
  try { v.lfo.stop(); } catch { /* уже остановлен */ }
  try { v.osc.disconnect(); } catch { /* уже отключён */ }
  try { v.lfo.disconnect(); } catch { /* уже отключён */ }
  try { v.gain.disconnect(); } catch { /* уже отключён */ }
}

/** Включает сирену; false — звук недоступен (нет контекста или шины). */
export function startSiren(): boolean {
  if (!G.audio) return false;
  const ctx = G.audio.context();
  if (!ctx) return false;
  const bus = G.audio.bus('weather') || G.audio.bus('ambient');
  if (!bus) return false;
  if (voice) {
    setSirenActive(true);
    return true;
  }

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.value = 720;
  gain.gain.value = 0;
  lfo.type = 'sine';
  lfo.frequency.value = WAIL_HZ;
  lfoGain.gain.value = WAIL_DEPTH;
  lfo.connect(lfoGain);
  lfoGain.connect(osc.frequency);
  osc.connect(gain);
  gain.connect(bus);
  osc.start();
  lfo.start();
  voice = { osc, gain, lfo };
  rampParam(gain.gain, SIREN_LEVEL, 0.2);
  return true;
}

export function setSirenActive(active: boolean): void {
  if (!voice) return;
  rampParam(voice.gain.gain, active ? SIREN_LEVEL : 0, 0.15);
}

export function stopSiren(): void {
  removeVoice();
}

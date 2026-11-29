/* =========================================================================
 * ЗВУК: ЭФФЕКТЫ И ТОНЫ
 * Короткие звуки с паузой между повторами и процедурные тоны интерфейса.
 * ========================================================================= */
import {
  SFX_KEYS,
  allowSfx,
} from '../engine/sound/audio.ts';
import { ensureContext, load, warnOnce } from './core.js';
import { st } from './state.js';

export function playSfx(key, opts = {}) {
  if (!SFX_KEYS.includes(key) || !st.settings.soundOn) return;
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!allowSfx(key, nowMs, st.lastPlayed)) return;
  const audioCtx = ensureContext();
  if (!audioCtx) return;
  const fileKey = `sfx:${key}`;
  const buffer = st.buffers.get(fileKey);
  if (!buffer) {
    load(fileKey);
    return;
  }
  try {
    const source = audioCtx.createBufferSource();
    const gain = audioCtx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = clampRate((opts.rate ?? 1) * st.pitch);
    gain.gain.value = Math.max(0, Math.min(2, opts.volume ?? 1));
    source.connect(gain);
    gain.connect(st.buses.sfx);
    source.onended = () => {
      try { source.disconnect(); gain.disconnect(); } catch { /* уже отключено */ }
    };
    source.start();
  } catch (error) {
    warnOnce(`play:${key}`, `Не удалось воспроизвести ${fileKey}`, error);
  }
}

function clampRate(value) {
  return Math.max(0.25, Math.min(2, Number.isFinite(value) ? value : 1));
}

export function playTone(opts = {}) {
  if (!st.settings.soundOn) return;
  const audioCtx = ensureContext();
  if (!audioCtx) return;
  const {
    freq = 440, dur = 0.16, type = 'sine', level = 0.07, delay = 0,
    bus = 'sfx', sweepTo = 0, filterFrom = 0, filterTo = 0,
  } = opts;
  try {
    const t = audioCtx.currentTime + Math.max(0, delay);
    const osc = audioCtx.createOscillator();
    osc.type = type;
    const frequency = Math.max(20, Number(freq) * st.pitch);
    osc.frequency.setValueAtTime(frequency, t);
    if (sweepTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, Number(sweepTo) * st.pitch), t + dur);
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), t + Math.min(0.02, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let tail = osc;
    let filter = null;
    if (filterFrom) {
      filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFrom, t);
      if (filterTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterTo), t + dur);
      osc.connect(filter);
      tail = filter;
    }
    tail.connect(gain);
    gain.connect(st.buses[bus] || st.buses.sfx);
    osc.start(t);
    osc.stop(t + dur + 0.03);
    osc.onended = () => {
      try { osc.disconnect(); gain.disconnect(); if (filter) filter.disconnect(); } catch { /* уже отключено */ }
    };
  } catch (error) {
    warnOnce('tone', 'Процедурный звук пропущен', error);
  }
}

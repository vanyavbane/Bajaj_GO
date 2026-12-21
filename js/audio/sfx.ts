/* =========================================================================
 * ЗВУК: ЭФФЕКТЫ И ТОНЫ
 * Короткие звуки с паузой между повторами и процедурные тоны интерфейса.
 * ========================================================================= */
import { SFX_KEYS, SFX_TONES, allowSfx, type AudioBus, type SfxKey } from '../engine/sound/audio.js';
import { ensureContext, getNoise, isMissing, load, warnOnce } from './core.js';
import { st } from './state.js';
import { fxRandom } from '../engine/random.js';

export interface PlaySfxOptions {
  rate?: number;
  volume?: number;
}

export interface PlayToneOptions {
  freq?: number;
  dur?: number;
  type?: OscillatorType;
  level?: number;
  delay?: number;
  bus?: AudioBus;
  sweepTo?: number;
  filterFrom?: number;
  filterTo?: number;
}

function clampRate(value: number): number {
  return Math.max(0.25, Math.min(2, Number.isFinite(value) ? value : 1));
}

export function playSfx(key: string, opts: PlaySfxOptions = {}): void {
  if (!(SFX_KEYS as readonly string[]).includes(key) || !st.settings.soundOn) return;
  const sfxKey = key as SfxKey;
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!allowSfx(sfxKey, nowMs, st.lastPlayed)) return;
  const audioCtx = ensureContext();
  if (!audioCtx || !st.buses.sfx) return;
  const fileKey = `sfx:${key}`;
  const buffer = st.buffers.get(fileKey);
  if (!buffer) {
    if (isMissing(fileKey)) for (const tone of SFX_TONES[sfxKey] ?? []) playTone(tone);
    else load(fileKey);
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
      try {
        source.disconnect();
        gain.disconnect();
      } catch {
        /* уже отключено */
      }
    };
    source.start();
  } catch (error) {
    warnOnce(`play:${key}`, `Не удалось воспроизвести ${fileKey}`, error);
  }
}

/** Шаг пешего варианта: короткий процедурный удар подошвы без MP3-файла. */
export function playFootstep(side: 'L' | 'R' = 'L'): void {
  if (!st.settings?.soundOn) return;
  const audioCtx = ensureContext();
  if (!audioCtx || !st.buses.sfx) return;
  const noiseBuffer = getNoise();
  if (!noiseBuffer) return;
  const left = side !== 'R';
  const t = audioCtx.currentTime;
  try {
    const source = audioCtx.createBufferSource();
    source.buffer = noiseBuffer;
    source.playbackRate.value = (left ? 0.92 : 1.05) * (0.94 + fxRandom() * 0.12);
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = left ? 520 : 610;
    filter.Q.value = 0.7;
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.16, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(st.buses.sfx);
    source.start(t, fxRandom() * 1.5);
    source.stop(t + 0.14);
    source.onended = () => {
      try {
        source.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        /* уже отключено */
      }
    };

    const thump = audioCtx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(left ? 92 : 104, t);
    thump.frequency.exponentialRampToValueAtTime(48, t + 0.09);
    const thumpGain = audioCtx.createGain();
    thumpGain.gain.setValueAtTime(0.0001, t);
    thumpGain.gain.exponentialRampToValueAtTime(0.1, t + 0.008);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    thump.connect(thumpGain);
    thumpGain.connect(st.buses.sfx);
    thump.start(t);
    thump.stop(t + 0.12);
    thump.onended = () => {
      try {
        thump.disconnect();
        thumpGain.disconnect();
      } catch {
        /* уже отключено */
      }
    };
  } catch (error) {
    warnOnce('footstep', 'Не удалось воспроизвести шаг', error);
  }
}

export function playTone(opts: PlayToneOptions = {}): void {
  if (!st.settings.soundOn) return;
  const audioCtx = ensureContext();
  if (!audioCtx) return;
  const {
    freq = 440,
    dur = 0.16,
    type = 'sine',
    level = 0.07,
    delay = 0,
    bus = 'sfx',
    sweepTo = 0,
    filterFrom = 0,
    filterTo = 0,
  } = opts;
  const targetBus = st.buses[bus] || st.buses.sfx;
  if (!targetBus) return;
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
    let tail: AudioNode = osc;
    let filter: BiquadFilterNode | null = null;
    if (filterFrom) {
      filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFrom, t);
      if (filterTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterTo), t + dur);
      osc.connect(filter);
      tail = filter;
    }
    tail.connect(gain);
    gain.connect(targetBus);
    osc.start(t);
    osc.stop(t + dur + 0.03);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
        if (filter) filter.disconnect();
      } catch {
        /* уже отключено */
      }
    };
  } catch (error) {
    warnOnce('tone', 'Процедурный звук пропущен', error);
  }
}

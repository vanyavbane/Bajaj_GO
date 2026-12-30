/* =========================================================================
 * ЗВУК: ЭФФЕКТЫ И ТОНЫ
 * Короткие звуки с паузой между повторами и процедурные тоны интерфейса.
 * ========================================================================= */
import { SFX_TONES, allowSfx, type AudioBus, type SfxKey } from '../engine/sound/audio.js';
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

/** Тон всех эффектов: в замедлении ниже. */
export function setPitch(value: number): void {
  st.pitch = Math.max(0.45, Math.min(1, value));
  if (activeHorn && st.ctx) {
    const t = st.ctx.currentTime;
    activeHorn.osc1.frequency.setTargetAtTime(HORN_FREQ_LO * st.pitch, t, 0.02);
    activeHorn.osc2.frequency.setTargetAtTime(HORN_FREQ_HI * st.pitch, t, 0.02);
  }
}

const HORN_FREQ_LO = 415;
const HORN_FREQ_HI = 523;
const HORN_MIN_S = 0.09;

interface ActiveHorn {
  osc1: OscillatorNode;
  osc2: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  startedAt: number;
}

let activeHorn: ActiveHorn | null = null;

/** Удерживаемый двухтоновый клаксон (H): тянется, пока зажата клавиша, и мягко гаснет при отпускании. */
export function setHorn(active: boolean): void {
  if (active) {
    if (activeHorn || !st.settings.soundOn) return;
    const audioCtx = ensureContext();
    if (!audioCtx || !st.buses.sfx) return;
    try {
      const t = audioCtx.currentTime;
      const osc1 = audioCtx.createOscillator();
      const osc2 = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      const gain = audioCtx.createGain();
      osc1.type = 'sawtooth';
      osc2.type = 'sawtooth';
      osc1.frequency.setValueAtTime(HORN_FREQ_LO * st.pitch, t);
      osc2.frequency.setValueAtTime(HORN_FREQ_HI * st.pitch, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1450, t);
      filter.Q.value = 1.8;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.14, t + 0.015);
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(st.buses.sfx);
      osc1.start(t);
      osc2.start(t);
      activeHorn = { osc1, osc2, filter, gain, startedAt: t };
    } catch (error) {
      warnOnce('horn', 'Не удалось включить клаксон', error);
    }
    return;
  }

  const horn = activeHorn;
  if (!horn) return;
  activeHorn = null;
  try {
    const now = st.ctx ? st.ctx.currentTime : horn.startedAt;
    const stopStart = Math.max(now, horn.startedAt + HORN_MIN_S);
    const stopAt = stopStart + 0.04;
    horn.gain.gain.cancelScheduledValues(stopStart);
    horn.gain.gain.setValueAtTime(Math.max(0.0002, horn.gain.gain.value), stopStart);
    horn.gain.gain.exponentialRampToValueAtTime(0.0001, stopAt);
    horn.osc1.stop(stopAt + 0.01);
    horn.osc2.stop(stopAt + 0.01);
    horn.osc1.onended = () => {
      try {
        horn.osc1.disconnect();
        horn.osc2.disconnect();
        horn.filter.disconnect();
        horn.gain.disconnect();
      } catch {
        /* уже отключено */
      }
    };
  } catch {
    /* контекст уже закрыт */
  }
}

function clampRate(value: number): number {
  return Math.max(0.25, Math.min(2, Number.isFinite(value) ? value : 1));
}

export function playSfx(key: SfxKey, opts: PlaySfxOptions = {}): void {
  if (!st.settings.soundOn || !allowSfx(key, performance.now(), st.lastPlayed)) return;
  const audioCtx = ensureContext();
  if (!audioCtx || !st.buses.sfx) return;
  const fileKey = `sfx:${key}`;
  const buffer = st.buffers.get(fileKey);
  if (!buffer) {
    if (isMissing(fileKey)) for (const tone of SFX_TONES[key] ?? []) playTone(tone);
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
  if (!st.settings.soundOn) return;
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

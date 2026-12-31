/* =========================================================================
 * ЗВУК: ЭФФЕКТЫ И ТОНЫ
 * Короткие звуки с паузой между повторами, безопасные процедурные примитивы
 * (тон + фильтрованный шумовой всплеск) и живые фолбэки для всех 14 SFX.
 * ========================================================================= */
import { fxRandom } from '../engine/random.js';
import {
  allowSfx,
  type AudioBus,
  clampPlaybackRate,
  clampSfxVolume,
  SFX_TONES,
  type SfxKey,
  sanitizeToneParams,
  sfxBusOf,
} from '../engine/sound/audio.js';
import { ensureContext, getNoise, isMissing, load, warnOnce } from './core.js';
import { st } from './state.js';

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

export interface NoiseBurstOptions {
  dur?: number;
  delay?: number;
  level?: number;
  attack?: number;
  filterType?: BiquadFilterType;
  freqFrom?: number;
  freqTo?: number;
  q?: number;
  rate?: number;
  bus?: AudioBus;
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

/** Безопасный фильтрованный шумовой всплеск (искры, воздух, хлопок, хруст, трещотка). */
export function playNoiseBurst(opts: NoiseBurstOptions = {}): void {
  if (!st.settings.soundOn) return;
  const audioCtx = ensureContext();
  if (!audioCtx) return;
  const noiseBuffer = getNoise();
  if (!noiseBuffer) return;
  const targetBus = st.buses[opts.bus ?? 'sfx'] || st.buses.sfx;
  if (!targetBus) return;

  const dur = Math.max(0.015, Math.min(2.5, Number.isFinite(opts.dur) ? Number(opts.dur) : 0.12));
  const delay = Math.max(0, Math.min(5, Number.isFinite(opts.delay) ? Number(opts.delay) : 0));
  const level = Math.max(0.0002, Math.min(1, Number.isFinite(opts.level) ? Number(opts.level) : 0.1));
  const attack = Math.max(0.003, Math.min(dur * 0.6, Number.isFinite(opts.attack) ? Number(opts.attack) : 0.008));
  const fFrom = Math.max(40, Math.min(18000, Number.isFinite(opts.freqFrom) ? Number(opts.freqFrom) : 900));
  const fTo = Math.max(40, Math.min(18000, Number.isFinite(opts.freqTo) ? Number(opts.freqTo) : fFrom));
  const q = Math.max(0.2, Math.min(18, Number.isFinite(opts.q) ? Number(opts.q) : 1.0));
  const rate = clampPlaybackRate(opts.rate ?? 1, st.pitch);

  try {
    const t = audioCtx.currentTime + delay;
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    src.playbackRate.value = rate;
    const filter = audioCtx.createBiquadFilter();
    filter.type = opts.filterType ?? 'bandpass';
    filter.frequency.setValueAtTime(fFrom, t);
    if (fTo !== fFrom) filter.frequency.exponentialRampToValueAtTime(fTo, t + dur);
    filter.Q.value = q;
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(targetBus);
    const maxOffset = Math.max(0.01, noiseBuffer.duration - 0.5);
    src.start(t, fxRandom() * maxOffset);
    src.stop(t + dur + 0.025);
    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        /* уже отключено */
      }
    };
  } catch (error) {
    warnOnce('noise-burst', 'Шумовой слой пропущен', error);
  }
}

/** Дополнительные шумовые и механические слои поверх базовых тонов SFX_TONES. */
function playSfxTexture(key: SfxKey, rate: number, volume: number, bus: AudioBus): void {
  const v = clampSfxVolume(volume);
  if (v <= 0.001) return;
  switch (key) {
    case 'scrape':
      // Металлический скрежет и треск искр.
      playNoiseBurst({
        dur: 0.16,
        level: 0.13 * v,
        attack: 0.005,
        filterType: 'bandpass',
        freqFrom: 2800 * rate,
        freqTo: 1150 * rate,
        q: 1.8,
        rate,
        bus,
      });
      break;
    case 'high_beam':
      // Короткий сухой щелчок подрулевого переключателя.
      playNoiseBurst({
        dur: 0.018,
        level: 0.075 * v,
        attack: 0.003,
        filterType: 'highpass',
        freqFrom: 2200,
        q: 0.8,
        bus,
      });
      break;
    case 'jump_launch':
      // Взлёт с трамплина: свист набегающего воздуха и разжатие пружин.
      playNoiseBurst({
        dur: 0.22,
        level: 0.095 * v,
        attack: 0.04,
        filterType: 'bandpass',
        freqFrom: 320 * rate,
        freqTo: 1350 * rate,
        q: 1.2,
        rate,
        bus,
      });
      break;
    case 'jump_land':
      // Удар покрышек об асфальт.
      playNoiseBurst({
        dur: 0.12,
        level: 0.14 * v,
        attack: 0.005,
        filterType: 'lowpass',
        freqFrom: 620,
        freqTo: 140,
        q: 0.9,
        bus,
      });
      break;
    case 'near_miss':
      // Допплеровский «вжух» воздуха мимо шлема.
      playNoiseBurst({
        dur: 0.2,
        level: 0.16 * v,
        attack: 0.045,
        filterType: 'bandpass',
        freqFrom: 1350 * rate,
        freqTo: 290 * rate,
        q: 1.4,
        rate,
        bus,
      });
      break;
    case 'jump_overfly':
      // Лёгкий воздушный пролёт над крышей.
      playNoiseBurst({
        dur: 0.13,
        level: 0.09 * v,
        attack: 0.02,
        filterType: 'bandpass',
        freqFrom: 750 * rate,
        freqTo: 1900 * rate,
        q: 1.5,
        rate,
        bus,
      });
      break;
    case 'crash':
      // Грохот удара и россыпь осколков.
      playNoiseBurst({
        dur: 0.34,
        level: 0.22 * v,
        attack: 0.005,
        filterType: 'lowpass',
        freqFrom: 2600,
        freqTo: 220,
        q: 0.8,
        bus,
      });
      playNoiseBurst({
        dur: 0.22,
        delay: 0.05,
        level: 0.11 * v,
        attack: 0.01,
        filterType: 'highpass',
        freqFrom: 3400,
        q: 1.0,
        bus,
      });
      break;
    case 'repair':
      // Характерная трещотка гаечного ключа.
      for (const delay of [0, 0.055, 0.11]) {
        playNoiseBurst({
          dur: 0.024,
          delay,
          level: 0.08 * v,
          attack: 0.003,
          filterType: 'bandpass',
          freqFrom: 3400 * rate,
          freqTo: 1800 * rate,
          q: 2.2,
          bus,
        });
      }
      break;
    case 'refuel':
      // Лёгкое шипение струи бензина и отщёлкивание пистолета в конце.
      playNoiseBurst({
        dur: 0.28,
        level: 0.055 * v,
        attack: 0.04,
        filterType: 'bandpass',
        freqFrom: 650,
        freqTo: 1400,
        q: 2.0,
        bus,
      });
      playNoiseBurst({
        dur: 0.025,
        delay: 0.305,
        level: 0.08 * v,
        attack: 0.003,
        filterType: 'highpass',
        freqFrom: 1800,
        bus,
      });
      break;
    default:
      break;
  }
}

function playSynthSfx(key: SfxKey, opts: PlaySfxOptions, bus: AudioBus): void {
  const rate = clampPlaybackRate(opts.rate ?? 1, 1);
  const volume = clampSfxVolume(opts.volume ?? 1);
  if (volume <= 0.001) return;
  for (const tone of SFX_TONES[key]) {
    playTone({
      ...tone,
      bus,
      freq: tone.freq * rate,
      sweepTo: tone.sweepTo ? tone.sweepTo * rate : 0,
      level: tone.level * volume,
      delay: tone.delay ? tone.delay / Math.max(0.5, rate) : 0,
      filterFrom: tone.filterFrom ? tone.filterFrom * rate : 0,
      filterTo: tone.filterTo ? tone.filterTo * rate : 0,
    });
  }
  playSfxTexture(key, rate, volume, bus);
}

export function playSfx(key: SfxKey, opts: PlaySfxOptions = {}): void {
  if (!st.settings.soundOn || !allowSfx(key, performance.now(), st.lastPlayed)) return;
  const audioCtx = ensureContext();
  const bus = sfxBusOf(key);
  const busNode = st.buses[bus] || st.buses.sfx;
  if (!audioCtx || !busNode) return;
  const fileKey = `sfx:${key}`;
  const buffer = st.buffers.get(fileKey);
  if (!buffer) {
    // Даже если MP3 ещё декодируется, сразу даём процедурный отклик, чтобы первый звук не пропадал.
    if (!isMissing(fileKey)) load(fileKey);
    playSynthSfx(key, opts, bus);
    return;
  }
  try {
    const source = audioCtx.createBufferSource();
    const gain = audioCtx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = clampPlaybackRate(opts.rate ?? 1, st.pitch);
    gain.gain.value = clampSfxVolume(opts.volume ?? 1);
    source.connect(gain);
    gain.connect(busNode);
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
  const left = side !== 'R';
  playNoiseBurst({
    dur: 0.11,
    level: 0.15,
    attack: 0.006,
    filterType: 'bandpass',
    freqFrom: left ? 520 : 610,
    freqTo: left ? 360 : 420,
    q: 0.75,
    rate: (left ? 0.92 : 1.05) * (0.94 + fxRandom() * 0.12),
  });
  playTone({ freq: left ? 92 : 104, sweepTo: 48, dur: 0.09, type: 'sine', level: 0.095 });
}

export function playTone(opts: PlayToneOptions = {}): void {
  if (!st.settings.soundOn) return;
  const audioCtx = ensureContext();
  if (!audioCtx) return;
  const targetBus = st.buses[opts.bus ?? 'sfx'] || st.buses.sfx;
  if (!targetBus) return;

  const { freq, sweepTo, dur, level, delay, filterFrom, filterTo } = sanitizeToneParams(opts, st.pitch);
  const type = opts.type ?? 'sine';
  try {
    const t = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (sweepTo > 0) osc.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const gain = audioCtx.createGain();
    const attack = Math.max(0.003, Math.min(0.02, dur * 0.25));
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let tail: AudioNode = osc;
    let filter: BiquadFilterNode | null = null;
    if (filterFrom > 0) {
      filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFrom, t);
      if (filterTo > 0) filter.frequency.exponentialRampToValueAtTime(filterTo, t + dur);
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

/**
 * Звук физического «пихания / раскачки» мотика: глухой толчок подвески,
 * резонансный прострел глушителя или сбивчивый «захлёб» при спаме не в такт.
 */
export function playPumpSfx(kind: 'normal' | 'resonance' | 'terrain' | 'misfire', boost: number): void {
  if (!st.settings.soundOn) return;
  const b = Math.max(0, Math.min(1, Number.isFinite(boost) ? boost : 0));

  if (kind === 'misfire') {
    playTone({ freq: 115, sweepTo: 62, dur: 0.11, type: 'sawtooth', level: 0.08, filterFrom: 420, filterTo: 160 });
    playNoiseBurst({ dur: 0.06, level: 0.07, filterType: 'lowpass', freqFrom: 360, freqTo: 140 });
    return;
  }

  // Низкий телесный/подвесочный толчок вперёд.
  const baseHz = 84 + b * 36 + (kind === 'terrain' ? 18 : 0);
  playTone({
    freq: baseHz,
    sweepTo: 48 + b * 18,
    dur: kind === 'terrain' ? 0.13 : 0.095,
    type: 'triangle',
    level: kind === 'normal' ? 0.085 : 0.125,
    filterFrom: 340 + b * 220,
    filterTo: 120,
  });

  // В резонансе и на рельефе («продавил») — сочный хлопок/прострел выхлопа.
  if (kind === 'resonance' || kind === 'terrain') {
    const pops = kind === 'terrain' ? [0, 0.068] : [0];
    for (const delay of pops) {
      playNoiseBurst({
        dur: 0.09,
        delay,
        level: kind === 'terrain' ? 0.17 : 0.11 + b * 0.05,
        attack: 0.006,
        filterType: 'bandpass',
        freqFrom: 460 + b * 520 + (kind === 'terrain' ? 160 : 0),
        freqTo: 240 + b * 220,
        q: 1.1,
        rate: (0.88 + b * 0.32) * (0.94 + fxRandom() * 0.12),
      });
    }
  }
}

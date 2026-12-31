/* =========================================================================
 * ЗВУК: ДВИГАТЕЛЬ
 * Голос выбранного байка: петля из файла или плавный процедурный синтез
 * (суб-бас такта, мягкая гармоническая волна, лёгкий выхлопной воздух,
 * сатурация и 24 дБ/окт фильтр глушителя без щелчков и рывков).
 * ========================================================================= */
import { ENGINE_VOICES, engineGain, type EngineVoice } from '../engine/sound/audio.js';
import { getNoise, load, rampParam } from './core.js';
import { st, type EngineSynthHandle } from './state.js';

type WaveKind = 'warm' | 'sport' | 'chug';

const waveCache = new WeakMap<AudioContext, Record<WaveKind, PeriodicWave>>();
let saturationCurve: Float32Array<ArrayBuffer> | null = null;

function getSaturationCurve(): Float32Array<ArrayBuffer> {
  if (saturationCurve) return saturationCurve;
  const n = 512;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const drive = 1.5;
  const norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    // Мягкая асимметричная сатурация выхлопа без резкого цифрового клиппинга.
    curve[i] = Math.tanh((x + 0.06 * x * x) * drive) / norm;
  }
  saturationCurve = curve;
  return curve;
}

function getEngineWave(ctx: AudioContext, kind: WaveKind): PeriodicWave {
  let cached = waveCache.get(ctx);
  if (!cached) {
    const make = (harmonics: readonly number[]): PeriodicWave => {
      const real = new Float32Array(harmonics.length + 1);
      const imag = new Float32Array(harmonics.length + 1);
      for (let i = 0; i < harmonics.length; i++) imag[i + 1] = harmonics[i];
      return ctx.createPeriodicWave(real, imag);
    };
    cached = {
      // Мягкий утилитарный / туристический одноцилиндр (Boxer, Dominar, Avenger)
      warm: make([0.85, 0.44, 0.2, 0.09, 0.035, 0.012]),
      // Более собранный спортивный рык (Pulsar, Dominar 1000RR)
      sport: make([0.78, 0.52, 0.32, 0.16, 0.07, 0.025]),
      // Компактный квадрицикл (Qute)
      chug: make([0.74, 0.34, 0.34, 0.12, 0.08, 0.025]),
    };
    waveCache.set(ctx, cached);
  }
  return cached[kind];
}

function waveKindFor(engineId: string, voice: EngineVoice): WaveKind {
  if (voice.type === 'square') return 'chug';
  if (
    voice.type === 'triangle' ||
    engineId === 'avenger220' ||
    engineId === 'dominar400' ||
    engineId === 'dominar250'
  ) {
    return 'warm';
  }
  return 'sport';
}

function createEngineSynth(
  ctx: AudioContext,
  engineId: string,
  voice: EngineVoice,
  rate: number,
  target: AudioNode
): EngineSynthHandle {
  const sources: AudioScheduledSourceNode[] = [];
  const wave = getEngineWave(ctx, waveKindFor(engineId, voice));
  const baseCutoff = Math.max(210, Math.min(voice.filterHz * 0.44, 520));

  const mix = ctx.createGain();
  mix.gain.value = 0.85;

  // Суб-фундаментал такта сгорания (ровное тёплое тело мотора без тремоло).
  const subOsc = ctx.createOscillator();
  subOsc.type = 'sine';
  subOsc.frequency.value = voice.baseHz * 0.5 * rate;
  const subGain = ctx.createGain();
  subGain.gain.value = 0.46;
  subOsc.connect(subGain);
  subGain.connect(mix);
  subOsc.start();
  sources.push(subOsc);

  // Основная гармоническая волна выхлопа.
  const mainOsc = ctx.createOscillator();
  mainOsc.setPeriodicWave(wave);
  mainOsc.frequency.value = voice.baseHz * rate;
  const mainGain = ctx.createGain();
  mainGain.gain.value = 0.38;
  mainOsc.connect(mainGain);
  mainGain.connect(mix);
  mainOsc.start();
  sources.push(mainOsc);

  // Лёгкий второй слой с мягкой расстройкой для естественного объёма.
  const detuneOsc = ctx.createOscillator();
  detuneOsc.setPeriodicWave(wave);
  detuneOsc.frequency.value = voice.baseHz * rate;
  detuneOsc.detune.value = Math.min(9, voice.detune * 0.45);
  const detuneGain = ctx.createGain();
  detuneGain.gain.value = 0.16;
  detuneOsc.connect(detuneGain);
  detuneGain.connect(mix);
  detuneOsc.start();
  sources.push(detuneOsc);

  // Ровный мягкий воздух выхлопа/впуска.
  let noiseFilter: BiquadFilterNode | null = null;
  let noiseGain: GainNode | null = null;
  const noiseBuffer = getNoise();
  if (noiseBuffer) {
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;
    noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 230 + 180 * rate;
    noiseFilter.Q.value = 0.9;
    noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.08;
    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(mix);
    noiseSource.start();
    sources.push(noiseSource);
  }

  // Цепочка глушителя: мягкая сатурация → обрез суб-гула → резонанс банки → двойной ФНЧ (24 дБ/окт).
  const shaper = ctx.createWaveShaper();
  shaper.curve = getSaturationCurve();
  shaper.oversample = '2x';

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 36;
  hp.Q.value = 0.7;

  const bodyEq = ctx.createBiquadFilter();
  bodyEq.type = 'peaking';
  bodyEq.frequency.value = Math.max(120, Math.min(230, voice.baseHz * 1.6));
  bodyEq.Q.value = 1.0;
  bodyEq.gain.value = 2.8;

  const lp1 = ctx.createBiquadFilter();
  lp1.type = 'lowpass';
  lp1.frequency.value = Math.max(170, baseCutoff * rate);
  lp1.Q.value = 0.7;

  const lp2 = ctx.createBiquadFilter();
  lp2.type = 'lowpass';
  lp2.frequency.value = Math.max(230, baseCutoff * rate * 1.35);
  lp2.Q.value = 0.5;

  const trim = ctx.createGain();
  trim.gain.value = 1.0;

  mix.connect(shaper);
  shaper.connect(hp);
  hp.connect(bodyEq);
  bodyEq.connect(lp1);
  lp1.connect(lp2);
  lp2.connect(trim);
  trim.connect(target);

  return {
    sources,
    subOsc,
    mainOsc,
    detuneOsc,
    noiseFilter,
    noiseGain,
    bodyEq,
    lp1,
    lp2,
    trim,
    baseCutoff,
  };
}

export function stopEngine(fade = 0): void {
  const stopAt = st.ctx ? st.ctx.currentTime + fade : 0;
  const stopNode = (node: AudioScheduledSourceNode): void => {
    try {
      node.stop(stopAt);
    } catch {
      /* уже остановлен */
    }
  };
  if (st.engineSource) stopNode(st.engineSource);
  if (st.engineSynth) {
    for (const src of st.engineSynth.sources) stopNode(src);
  }
  if (st.electricOsc) stopNode(st.electricOsc);
  st.engineSource = null;
  st.engineSynth = null;
  st.electricOsc = null;
  st.electricGain = null;
  st.engineSourceKey = '';
  const level = st.engineLevel;
  if (level && st.ctx) {
    rampParam(level.gain, 0, Math.max(0.1, fade || 0.1));
    const old = level;
    window.setTimeout(
      () => {
        try {
          old.disconnect();
        } catch {
          /* нет подключения */
        }
      },
      Math.ceil(Math.max(0.1, fade) * 1000) + 80
    );
  }
  st.engineLevel = null;
}

export function refreshEngine(): void {
  if (!st.ctx || !st.inRun || !st.engineId) return;
  const engineBus = st.buses.engine;
  if (!engineBus) return;
  const key = `engine:${st.engineId}`;
  const buffer = st.buffers.get(key);
  if (
    (buffer && st.engineSourceKey === key && st.engineSource) ||
    (!buffer && st.engineSourceKey === `fallback:${st.engineId}` && st.engineSynth)
  ) {
    return;
  }
  stopEngine();
  const voice = ENGINE_VOICES[st.engineId] || ENGINE_VOICES.ns125;
  st.engineVoice = voice;
  const level = st.ctx.createGain();
  level.gain.value = 0;
  level.connect(engineBus);
  st.engineLevel = level;
  if (buffer) {
    const source = st.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = st.lastRate;
    source.connect(level);
    source.start();
    st.engineSource = source;
    st.engineSourceKey = key;
  } else {
    st.engineSynth = createEngineSynth(st.ctx, st.engineId, voice, st.lastRate, level);
    if (voice.electricHz) {
      const osc = st.ctx.createOscillator();
      const gain = st.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = voice.electricHz * st.lastRate;
      gain.gain.value = 0.006;
      osc.connect(gain);
      gain.connect(level);
      osc.start();
      st.electricOsc = osc;
      st.electricGain = gain;
    }
    st.engineSourceKey = `fallback:${st.engineId}`;
    load(key);
  }
  level.gain.setTargetAtTime(engineGain(st.lastRpmFrac), st.ctx.currentTime, 0.14);
}

export function modulateEngine(rate: number, gain: number, gas = st.lastGas, overdrive = 0, tunnel = 0): void {
  st.lastRate = rate;
  if (!st.ctx || !st.engineLevel) return;
  const now = st.ctx.currentTime;
  const od = Math.max(0, Math.min(1, overdrive));
  const tun = Math.max(0, Math.min(1, tunnel));
  // setTargetAtTime даёт непрерывную экспоненциальную огибающую без cancel/ramp-щелчков.
  st.engineLevel.gain.setTargetAtTime(Number.isFinite(gain) ? gain * (1 + 0.14 * od + 0.12 * tun) : 0, now, 0.14);
  if (st.engineSource) st.engineSource.playbackRate.setTargetAtTime(rate, now, 0.08);
  const synth = st.engineSynth;
  const voice = st.engineVoice;
  if (synth && voice) {
    const rpm = Math.max(0, Math.min(1, st.lastRpmFrac));
    const throttleCut = (gas ? 1.08 : 0.76) * (1 + 0.24 * od + 0.12 * tun);
    const cutoff = Math.max(170, Math.min(1150, synth.baseCutoff * rate * throttleCut));
    synth.subOsc.frequency.setTargetAtTime(voice.baseHz * 0.5 * rate, now, 0.09);
    synth.mainOsc.frequency.setTargetAtTime(voice.baseHz * rate, now, 0.09);
    synth.detuneOsc.frequency.setTargetAtTime(voice.baseHz * rate, now, 0.09);
    // В тоннеле резонирует мид-бас выхлопа — сразу слышен вход под свод.
    synth.bodyEq.gain.setTargetAtTime(2.8 + 5.2 * tun, now, 0.18);
    synth.lp1.frequency.setTargetAtTime(cutoff, now, 0.11);
    synth.lp2.frequency.setTargetAtTime(cutoff * 1.35, now, 0.11);
    // Сглаживаем перепад громкости при смене передач, чтобы мотор не проваливался и не «перезапускался».
    const trimTarget = (1.35 - 0.68 * rpm) * (gas ? 1.0 : 0.82);
    synth.trim.gain.setTargetAtTime(trimTarget, now, 0.13);
    if (synth.noiseFilter) synth.noiseFilter.frequency.setTargetAtTime(220 + 210 * rate + 180 * od, now, 0.1);
    if (synth.noiseGain) {
      synth.noiseGain.gain.setTargetAtTime((gas ? 0.08 : 0.05) + 0.09 * rpm + 0.065 * od + 0.03 * tun, now, 0.12);
    }
  }
  if (st.electricOsc && voice?.electricHz) {
    st.electricOsc.frequency.setTargetAtTime(voice.electricHz * rate, now, 0.09);
    if (st.electricGain) st.electricGain.gain.setTargetAtTime(0.004 + 0.01 * st.lastRpmFrac, now, 0.12);
  }
}

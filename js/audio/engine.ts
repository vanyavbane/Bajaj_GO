/* =========================================================================
 * ЗВУК: ДВИГАТЕЛЬ
 * Голос выбранного байка: петля из файла или запасные осцилляторы, у
 * электрических — свой тон. Тон и громкость — от оборотов коробки.
 * ========================================================================= */
import { ENGINE_VOICES, engineGain } from '../engine/sound/audio.js';
import { load, rampParam } from './core.js';
import { st } from './state.js';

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
  for (const osc of st.engineOscs) stopNode(osc);
  if (st.electricOsc) stopNode(st.electricOsc);
  st.engineSource = null;
  st.engineOscs = [];
  st.electricOsc = null;
  st.electricGain = null;
  st.engineFilter = null;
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
  if (st.engineSourceKey === key && (st.engineSource || st.engineOscs.length)) return;
  stopEngine();
  const voice = ENGINE_VOICES[st.engineId] || ENGINE_VOICES.ns125;
  st.engineVoice = voice;
  const level = st.ctx.createGain();
  level.gain.value = 0;
  level.connect(engineBus);
  st.engineLevel = level;
  const buffer = st.buffers.get(key);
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
    const filter = st.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = voice.filterHz;
    filter.connect(level);
    st.engineFilter = filter;
    for (const detune of [0, voice.detune]) {
      const osc = st.ctx.createOscillator();
      osc.type = voice.type;
      osc.frequency.value = voice.baseHz * st.lastRate;
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start();
      st.engineOscs.push(osc);
    }
    if (voice.electricHz) {
      const osc = st.ctx.createOscillator();
      const gain = st.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = voice.electricHz * st.lastRate;
      gain.gain.value = 0.016;
      osc.connect(gain);
      gain.connect(level);
      osc.start();
      st.electricOsc = osc;
      st.electricGain = gain;
    }
    st.engineSourceKey = `fallback:${st.engineId}`;
    load(key);
  }
  rampParam(level.gain, engineGain(st.lastRpmFrac), 0.25);
}

export function modulateEngine(rate: number, gain: number): void {
  st.lastRate = rate;
  if (!st.ctx || !st.engineLevel) return;
  const now = st.ctx.currentTime;
  rampParam(st.engineLevel.gain, gain, 0.12);
  if (st.engineSource) rampParam(st.engineSource.playbackRate, rate, 0.06);
  for (const osc of st.engineOscs) {
    if (st.engineVoice) rampParam(osc.frequency, st.engineVoice.baseHz * rate, 0.06);
  }
  if (st.engineFilter && st.engineVoice) {
    st.engineFilter.frequency.setTargetAtTime(st.engineVoice.filterHz * rate, now, 0.08);
  }
  if (st.electricOsc && st.engineVoice?.electricHz) {
    st.electricOsc.frequency.setTargetAtTime(st.engineVoice.electricHz * rate, now, 0.08);
    if (st.electricGain) st.electricGain.gain.setTargetAtTime(0.008 + 0.02 * st.lastRpmFrac, now, 0.1);
  }
}

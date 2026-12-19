/* =========================================================================
 * ЗВУК: ПОГОДА
 * Петля дождя по силе осадков и гром разной высоты.
 * ========================================================================= */
import { rainSoundGain, thunderFile, thunderRate } from '../engine/sound/audio.js';
import { makeLoop } from './ambient.js';
import { getNoise, load, rampParam } from './core.js';
import { st } from './state.js';

export function refreshRain(): void {
  if (!st.ctx || !st.inRun || st.rainWanted <= 0) return;
  if (st.rainLoop) {
    rampParam(st.rainLoop.gain.gain, rainSoundGain(st.rainWanted), 2.2);
    return;
  }
  const fileKey = 'weather:rain_loop';
  const buffer = st.buffers.get(fileKey);
  if (!buffer) {
    load(fileKey);
    const weatherBus = st.buses.weather;
    if (!weatherBus) return;
    const source = st.ctx.createBufferSource();
    source.buffer = getNoise();
    source.loop = true;
    const filter = st.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2600;
    const gain = st.ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(weatherBus);
    source.start();
    st.rainLoop = { source, gain };
  } else {
    st.rainLoop = makeLoop(fileKey, 'weather', 0);
  }
  if (st.rainLoop) rampParam(st.rainLoop.gain.gain, rainSoundGain(st.rainWanted), 2.2);
}

export function setRain(level: number): void {
  st.rainWanted = Math.max(0, Math.min(1, Number(level) || 0));
  if (!st.ctx || !st.inRun || !st.active) {
    if (st.rainLoop && st.ctx) {
      rampParam(st.rainLoop.gain.gain, 0, 0.3);
      try {
        st.rainLoop.source.stop(st.ctx.currentTime + 0.35);
      } catch {
        /* уже остановлен */
      }
      st.rainLoop = null;
    }
    return;
  }
  if (st.rainWanted <= 0) {
    if (st.rainLoop) {
      rampParam(st.rainLoop.gain.gain, 0, 2.5);
      try {
        st.rainLoop.source.stop(st.ctx.currentTime + 2.6);
      } catch {
        /* уже остановлен */
      }
      st.rainLoop = null;
    }
    return;
  }
  refreshRain();
}

export function playThunder(): void {
  if (!st.settings.soundOn || !st.ctx || !st.inRun || !st.active || st.thunderSource) return;
  const weatherBus = st.buses.weather;
  if (!weatherBus) return;
  const key = `weather:${thunderFile()}`;
  const buffer = st.buffers.get(key);
  if (!buffer) load(key);
  const now = st.ctx.currentTime;
  const source = st.ctx.createBufferSource();
  source.buffer = buffer || getNoise();
  if (!source.buffer) return;
  source.playbackRate.value = buffer ? thunderRate() : 1;
  const filter = st.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(buffer ? 900 : 340, now);
  filter.frequency.exponentialRampToValueAtTime(buffer ? 260 : 90, now + 2.2);
  const gain = st.ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(buffer ? 0.7 : 0.14, now + 0.28);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(weatherBus);
  source.onended = () => {
    st.thunderSource = null;
    try {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    } catch {
      /* уже отключено */
    }
  };
  source.start(now);
  source.stop(now + 2.25);
  st.thunderSource = source;
}

/* =========================================================================
 * ЗВУК: ОКРУЖЕНИЕ
 * Петли города (день и ночь) и ветер; громкость ветра — от скорости.
 * ========================================================================= */
import { CITY_HUM, windGain, type AudioBus } from '../engine/sound/audio.js';
import { getNoise, isMissing, load, smoothParam } from './core.js';
import { st, type AudioLoopHandle } from './state.js';

export function makeLoop(
  key: string,
  bus: AudioBus,
  gainValue: number,
  fallbackBuffer: AudioBuffer | null = null,
  filterHz = 0
): AudioLoopHandle | null {
  if (!st.ctx) return null;
  const busNode = st.buses[bus];
  if (!busNode) return null;
  const source = st.ctx.createBufferSource();
  const buffer = st.buffers.get(key);
  source.buffer = buffer || fallbackBuffer;
  if (!source.buffer) return null;
  source.loop = true;
  const gain = st.ctx.createGain();
  gain.gain.value = 0;
  let filter: BiquadFilterNode | null = null;
  if (filterHz) {
    filter = st.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterHz;
    source.connect(filter);
    filter.connect(gain);
  } else {
    source.connect(gain);
  }
  gain.connect(busNode);
  source.onended = () => {
    try {
      source.disconnect();
      if (filter) filter.disconnect();
      gain.disconnect();
    } catch {
      /* уже отключено */
    }
  };
  source.start();
  if (gainValue > 0) smoothParam(gain.gain, gainValue, 0.18);
  return { source, gain };
}

export function refreshAmbient(): void {
  if (!st.ctx || !st.inRun) return;
  for (const key of ['city_day', 'city_night'] as const) {
    const fileKey = `ambient:${key}`;
    let loop = st.cityLoops[key] || null;
    const hum = isMissing(fileKey) ? CITY_HUM[key] : null;
    if (!loop && (hum || st.buffers.has(fileKey))) {
      loop = hum ? makeLoop(fileKey, 'ambient', 0, getNoise(), hum.filterHz) : makeLoop(fileKey, 'ambient', 0);
      if (loop) st.cityLoops[key] = loop;
    }
    if (!st.buffers.has(fileKey)) load(fileKey);
    if (loop) smoothParam(loop.gain.gain, (key === 'city_night' ? st.night : !st.night) ? (hum?.gain ?? 0.5) : 0, 0.6);
  }
  const windKey = 'ambient:wind_high_speed';
  if (!st.windLoop && st.buffers.has(windKey)) st.windLoop = makeLoop(windKey, 'ambient', 0);
  if (!st.buffers.has(windKey)) load(windKey);
  if (st.windLoop) smoothParam(st.windLoop.gain.gain, windGain(st.lastSpeed), 0.12);
}

export function stopAmbient(): void {
  const stopAll = (loop: AudioLoopHandle | null | undefined): void => {
    if (!loop || !st.ctx) return;
    smoothParam(loop.gain.gain, 0, 0.08);
    try {
      loop.source.stop(st.ctx.currentTime + 0.35);
    } catch {
      /* уже остановлен */
    }
  };
  stopAll(st.cityLoops.city_day);
  stopAll(st.cityLoops.city_night);
  stopAll(st.windLoop);
  st.cityLoops.city_day = null;
  st.cityLoops.city_night = null;
  st.windLoop = null;
}

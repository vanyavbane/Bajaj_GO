/* =========================================================================
 * ЗВУК: ОКРУЖЕНИЕ
 * Петли города (день и ночь) и ветер; громкость ветра — от скорости.
 * ========================================================================= */
import {
  windGain,
} from '../engine/sound/audio.ts';
import { load, rampParam } from './core.js';
import { st } from './state.js';

export function makeLoop(key, bus, gainValue, fallbackBuffer = null) {
  const source = st.ctx.createBufferSource();
  const buffer = st.buffers.get(key);
  source.buffer = buffer || fallbackBuffer;
  if (!source.buffer) return null;
  source.loop = true;
  const gain = st.ctx.createGain();
  gain.gain.value = 0;
  source.connect(gain);
  gain.connect(st.buses[bus]);
  source.start();
  rampParam(gain.gain, gainValue, 0.5);
  return { source, gain };
}

export function refreshAmbient() {
  if (!st.ctx || !st.inRun) return;
  for (const key of ['city_day', 'city_night']) {
    const fileKey = `ambient:${key}`;
    let loop = st.cityLoops[key];
    if (!loop && st.buffers.has(fileKey)) {
      loop = makeLoop(fileKey, 'ambient', 0);
      if (loop) st.cityLoops[key] = loop;
    }
    if (!st.buffers.has(fileKey)) load(fileKey);
    if (loop) rampParam(loop.gain.gain, (key === 'city_night' ? st.night : !st.night) ? 0.5 : 0, 1.8);
  }
  const windKey = 'ambient:wind_high_speed';
  if (!st.windLoop && st.buffers.has(windKey)) st.windLoop = makeLoop(windKey, 'ambient', 0);
  if (!st.buffers.has(windKey)) load(windKey);
  if (st.windLoop) rampParam(st.windLoop.gain.gain, windGain(st.lastSpeed), 0.2);
}

export function stopAmbient() {
  const stopAll = (loop) => {
    if (!loop || !st.ctx) return;
    rampParam(loop.gain.gain, 0, 0.3);
    try { loop.source.stop(st.ctx.currentTime + 0.35); } catch { /* уже остановлен */ }
  };
  stopAll(st.cityLoops.city_day);
  stopAll(st.cityLoops.city_night);
  stopAll(st.windLoop);
  st.cityLoops.city_day = null;
  st.cityLoops.city_night = null;
  st.windLoop = null;
}

/* =========================================================================
 * ЗВУК: ЯДРО
 * AudioContext создаётся только после первого жеста. Шины: master и игровые
 * (двигатель, окружение, погода) через общий gameplayGain. Файлы грузятся
 * лениво и кэшируются; отсутствующий MP3 никогда не роняет игру.
 * ========================================================================= */
import {
  AUDIO_BUS_KEYS,
  AUDIO_FILES,
  saveAudioSettings,
} from '../engine/sound/audio.ts';
import { G } from '../state.js';
import { st } from './state.js';

const GAMEPLAY_BUSES = ['engine', 'ambient', 'weather'];

export function getStorage() {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem: () => {} };
  }
}

export function warnOnce(key, message, error) {
  if (st.warned.has(key)) return;
  st.warned.add(key);
  console.warn(`[bajaj audio] ${message}`, error || '');
}

export function ensureContext() {
  if (st.ctx) {
    if (st.ctx.state === 'suspended') st.ctx.resume().catch(() => {});
    return st.ctx;
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) {
    warnOnce('no-webaudio', 'WebAudio недоступен — игра работает без звука');
    return null;
  }
  try {
    st.ctx = new Ctx();
    st.master = st.ctx.createGain();
    st.master.gain.value = st.settings.soundOn ? st.settings.master / 100 : 0;
    st.master.connect(st.ctx.destination);
    st.gameplayGain = st.ctx.createGain();
    st.gameplayGain.gain.value = st.active ? 1 : 0;
    st.gameplayGain.connect(st.master);
    st.buses.master = st.master;
    for (const bus of AUDIO_BUS_KEYS) {
      if (bus === 'master') continue;
      const node = st.ctx.createGain();
      node.gain.value = st.settings[bus] / 100;
      node.connect(GAMEPLAY_BUSES.includes(bus) ? st.gameplayGain : st.master);
      st.buses[bus] = node;
    }
  } catch (error) {
    warnOnce('audio-context', 'Не удалось создать AudioContext — игра работает без звука', error);
    st.ctx = null;
    st.master = null;
    st.gameplayGain = null;
    return null;
  }
  return st.ctx;
}

export function rampParam(param, target, duration = 0.1) {
  if (!param || !st.ctx) return;
  const value = Number.isFinite(target) ? target : 0;
  const now = st.ctx.currentTime;
  if (typeof param.cancelAndHoldAtTime === 'function') {
    param.cancelAndHoldAtTime(now);
  } else {
    const current = Number.isFinite(param.value) ? param.value : 0;
    param.cancelScheduledValues(now);
    param.setValueAtTime(current, now);
  }
  param.linearRampToValueAtTime(value, now + Math.max(0.01, duration));
}

export function applySettings() {
  G.soundMuted = !st.settings.soundOn;
  if (!st.ctx) return;
  rampParam(st.master.gain, st.settings.soundOn ? st.settings.master / 100 : 0, 0.1);
  for (const bus of AUDIO_BUS_KEYS) {
    if (bus !== 'master' && st.buses[bus]) rampParam(st.buses[bus].gain, st.settings[bus] / 100, 0.1);
  }
}

export function persist() {
  saveAudioSettings(st.storage, st.settings);
  applySettings();
}

export function load(key) {
  if (st.buffers.has(key)) return Promise.resolve(st.buffers.get(key));
  if (st.pending.has(key)) return st.pending.get(key);
  const url = AUDIO_FILES[key];
  if (!url || st.failed.has(key)) return Promise.resolve(null);
  const promise = (async () => {
    const audioCtx = ensureContext();
    if (!audioCtx) return null;
    try {
      const response = await fetch(url, { cache: 'force-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = await response.arrayBuffer();
      const decoded = await new Promise((resolve, reject) => {
        const result = audioCtx.decodeAudioData(bytes, resolve, reject);
        if (result && typeof result.then === 'function') result.then(resolve, reject);
      });
      if (!decoded) throw new Error('decodeAudioData вернул пустой буфер');
      st.buffers.set(key, decoded);
      afterLoad(key);
      return decoded;
    } catch (error) {
      st.failed.add(key);
      warnOnce(key, `Файл ${url} не загружен — этот звук пропущен`, error);
      return null;
    } finally {
      st.pending.delete(key);
    }
  })();
  st.pending.set(key, promise);
  return promise;
}

/** Подписчики на загрузку файла: index.js обновляет двигатель, окружение и дождь. */
const loadedListeners = [];

export function onBufferLoaded(fn) {
  loadedListeners.push(fn);
}

function afterLoad(key) {
  if (!st.ctx && !ensureContext()) return;
  for (const fn of loadedListeners) fn(key);
}

export function getNoise() {
  if (st.noiseBuffer || !st.ctx) return st.noiseBuffer;
  const length = Math.floor(st.ctx.sampleRate * 2);
  st.noiseBuffer = st.ctx.createBuffer(1, length, st.ctx.sampleRate);
  const data = st.noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return st.noiseBuffer;
}

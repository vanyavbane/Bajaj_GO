/* =========================================================================
 * ЗВУК: ЯДРО
 * AudioContext создаётся только после первого жеста. Шины: master и игровые
 * (двигатель, окружение, погода) через общий gameplayGain. Файлы грузятся
 * лениво и кэшируются; отсутствующий MP3 никогда не роняет игру.
 * ========================================================================= */
import { AUDIO_BUS_KEYS, AUDIO_FILES, saveAudioSettings } from '../engine/sound/audio.js';
import { writeStorage } from '../storage.js';
import { st } from './state.js';
import { fxRandom } from '../engine/random.js';

const GAMEPLAY_BUSES = new Set<string>(['engine', 'ambient', 'weather']);

export function warnOnce(key: string, message: string, error?: unknown): void {
  if (st.warned.has(key)) return;
  st.warned.add(key);
  console.warn(`[bajaj audio] ${message}`, error || '');
}

export function ensureContext(): AudioContext | null {
  if (st.ctx) {
    if (st.ctx.state === 'suspended') st.ctx.resume().catch(() => {});
    return st.ctx;
  }
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  const Ctx = window.AudioContext || win.webkitAudioContext;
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
      node.connect(GAMEPLAY_BUSES.has(bus) ? st.gameplayGain : st.master);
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

export function rampParam(param: AudioParam | null | undefined, target: number, duration = 0.1): void {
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

/** Плавная экспоненциальная огибающая без cancel/ramp-щелчков и провалов. */
export function smoothParam(param: AudioParam | null | undefined, target: number, timeConstant = 0.1): void {
  if (!param || !st.ctx) return;
  const value = Number.isFinite(target) ? target : 0;
  param.setTargetAtTime(value, st.ctx.currentTime, Math.max(0.005, timeConstant));
}

export function applySettings(): void {
  if (!st.ctx || !st.master) return;
  rampParam(st.master.gain, st.settings.soundOn ? st.settings.master / 100 : 0, 0.1);
  for (const bus of AUDIO_BUS_KEYS) {
    const node = st.buses[bus];
    if (bus !== 'master' && node) rampParam(node.gain, st.settings[bus] / 100, 0.1);
  }
}

export function persist(): void {
  saveAudioSettings({ setItem: writeStorage }, st.settings);
  applySettings();
}

/** Файла точно нет: его не запрашиваем, вместо него играет синтез. */
export function isMissing(key: string): boolean {
  const url = AUDIO_FILES[key];
  return !url || st.failed.has(key) || (__SOUND_FILES__ !== null && !__SOUND_FILES__.includes(url));
}

export function load(key: string): Promise<AudioBuffer | null> {
  const cached = st.buffers.get(key);
  if (cached) return Promise.resolve(cached);
  const inflight = st.pending.get(key);
  if (inflight) return inflight;
  const url = AUDIO_FILES[key];
  if (!url || isMissing(key)) return Promise.resolve(null);
  const promise = (async (): Promise<AudioBuffer | null> => {
    const audioCtx = ensureContext();
    if (!audioCtx) return null;
    try {
      const response = await fetch(url, { cache: 'force-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = await response.arrayBuffer();
      const decoded = await new Promise<AudioBuffer>((resolve, reject) => {
        const result = audioCtx.decodeAudioData(bytes, resolve, reject);
        if (result && typeof result.then === 'function') result.then(resolve, reject);
      });
      if (!decoded) throw new Error('decodeAudioData вернул пустой буфер');
      st.buffers.set(key, decoded);
      afterLoad(key);
      return decoded;
    } catch (error) {
      st.failed.add(key);
      warnOnce(key, `Файл ${url} не загружен — вместо него синтез`, error);
      // Город ждал файл молча; двигатель и дождь уже звучат синтезом.
      if (key.startsWith('ambient:')) afterLoad(key);
      return null;
    } finally {
      st.pending.delete(key);
    }
  })();
  st.pending.set(key, promise);
  return promise;
}

const loadedListeners: Array<(key: string) => void> = [];

export function onBufferLoaded(fn: (key: string) => void): void {
  loadedListeners.push(fn);
}

function afterLoad(key: string): void {
  if (!st.ctx && !ensureContext()) return;
  for (const fn of loadedListeners) fn(key);
}

/** Готовит процедурный дождевой буфер заранее, пока игрок ещё не едет. */
export function prepareRainNoise(): void {
  if (st.ctx) getRainNoise(st.ctx);
}

export function getNoise(): AudioBuffer | null {
  if (st.noiseBuffer || !st.ctx) return st.noiseBuffer;
  const length = Math.floor(st.ctx.sampleRate * 4);
  st.noiseBuffer = st.ctx.createBuffer(1, length, st.ctx.sampleRate);
  const data = st.noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = fxRandom() * 2 - 1;
  return st.noiseBuffer;
}

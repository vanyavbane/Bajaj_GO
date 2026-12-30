/* =========================================================================
 * ЗВУК
 * -------------------------------------------------------------------------
 * Заезд (старт, конец, кадр: обороты → тон двигателя, ветер, день/ночь),
 * громкости и подписки страницы. Разовые звуки — sfx.ts, дождь и гром —
 * weather.ts, чистые формулы и настройки — js/engine/sound/audio.ts.
 * ========================================================================= */
import { isWalkerBike } from '../engine/ride/walker.js';
import {
  AUDIO_FILES,
  type AudioBus,
  type AudioSettings,
  clampPercent,
  DEFAULT_AUDIO_SETTINGS,
  engineGain,
  engineRate,
  readAudioSettings,
  windGain,
} from '../engine/sound/audio.js';
import type { BikeStats } from '../game-state.d.ts';
import { readStorage } from '../storage.js';
import { refreshAmbient, stopAmbient } from './ambient.js';
import { applySettings, ensureContext, load, onBufferLoaded, persist, prepareRainNoise, smoothParam } from './core.js';
import { modulateEngine, refreshEngine, stopEngine } from './engine.js';
import { playSfx, setHorn } from './sfx.js';
import { st } from './state.js';
import { refreshRain, setRain } from './weather.js';

/** Двигатель и ветер подстраиваются не чаще, мс. */
const MODULATE_EVERY_MS = 33;

/** Слышен ли заезд: на паузе, в окнах и в меню двигатель, город и погода молчат. */
export function setRideSound(active: boolean): void {
  if (!active) setHorn(false);
  if (st.active === active) return;
  st.active = active;
  if (!st.gameplayGain) return;
  smoothParam(st.gameplayGain.gain, active ? 1 : 0, 0.07);
  if (!active && st.engineLevel) smoothParam(st.engineLevel.gain, 0, 0.07);
}

export function startRunSound(bike: BikeStats, nightish: boolean): void {
  ensureContext();
  // В sounds/weather нет rain_loop.mp3: заранее строим fallback, а не в кадре первого дождя.
  prepareRainNoise();
  st.inRun = true;
  st.engineId = isWalkerBike(bike) ? '' : bike.id;
  st.night = nightish;
  st.lastSpeed = 0;
  st.lastRpmFrac = 0;
  st.lastGear = 0;
  st.lastRate = 1;
  st.lastGas = false;
  st.boostUntil = 0;
  setRideSound(true);
  if (st.engineId) refreshEngine();
  else stopEngine(0.1);
  refreshAmbient();
  // Эффекты и погода — заранее: файл, который начали грузить в момент удара, опоздает.
  for (const key of Object.keys(AUDIO_FILES)) if (/^(sfx|weather):/.test(key)) load(key);
}

export function stopRunSound(): void {
  st.inRun = false;
  setRideSound(false);
  stopEngine(0.4);
  stopAmbient();
  setRain(0);
}

/** Кадр заезда: что слышно сейчас. */
export function updateRunSound(ride: {
  /** Скорость набегающего воздуха, км/ч: по ней шумит ветер. */
  airKmh: number;
  gas: boolean;
  night: boolean;
  rpmFrac: number;
  gear: number;
}): void {
  const nowMs = performance.now();
  if (!st.ctx || nowMs - st.lastModAt < MODULATE_EVERY_MS) return;
  st.lastModAt = nowMs;
  st.lastSpeed = ride.airKmh;
  st.lastRpmFrac = ride.rpmFrac;
  st.lastGear = ride.gear;
  if (ride.gas && !st.lastGas) st.boostUntil = nowMs + 100;
  st.lastGas = ride.gas;
  const boost = ride.gas || nowMs < st.boostUntil ? 1.08 : 1;
  if (st.engineId) modulateEngine(engineRate(ride.rpmFrac) * boost, engineGain(ride.rpmFrac), ride.gas);
  if (st.windLoop) st.windLoop.gain.gain.setTargetAtTime(windGain(ride.airKmh), st.ctx.currentTime, 0.12);
  if (ride.night !== st.night) {
    st.night = ride.night;
    refreshAmbient();
  }
}

export function soundSettings(): Readonly<AudioSettings> {
  return st.settings;
}

export function setVolume(bus: AudioBus, value: number): void {
  st.settings[bus] = clampPercent(value, DEFAULT_AUDIO_SETTINGS[bus]);
  persist();
}

export function toggleSound(): void {
  st.settings.soundOn = !st.settings.soundOn;
  persist();
}

export function resetSound(): void {
  st.settings = { ...DEFAULT_AUDIO_SETTINGS };
  persist();
}

/** Снимок для отладки и проверок (window.__bajaj). */
export function soundSnapshot() {
  return {
    settings: { ...st.settings },
    contextState: st.ctx ? st.ctx.state : 'none',
    active: st.active,
    inRun: st.inRun,
    engineId: st.engineId,
    engineSourceKey: st.engineSourceKey,
    gear: st.lastGear,
    rpmFrac: st.lastRpmFrac,
    rate: st.lastRate,
    buffers: st.buffers.size,
    failed: [...st.failed],
    rain: st.rainWanted,
    thunder: Boolean(st.thunderSource),
    night: st.night,
    city: Boolean(st.cityLoops.city_day || st.cityLoops.city_night),
  };
}

/** Любая кнопка щёлкает, кроме тех, у кого свой звук (data-silent). */
function clickSound(event: MouseEvent): void {
  if (!(event.target instanceof Element)) return;
  const el = event.target.closest('wa-button, button, [role="button"], .ctrl');
  if (el && !el.closest('[data-silent]')) playSfx('click');
}

export function initAudio(): void {
  st.settings = readAudioSettings({ getItem: readStorage });
  applySettings();
  onBufferLoaded((key) => {
    if (key === `engine:${st.engineId}`) refreshEngine();
    if (key.startsWith('ambient:')) refreshAmbient();
    if (key === 'weather:rain_loop') refreshRain();
  });

  // Браузер даёт звук только после первого жеста.
  for (const event of ['pointerdown', 'touchend', 'keydown'] as const) {
    document.addEventListener(event, () => ensureContext(), { capture: true, passive: true });
  }
  document.addEventListener('click', clickSound, true);
  // Кадры в свёрнутой вкладке не идут: без этого двигатель гудел бы дальше на одной ноте.
  document.addEventListener('visibilitychange', () => {
    if (!st.ctx) return;
    if (document.visibilityState === 'hidden') st.ctx.suspend().catch(() => {});
    else st.ctx.resume().catch(() => {});
  });
}

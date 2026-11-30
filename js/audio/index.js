/* =========================================================================
 * ЗВУК (AudioManager)
 * Состояния заезда, кадр (обороты → тон двигателя, ветер, день/ночь) и API
 * G.audio. Чистые формулы и настройки — js/engine/sound/audio.ts.
 *
 *   state.js   — общее состояние
 *   core.js    — контекст, шины, громкость, загрузка файлов, шум
 *   engine.js  — двигатель
 *   ambient.js — город и ветер
 *   weather.js — дождь и гром
 *   sfx.js     — эффекты и тоны
 * ========================================================================= */
import {
  DEFAULT_AUDIO_SETTINGS,
  clampPercent,
  engineGain,
  engineRate,
  windGain,
  readAudioSettings,
} from '../engine/sound/audio.ts';
import { G } from '../state.js';
import { applySettings, ensureContext, getStorage, load, onBufferLoaded, persist, rampParam } from './core.js';
import { modulateEngine, refreshEngine, stopEngine } from './engine.js';
import { refreshAmbient, stopAmbient } from './ambient.js';
import { playThunder, refreshRain, setRain } from './weather.js';
import { isWalkerBike } from '../engine/ride/walker.ts';
import { playFootstep, playSfx, playTone } from './sfx.js';
import { st } from './state.js';

export function initAudio() {
  st.storage = getStorage();
  st.settings = readAudioSettings(st.storage);

  /** Загруженный файл сразу встаёт на место: двигатель, окружение, дождь. */
  onBufferLoaded((key) => {
    if (key === `engine:${st.engineId}`) refreshEngine();
    if (key.startsWith('ambient:')) refreshAmbient();
    if (key === 'weather:rain_loop' && st.rainWanted > 0) refreshRain();
  });

  function setGameplayActive(value) {
    const next = !!value && !st.paused;
    if (st.active === next) return;
    st.active = next;
    if (!st.ctx) return;
    rampParam(st.gameplayGain.gain, st.active ? 1 : 0, 0.2);
    if (!st.active && st.engineLevel) rampParam(st.engineLevel.gain, 0, 0.2);
    if (!st.active && st.rainLoop) rampParam(st.rainLoop.gain.gain, 0, 0.2);
  }

  function startRun(bikeId, nightish = false) {
    ensureContext();
    st.inRun = true;
    st.paused = false;
    st.active = true;
    const bike = G.bikeCatalog && G.bikeCatalog.find(b => b.id === bikeId);
    const walker = isWalkerBike(bike);
    if (walker) {
      // У пешего варианта нет мотора: ни файла, ни запасных осцилляторов.
      stopEngine(0.1);
      st.engineId = '';
    } else {
      st.engineId = bikeId || G.selectedBikeId || 'boxer100es';
    }
    st.night = !!nightish;
    st.lastSpeed = 0;
    st.lastMaxSpeed = 1;
    st.lastRpmFrac = 0;
    st.lastGear = 0;
    st.lastRate = 1;
    st.lastGas = false;
    st.boostUntil = 0;
    if (st.ctx) rampParam(st.gameplayGain.gain, 1, 0.2);
    if (!walker) refreshEngine();
    refreshAmbient();
  }

  function stopRun() {
    st.inRun = false;
    st.active = false;
    stopEngine(0.4);
    stopAmbient();
    setRain(0);
    if (st.ctx) rampParam(st.gameplayGain.gain, 0, 0.2);
  }

  function setPaused(value) {
    st.paused = !!value;
    setGameplayActive(!st.paused && st.inRun);
    if (st.ctx) {
      if (st.ctx.state === 'suspended' && !st.paused) st.ctx.resume().catch(() => {});
    }
  }

  function update(_dt, opts = {}) {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - st.lastModAt < 33) return; // не чаще ~30 Гц
    st.lastModAt = nowMs;
    if (!st.ctx) return;
    const speed = Number(opts.speed);
    const maxSpeed = Number(opts.maxSpeed);
    st.lastSpeed = Number.isFinite(speed) ? Math.max(0, speed) : 0;
    st.lastMaxSpeed = Math.max(1, Number.isFinite(maxSpeed) ? maxSpeed : 1);
    // Обороты приходят из коробки передач; без неё — старый запасной вариант по скорости.
    const rpm = Number(opts.rpmFrac);
    const fallbackRpm = Math.min(1, st.lastSpeed / st.lastMaxSpeed);
    st.lastRpmFrac = Number.isFinite(rpm) ? Math.max(0, Math.min(1, rpm)) : fallbackRpm;
    const gear = Number(opts.gear);
    st.lastGear = Number.isFinite(gear) ? Math.max(0, Math.round(gear)) : 0;
    const gas = !!opts.gas;
    if (gas && !st.lastGas) st.boostUntil = nowMs + 100;
    st.lastGas = gas;
    const boost = gas || nowMs < st.boostUntil ? 1.08 : 1;
    if (st.engineId) modulateEngine(engineRate(st.lastRpmFrac) * boost, engineGain(st.lastRpmFrac));
    if (st.windLoop) rampParam(st.windLoop.gain.gain, windGain(st.lastSpeed), 0.15);
    if (typeof opts.night === 'boolean' && opts.night !== st.night) {
      st.night = opts.night;
      refreshAmbient();
    }
  }

  /**
   * Пауза/меню/модалки глушат только игровые шины: клики интерфейса
   * продолжают работать через sfx и ui, подключённые к st.master напрямую.
   */
  applySettings();
  G.soundMuted = !st.settings.soundOn;
  G.setSoundMuted = (muted) => {
    st.settings.soundOn = !muted;
    persist();
  };
  G.setRainSound = (level) => setRain(level);
  G.playThunder = () => playThunder();

  const audio = {
    init: ensureContext,
    context: ensureContext,
    bus: (name) => {
      ensureContext();
      return st.buses[name] || null;
    },
    get settings() {
      return { ...st.settings };
    },
    get active() {
      return st.active;
    },
    get engineId() {
      return st.engineId;
    },
    get pitch() {
      return st.pitch;
    },
    setPitch(value) {
      st.pitch = Math.max(0.45, Math.min(1, Number(value) || 1));
    },
    setVolume(bus, value) {
      if (!(bus in DEFAULT_AUDIO_SETTINGS) || bus === 'soundOn') return;
      st.settings[bus] = clampPercent(value, DEFAULT_AUDIO_SETTINGS[bus]);
      persist();
    },
    setSoundOn(value) {
      st.settings.soundOn = !!value;
      persist();
    },
    toggleSound() {
      st.settings.soundOn = !st.settings.soundOn;
      persist();
    },
    reset() {
      st.settings = { ...DEFAULT_AUDIO_SETTINGS };
      persist();
    },
    startRun,
    stopRun,
    setGameplayActive,
    setPaused,
    setNight(value) {
      if (st.night === !!value) return;
      st.night = !!value;
      refreshAmbient();
    },
    setRain,
    setRainSound: setRain,
    playThunder,
    playSfx,
    playFootstep,
    playTone,
    playClick() {
      playSfx('click');
    },
    update,
    load,
    snapshot() {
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
        thunder: !!st.thunderSource,
        night: st.night,
      };
    },
  };
  G.audio = audio;

  const unlock = () => {
    const audioCtx = ensureContext();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  };
  for (const event of ['pointerdown', 'touchend', 'keydown']) {
    document.addEventListener(event, unlock, { capture: true, passive: true });
  }

  // Клики интерфейса: покупки и заправка озвучиваются отдельным purchase/refuel.
  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!target || !(target instanceof Element)) return;
    const el = target.closest('wa-button, button, [role="button"], .ctrl');
    if (!el) return;
    if (el.closest('[data-buy], [data-buy-upg], [data-toggle-upg], #fuel-fill, [data-service]')) return;
    playSfx('click');
  }, true);

  return audio;
}

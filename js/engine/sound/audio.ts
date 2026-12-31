/** Чистая логика звуковой системы: настройки, шины, кривые и ограничение SFX. */

import { fxRandom } from '../random.ts';
export const AUDIO_BUS_KEYS = ['engine', 'ambient', 'weather', 'sfx', 'ui', 'master'] as const;
export type AudioBus = (typeof AUDIO_BUS_KEYS)[number];

export interface AudioSettings {
  engine: number;
  ambient: number;
  sfx: number;
  weather: number;
  ui: number;
  master: number;
  soundOn: boolean;
}

export const DEFAULT_AUDIO_SETTINGS: Readonly<AudioSettings> = Object.freeze({
  engine: 70,
  ambient: 45,
  sfx: 60,
  weather: 55,
  ui: 50,
  master: 80,
  soundOn: true,
});

export const VOLUME_STORAGE_PREFIX = 'bajajGO_vol_';
export const SOUND_ON_KEY = 'bajajGO_sound_on';
export const LEGACY_MUTED_KEY = 'bajajGO_soundMuted';

export type AudioStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export const ENGINE_IDS = [
  'ns125',
  'ns200',
  'n250',
  'dominar400',
  'dominar1000',
  'qute',
  'qute_yura',
  'boxer100es',
  'boxer125',
  'boxer150',
  'pulsar150ns',
  'pulsar180',
  'avenger220',
  'dominar250',
] as const;

export const SFX_KEYS = [
  'crash',
  'jump_launch',
  'jump_land',
  'jump_overfly',
  'near_miss',
  'high_beam',
  'order_pickup',
  'order_deliver',
  'order_fail',
  'refuel',
  'repair',
  'purchase',
  'click',
  'scrape',
] as const;

const AMBIENT_KEYS = ['city_day', 'city_night', 'wind_high_speed'] as const;
const WEATHER_KEYS = ['rain_loop', 'thunder_01', 'thunder_02', 'thunder_03'] as const;

export type SfxKey = (typeof SFX_KEYS)[number];

/** Все заменяемые файлы и их фиксированные имена в папке sounds/. */
export const AUDIO_FILES: Readonly<Record<string, string>> = Object.freeze({
  ...Object.fromEntries(ENGINE_IDS.map((id) => [`engine:${id}`, `sounds/engines/${id}.mp3`])),
  ...Object.fromEntries(SFX_KEYS.map((key) => [`sfx:${key}`, `sounds/sfx/${key}.mp3`])),
  ...Object.fromEntries(AMBIENT_KEYS.map((key) => [`ambient:${key}`, `sounds/ambient/${key}.mp3`])),
  ...Object.fromEntries(WEATHER_KEYS.map((key) => [`weather:${key}`, `sounds/weather/${key}.mp3`])),
});

export interface EngineVoice {
  /** Базовая частота синтетического fallback-двигателя, Гц. */
  baseHz: number;
  /** Расстройка второго осциллятора, центы. */
  detune: number;
  /** Частота среза фильтра, Гц. */
  filterHz: number;
  type: 'sawtooth' | 'square' | 'triangle';
  /** Дополнительный высокочастотный слой у Qute Юры Волкова, Гц. */
  electricHz?: number;
}

/** Разные характеры двигателей для случая, когда MP3-файла нет. */
export const ENGINE_VOICES: Readonly<Record<string, EngineVoice>> = Object.freeze({
  ns125: { baseHz: 118, detune: 8, filterHz: 900, type: 'sawtooth' },
  ns200: { baseHz: 104, detune: 11, filterHz: 820, type: 'sawtooth' },
  n250: { baseHz: 92, detune: 13, filterHz: 740, type: 'sawtooth' },
  dominar400: { baseHz: 76, detune: 17, filterHz: 640, type: 'sawtooth' },
  dominar1000: { baseHz: 132, detune: 23, filterHz: 1500, type: 'sawtooth' },
  qute: { baseHz: 84, detune: 19, filterHz: 680, type: 'square' },
  qute_yura: { baseHz: 96, detune: 27, filterHz: 1250, type: 'square', electricHz: 720 },
  boxer100es: { baseHz: 128, detune: 6, filterHz: 760, type: 'triangle' },
  boxer125: { baseHz: 112, detune: 9, filterHz: 800, type: 'triangle' },
  boxer150: { baseHz: 102, detune: 10, filterHz: 860, type: 'triangle' },
  pulsar150ns: { baseHz: 110, detune: 12, filterHz: 940, type: 'sawtooth' },
  pulsar180: { baseHz: 98, detune: 14, filterHz: 880, type: 'sawtooth' },
  avenger220: { baseHz: 78, detune: 16, filterHz: 560, type: 'sawtooth' },
  dominar250: { baseHz: 88, detune: 12, filterHz: 700, type: 'sawtooth' },
});

/** Один тон синтетического эффекта; параметры — как у playTone. */
export interface SfxTone {
  freq: number;
  sweepTo?: number;
  dur: number;
  type: 'sine' | 'triangle' | 'square' | 'sawtooth';
  level: number;
  delay?: number;
  filterFrom?: number;
  filterTo?: number;
}

/**
 * Базовые тоновые слои для всех 14 SFX-ключей: работают как фолбэк, когда MP3
 * отсутствует, не загрузился или ещё декодируется. Поверх части ключей в sfx.ts
 * добавляются шумовые/механические слои (искры, щелчки реле, бульканье, трещотка).
 */
export const SFX_TONES: Readonly<Record<SfxKey, readonly SfxTone[]>> = Object.freeze({
  click: [
    { freq: 1480, sweepTo: 760, dur: 0.024, type: 'triangle', level: 0.042, filterFrom: 2600, filterTo: 900 },
    { freq: 290, sweepTo: 180, dur: 0.02, type: 'sine', level: 0.028 },
  ],
  high_beam: [
    { freq: 2400, sweepTo: 980, dur: 0.022, type: 'triangle', level: 0.045, filterFrom: 3400, filterTo: 1200 },
    { freq: 1750, sweepTo: 1120, dur: 0.018, type: 'sine', level: 0.032, delay: 0.026 },
  ],
  scrape: [
    { freq: 1850, sweepTo: 620, dur: 0.14, type: 'sawtooth', level: 0.036, filterFrom: 3200, filterTo: 900 },
    { freq: 410, sweepTo: 165, dur: 0.12, type: 'triangle', level: 0.045, delay: 0.015 },
  ],
  jump_launch: [
    { freq: 115, sweepTo: 290, dur: 0.18, type: 'triangle', level: 0.075, filterFrom: 480, filterTo: 1200 },
    { freq: 240, sweepTo: 520, dur: 0.16, type: 'sine', level: 0.045, delay: 0.03 },
  ],
  jump_land: [
    { freq: 110, sweepTo: 42, dur: 0.16, type: 'sine', level: 0.11 },
    { freq: 175, sweepTo: 68, dur: 0.11, type: 'triangle', level: 0.06, filterFrom: 420, filterTo: 140 },
  ],
  jump_overfly: [
    { freq: 420, sweepTo: 840, dur: 0.14, type: 'triangle', level: 0.055, filterFrom: 1400, filterTo: 2800 },
    { freq: 660, sweepTo: 1046, dur: 0.16, type: 'sine', level: 0.045, delay: 0.04 },
  ],
  near_miss: [{ freq: 320, sweepTo: 115, dur: 0.18, type: 'triangle', level: 0.055, filterFrom: 950, filterTo: 240 }],
  crash: [
    { freq: 95, sweepTo: 28, dur: 0.34, type: 'sine', level: 0.16 },
    { freq: 240, sweepTo: 58, dur: 0.24, type: 'sawtooth', level: 0.08, filterFrom: 900, filterTo: 180 },
  ],
  order_pickup: [
    { freq: 523.25, dur: 0.11, type: 'triangle', level: 0.06, filterFrom: 2200, filterTo: 1100 },
    { freq: 783.99, dur: 0.16, type: 'triangle', level: 0.065, delay: 0.075, filterFrom: 2600, filterTo: 1300 },
    { freq: 1567.98, dur: 0.12, type: 'sine', level: 0.024, delay: 0.08 },
  ],
  order_deliver: [
    { freq: 523.25, dur: 0.1, type: 'triangle', level: 0.06 },
    { freq: 659.25, dur: 0.11, type: 'triangle', level: 0.06, delay: 0.075 },
    { freq: 783.99, dur: 0.12, type: 'triangle', level: 0.06, delay: 0.15 },
    { freq: 1046.5, dur: 0.24, type: 'sine', level: 0.075, delay: 0.22 },
  ],
  order_fail: [
    { freq: 392, sweepTo: 311, dur: 0.16, type: 'triangle', level: 0.06, filterFrom: 1200, filterTo: 600 },
    {
      freq: 293.66,
      sweepTo: 196,
      dur: 0.26,
      type: 'triangle',
      level: 0.065,
      delay: 0.13,
      filterFrom: 900,
      filterTo: 360,
    },
  ],
  refuel: [
    { freq: 230, sweepTo: 310, dur: 0.08, type: 'sine', level: 0.055 },
    { freq: 290, sweepTo: 390, dur: 0.085, type: 'sine', level: 0.06, delay: 0.095 },
    { freq: 370, sweepTo: 510, dur: 0.1, type: 'sine', level: 0.065, delay: 0.195 },
    { freq: 920, sweepTo: 640, dur: 0.04, type: 'triangle', level: 0.04, delay: 0.31 },
  ],
  repair: [
    { freq: 1280, sweepTo: 680, dur: 0.032, type: 'triangle', level: 0.045, filterFrom: 2800, filterTo: 900 },
    {
      freq: 1420,
      sweepTo: 740,
      dur: 0.032,
      type: 'triangle',
      level: 0.045,
      delay: 0.055,
      filterFrom: 3000,
      filterTo: 950,
    },
    {
      freq: 1580,
      sweepTo: 820,
      dur: 0.036,
      type: 'triangle',
      level: 0.05,
      delay: 0.11,
      filterFrom: 3200,
      filterTo: 1000,
    },
    { freq: 520, sweepTo: 420, dur: 0.12, type: 'sine', level: 0.045, delay: 0.165 },
  ],
  purchase: [
    { freq: 880, dur: 0.085, type: 'triangle', level: 0.055, filterFrom: 2800, filterTo: 1400 },
    { freq: 1318.5, dur: 0.2, type: 'sine', level: 0.065, delay: 0.075 },
    { freq: 1760, dur: 0.16, type: 'sine', level: 0.03, delay: 0.09 },
  ],
});

/** На какую шину идёт эффект: клики интерфейса — на ui, всё игровое — на sfx. */
export function sfxBusOf(key: SfxKey): AudioBus {
  return key === 'click' ? 'ui' : 'sfx';
}

export function clampPlaybackRate(rate: number, pitch = 1): number {
  const r = finite(rate, 1);
  const p = Math.max(0.45, Math.min(1, finite(pitch, 1)));
  return Math.max(0.25, Math.min(2, r * p));
}

export function clampSfxVolume(volume: number): number {
  return Math.max(0, Math.min(2, finite(volume, 1)));
}

export interface SafeToneParams {
  freq: number;
  sweepTo: number;
  dur: number;
  level: number;
  delay: number;
  filterFrom: number;
  filterTo: number;
}

/** Гарантирует конечные, безопасные для WebAudio (без NaN/Nyquist/нулевых ramp) параметры тона. */
export function sanitizeToneParams(
  raw: {
    freq?: number;
    sweepTo?: number;
    dur?: number;
    level?: number;
    delay?: number;
    filterFrom?: number;
    filterTo?: number;
  },
  pitch = 1
): SafeToneParams {
  const p = Math.max(0.45, Math.min(1.5, finite(pitch, 1)));
  const clampFreq = (hz: number) => Math.max(20, Math.min(18000, hz));
  const freq = clampFreq(finite(raw.freq, 440) * p);
  const rawSweep = finite(raw.sweepTo, 0);
  const sweepTo = rawSweep > 0 ? clampFreq(rawSweep * p) : 0;
  const dur = Math.max(0.01, Math.min(4, finite(raw.dur, 0.16)));
  const level = Math.max(0.0002, Math.min(1, finite(raw.level, 0.07)));
  const delay = Math.max(0, Math.min(5, finite(raw.delay, 0)));
  const rawFrom = finite(raw.filterFrom, 0);
  const filterFrom = rawFrom > 0 ? Math.max(40, Math.min(18000, rawFrom)) : 0;
  const rawTo = finite(raw.filterTo, 0);
  const filterTo = rawTo > 0 ? Math.max(40, Math.min(18000, rawTo)) : 0;
  return { freq, sweepTo, dur, level, delay, filterFrom, filterTo };
}

/** Гул города из шума, пока нет MP3: срез фильтра (Гц) и громкость. */
export const CITY_HUM = Object.freeze({
  city_day: { filterHz: 420, gain: 0.05 },
  city_night: { filterHz: 230, gain: 0.04 },
});

export const ENGINE_RATE_MIN = 0.55;
export const ENGINE_RATE_MAX = 1.35;
const SFX_COOLDOWN_MS: Readonly<Record<string, number>> = Object.freeze({
  click: 30,
  near_miss: 90,
  jump_overfly: 60,
  jump_land: 120,
  high_beam: 250,
  crash: 400,
  scrape: 160,
  purchase: 120,
  gear_shift: 140,
  median_hit: 220,
  visor_splat: 180,
  door_open: 280,
  default: 40,
});

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function clampPercent(value: unknown, fallback: number): number {
  const n = typeof value === 'string' ? Number(value) : finite(value, NaN);
  if (!Number.isFinite(n)) return clampDefault(fallback);
  return Math.round(Math.max(0, Math.min(100, n)));
}

function clampDefault(fallback: number): number {
  return Math.round(Math.max(0, Math.min(100, finite(fallback, 0))));
}

/** Старый ключ `bajajGO_soundMuted` остаётся совместимым, но не перебивает новый. */
export function parseSoundOn(raw: string | null, legacyMuted: string | null): boolean {
  if (raw === '0' || raw === 'false') return false;
  if (raw === '1' || raw === 'true') return true;
  return legacyMuted !== '1';
}

export function readAudioSettings(storage: Pick<AudioStorage, 'getItem'>): AudioSettings {
  const get = (key: string) => {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  };
  const settings: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };
  for (const bus of AUDIO_BUS_KEYS) {
    settings[bus] = clampPercent(get(VOLUME_STORAGE_PREFIX + bus), DEFAULT_AUDIO_SETTINGS[bus]);
  }
  settings.soundOn = parseSoundOn(get(SOUND_ON_KEY), get(LEGACY_MUTED_KEY));
  return settings;
}

export function settingsToStorage(settings: AudioSettings): Record<string, string> {
  const out: Record<string, string> = {
    [SOUND_ON_KEY]: settings.soundOn ? '1' : '0',
    [LEGACY_MUTED_KEY]: settings.soundOn ? '0' : '1',
  };
  for (const bus of AUDIO_BUS_KEYS) {
    out[VOLUME_STORAGE_PREFIX + bus] = String(clampPercent(settings[bus], DEFAULT_AUDIO_SETTINGS[bus]));
  }
  return out;
}

export function saveAudioSettings(storage: Pick<AudioStorage, 'setItem'>, settings: AudioSettings): void {
  const values = settingsToStorage(settings);
  try {
    for (const [key, value] of Object.entries(values)) storage.setItem(key, value);
  } catch {
    // Приватный режим браузера может запретить localStorage — игра продолжает работать.
  }
}

/** Обороты: 0.55 на холостом ходу и 1.35 в красной зоне выбранной передачи. */
export function engineRate(rpmFrac: number): number {
  const t = Math.max(0, Math.min(1, finite(rpmFrac, 0)));
  return ENGINE_RATE_MIN + (ENGINE_RATE_MAX - ENGINE_RATE_MIN) * t;
}

/** Громкость растёт вместе с оборотами и падает при переключении передачи. */
export function engineGain(rpmFrac: number): number {
  const t = Math.max(0, Math.min(1, finite(rpmFrac, 0)));
  return 0.12 + 0.5 * t;
}

export function windGain(speed: number): number {
  return Math.max(0, Math.min(1, (finite(speed, 0) - 60) / 180)) * 0.6;
}

/** В тоннеле внешний ветер заметно приглушён сводом. */
export function tunnelWindGain(speed: number, tunnel: number): number {
  const t = Math.max(0, Math.min(1, finite(tunnel, 0)));
  return windGain(speed) * (1 - 0.55 * t);
}

/** Итоговый тон мотора с газом, перекрутом распердола и импульсом качка. */
export function overdriveEngineRate(rpmFrac: number, gasBoost: boolean, odBoost: number, odRock: number): number {
  const b = Math.max(0, Math.min(1, finite(odBoost, 0)));
  const r = Math.max(0, Math.min(1, finite(odRock, 0)));
  return engineRate(rpmFrac) * (gasBoost ? 1.08 : 1) * (1 + 0.16 * b + 0.045 * r);
}

/** Визг/шипение резины при заносе, дрифте или резком торможении. */
export function skidAudioTarget(
  tireSlip: number,
  speed: number,
  airborne: boolean,
  wet: number
): { gain: number; freqHz: number } {
  const s = finite(speed, 0);
  const slip = Math.max(0, Math.min(1, finite(tireSlip, 0)));
  const w = Math.max(0, Math.min(1, finite(wet, 0)));
  if (airborne || s < 14 || slip <= 0.18) return { gain: 0, freqHz: 1050 };
  const speedScale = Math.max(0, Math.min(1, (s - 14) / 70));
  const slipScale = Math.max(0, Math.min(1, (slip - 0.18) / 0.65));
  // На мокром асфальте шина не визжит звонко, а мягко шипит на более низкой частоте.
  const gain = slipScale * speedScale * (0.16 - 0.05 * w);
  const freqHz = (980 + 480 * speedScale + 220 * slipScale) * (1 - 0.34 * w);
  return { gain, freqHz };
}

/** Гул гравия/обочины под колёсами при съезде с асфальта. */
export function shoulderRumbleGain(onShoulder: boolean, speed: number, airborne: boolean): number {
  const s = finite(speed, 0);
  if (!onShoulder || airborne || s < 8) return 0;
  return Math.max(0, Math.min(1, (s - 8) / 95)) * 0.15;
}

/** Ночной фон: те же границы, что у иконки «moon» в atmosphere.ts. */
export function isNightish(todCycleTime: number): boolean {
  const t = finite(todCycleTime, 0);
  return t >= 0.475 && t < 0.9;
}

export function rainSoundGain(level: number): number {
  return Math.max(0, Math.min(1, finite(level, 0))) * 0.32;
}

/** Перелёт: тон растёт с комбо, slow-mo понижает общий тон. */
export function sfxRate(combo = 1, pitch = 1): number {
  const n = Math.max(1, finite(combo, 1));
  const p = Math.max(0.45, Math.min(1, finite(pitch, 1)));
  return Math.min(1.5, (1 + Math.min(n, 8) * 0.08) * p);
}

export function thunderDelay(roll = fxRandom()): number {
  const r = Math.max(0, Math.min(1, finite(roll, 0.5)));
  return 1 + r * 0.5;
}

export function thunderRate(roll = fxRandom()): number {
  const r = Math.max(0, Math.min(1, finite(roll, 0.5)));
  return 0.9 + r * 0.2;
}

export function thunderFile(roll = fxRandom()): string {
  const r = Math.max(0, Math.min(1, finite(roll, 0)));
  return `thunder_0${1 + Math.min(2, Math.floor(r * 3))}`;
}

/** Не больше трёх одинаковых SFX в коротком окне: кажется одной волной, не кашей. */
export function allowSfx(key: string, nowMs: number, lastPlayed: Record<string, number>): boolean {
  const cooldown = SFX_COOLDOWN_MS[key] ?? SFX_COOLDOWN_MS.default;
  const previous = lastPlayed[key];
  if (Number.isFinite(previous) && nowMs - previous < cooldown) return false;
  lastPlayed[key] = nowMs;
  return true;
}

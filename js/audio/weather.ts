/* =========================================================================
 * ЗВУК: ПОГОДА
 * Петля дождя по силе осадков и гром разной высоты.
 * ========================================================================= */
import { fxRandom } from '../engine/random.js';
import { rainSoundGain, thunderFile, thunderRate } from '../engine/sound/audio.js';
import { makeLoop } from './ambient.js';
import { getNoise, load, smoothParam } from './core.js';
import { st, type AudioLoopHandle } from './state.js';

/** Тихий фоновый баланс дождя, чтобы он не перекрывал двигатель и не давал дисторт. */
const RAIN_BASELINE_TRIM = 0.32;
/** Постоянная времени плавного изменения громкости дождя, с. */
const RAIN_SMOOTH_TC = 0.35;
/** Быстрая остановка источника на паузе / при выходе из заезда, с. */
const RAIN_STOP_FAST_S = 0.25;
/** Мягкая остановка источника после естественного стихания дождя, с. */
const RAIN_STOP_SOFT_S = 0.65;
/** Порог изменения громкости, ниже которого не трогаем AudioParam. */
const RAIN_GAIN_EPS = 0.0005;

const rainNoiseCache = new WeakMap<AudioContext, AudioBuffer>();

let rainSourceKey = '';
let rainTargetGain = -1;
let rainStopTimer: number | null = null;
let rainNodes: AudioNode[] = [];

function disconnectNodes(nodes: readonly AudioNode[]): void {
  for (const node of nodes) {
    try {
      node.disconnect();
    } catch {
      /* уже отключено */
    }
  }
}

function cancelPendingRainStop(): void {
  if (rainStopTimer !== null) {
    window.clearTimeout(rainStopTimer);
    rainStopTimer = null;
  }
}

/** Готовит процедурный дождевой буфер заранее при старте заезда, а не в кадре первого ливня. */
export function prepareRainNoise(): void {
  if (st.ctx) getRainNoise(st.ctx);
}

/** Мягкий розовый шум без шва на петле и с запасом по уровню (без клиппинга). */
function getRainNoise(ctx: AudioContext): AudioBuffer {
  const cached = rainNoiseCache.get(ctx);
  if (cached) return cached;
  const length = Math.floor(ctx.sampleRate * 4);
  const fade = Math.min(2048, Math.floor(length / 8));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const tail = new Float32Array(fade);

  // 3-полюсный розовый фильтр (Paul Kellet): плавный спад -3 дБ/окт без «песка» в верхах.
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  const nextPink = (): number => {
    const white = fxRandom() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    return b0 + b1 + b2 + white * 0.1848;
  };
  for (let i = 0; i < 256; i++) nextPink();
  for (let i = 0; i < length; i++) data[i] = nextPink();
  for (let i = 0; i < fade; i++) tail[i] = nextPink();

  // Равноэнергетический кроссфейд стыка, чтобы 4-секундная петля шла бесшовно.
  for (let i = 0; i < fade; i++) {
    const phase = (i / fade) * Math.PI * 0.5;
    data[i] = tail[i] * Math.cos(phase) + data[i] * Math.sin(phase);
  }

  let peak = 0.001;
  for (let i = 0; i < length; i++) {
    const abs = Math.abs(data[i]);
    if (abs > peak) peak = abs;
  }
  const scale = 0.42 / peak;
  for (let i = 0; i < length; i++) data[i] *= scale;

  rainNoiseCache.set(ctx, buffer);
  return buffer;
}

function createProceduralRain(ctx: AudioContext, bus: GainNode): { loop: AudioLoopHandle; nodes: AudioNode[] } {
  const source = ctx.createBufferSource();
  source.buffer = getRainNoise(ctx);
  source.loop = true;

  // Мягкий профиль: лёгкий обрез нижнего гула + двойной пологий ФНЧ (24 дБ/окт) без шипения выше 1.5 кГц.
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 180;
  hp.Q.value = 0.6;

  const lp1 = ctx.createBiquadFilter();
  lp1.type = 'lowpass';
  lp1.frequency.value = 980;
  lp1.Q.value = 0.55;

  const lp2 = ctx.createBiquadFilter();
  lp2.type = 'lowpass';
  lp2.frequency.value = 1080;
  lp2.Q.value = 0.55;

  const gain = ctx.createGain();
  gain.gain.value = 0;

  source.connect(hp);
  hp.connect(lp1);
  lp1.connect(lp2);
  lp2.connect(gain);
  gain.connect(bus);

  const nodes: AudioNode[] = [source, hp, lp1, lp2, gain];
  source.onended = () => disconnectNodes(nodes);
  source.start();
  return { loop: { source, gain }, nodes };
}

function scheduleRainStop(fadeSec: number): void {
  const loop = st.rainLoop;
  if (!loop || !st.ctx) return;
  if (rainTargetGain !== 0) {
    rainTargetGain = 0;
    smoothParam(loop.gain.gain, 0, Math.max(0.05, fadeSec / 3));
  }
  if (rainStopTimer !== null) return;
  const nodes = rainNodes;
  rainStopTimer = window.setTimeout(
    () => {
      rainStopTimer = null;
      if (st.rainLoop !== loop) return;
      st.rainLoop = null;
      rainSourceKey = '';
      rainTargetGain = -1;
      rainNodes = [];
      try {
        loop.source.stop();
      } catch {
        /* уже остановлен */
      }
      disconnectNodes(nodes);
    },
    Math.ceil(fadeSec * 1000) + 120
  );
}

export function refreshRain(): void {
  if (!st.ctx || !st.inRun || !st.active || st.rainWanted <= 0) return;
  cancelPendingRainStop();

  const fileKey = 'weather:rain_loop';
  const buffer = st.buffers.get(fileKey);
  const wantKey = buffer ? fileKey : 'fallback:rain';

  if (st.rainLoop && rainSourceKey !== wantKey) {
    // Файл rain_loop.mp3 догрузился поверх процедурного дождя — плавно меняем источник.
    const old = st.rainLoop;
    const oldNodes = rainNodes;
    st.rainLoop = null;
    rainSourceKey = '';
    rainTargetGain = -1;
    rainNodes = [];
    smoothParam(old.gain.gain, 0, 0.08);
    try {
      old.source.stop(st.ctx.currentTime + 0.35);
    } catch {
      /* уже остановлен */
    }
    window.setTimeout(() => disconnectNodes(oldNodes), 450);
  }

  if (!st.rainLoop) {
    if (buffer) {
      const loop = makeLoop(fileKey, 'weather', 0);
      if (!loop) return;
      st.rainLoop = loop;
      rainSourceKey = fileKey;
      rainNodes = [loop.source, loop.gain];
    } else {
      load(fileKey);
      const weatherBus = st.buses.weather;
      if (!weatherBus) return;
      const created = createProceduralRain(st.ctx, weatherBus);
      st.rainLoop = created.loop;
      rainSourceKey = 'fallback:rain';
      rainNodes = created.nodes;
    }
    rainTargetGain = 0;
  }

  const target = rainSoundGain(st.rainWanted) * RAIN_BASELINE_TRIM;
  if (Math.abs(target - rainTargetGain) > RAIN_GAIN_EPS) {
    rainTargetGain = target;
    smoothParam(st.rainLoop.gain.gain, target, RAIN_SMOOTH_TC);
  }
}

export function setRain(level: number): void {
  st.rainWanted = Math.max(0, Math.min(1, Number(level) || 0));
  if (!st.ctx || !st.inRun || !st.active) {
    scheduleRainStop(RAIN_STOP_FAST_S);
    return;
  }
  if (st.rainWanted <= 0) {
    scheduleRainStop(RAIN_STOP_SOFT_S);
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

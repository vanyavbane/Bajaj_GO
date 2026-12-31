/* =========================================================================
 * ЗВУК: ФОЛИ И ПОВЕРХНОСТЬ ДОРОГИ
 * Живые звуки конкретных взаимодействий: переключение передач, визг шин в
 * заносе, гравий обочины, удар в отбойник/медиану, шлепок мусора о визор,
 * открывающаяся дверь трафика и отклик трюков (вилли, стоппи, занос).
 * ========================================================================= */
import { fxRandom } from '../engine/random.js';
import { allowSfx, shoulderRumbleGain, skidAudioTarget } from '../engine/sound/audio.js';
import { ensureContext, getNoise, smoothParam, warnOnce } from './core.js';
import { playNoiseBurst, playTone } from './sfx.js';
import { st, type SurfaceLoopHandle } from './state.js';

function createSurfaceLoop(filterType: BiquadFilterType, freqHz: number, q: number): SurfaceLoopHandle | null {
  if (!st.ctx || !st.buses.sfx) return null;
  const noise = getNoise();
  if (!noise) return null;
  try {
    const source = st.ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = st.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freqHz;
    filter.Q.value = q;
    const gain = st.ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(st.buses.sfx);
    source.onended = () => {
      try {
        source.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        /* уже отключено */
      }
    };
    source.start(0, fxRandom() * Math.max(0.01, noise.duration - 0.5));
    return { source, filter, gain };
  } catch (error) {
    warnOnce('surface-loop', 'Не удалось запустить звук покрытия', error);
    return null;
  }
}

function stopLoop(loop: SurfaceLoopHandle | null): void {
  if (!loop || !st.ctx) return;
  smoothParam(loop.gain.gain, 0, 0.04);
  try {
    loop.source.stop(st.ctx.currentTime + 0.16);
  } catch {
    /* уже остановлен */
  }
}

/** Приглушает непрерывные звуки шин и обочины (на паузе, в меню и в конце заезда). */
export function muteSurfaceLoops(): void {
  if (st.skidLoop) smoothParam(st.skidLoop.gain.gain, 0, 0.04);
  if (st.shoulderLoop) smoothParam(st.shoulderLoop.gain.gain, 0, 0.05);
}

/** Полностью останавливает и освобождает петли шин и обочины при выходе из заезда. */
export function stopSurfaceLoops(): void {
  stopLoop(st.skidLoop);
  stopLoop(st.shoulderLoop);
  st.skidLoop = null;
  st.shoulderLoop = null;
}

/** Непрерывные звуки контакта шин с дорогой: визг/шипение в заносе и гул гравия на обочине. */
export function updateSurfaceLoops(surface: {
  tireSlip: number;
  speed: number;
  airborne: boolean;
  wet: number;
  onShoulder: boolean;
}): void {
  if (!st.ctx || !st.inRun || !st.active || !st.settings.soundOn) {
    muteSurfaceLoops();
    return;
  }

  const skid = skidAudioTarget(surface.tireSlip, surface.speed, surface.airborne, surface.wet);
  if (skid.gain > 0.002 && !st.skidLoop) {
    st.skidLoop = createSurfaceLoop('bandpass', skid.freqHz, 3.4);
  }
  if (st.skidLoop) {
    smoothParam(st.skidLoop.gain.gain, skid.gain, skid.gain > 0 ? 0.045 : 0.07);
    smoothParam(st.skidLoop.filter.frequency, skid.freqHz * st.pitch, 0.06);
  }

  const rumble = shoulderRumbleGain(surface.onShoulder, surface.speed, surface.airborne);
  if (rumble > 0.002 && !st.shoulderLoop) {
    st.shoulderLoop = createSurfaceLoop('bandpass', 185, 0.9);
  }
  if (st.shoulderLoop) {
    smoothParam(st.shoulderLoop.gain.gain, rumble, rumble > 0 ? 0.05 : 0.08);
    const rumbleHz = 140 + Math.min(180, Math.max(0, surface.speed) * 0.9);
    smoothParam(st.shoulderLoop.filter.frequency, rumbleHz, 0.08);
  }
}

/** Переключение передач: чёткий механический щелчок КПП и короткий отклик выхлопа. */
export function playGearShift(up: boolean, rpmFrac: number, overdrive = 0): void {
  if (!st.settings.soundOn || !st.inRun || !st.active) return;
  if (!allowSfx('gear_shift', performance.now(), st.lastPlayed)) return;
  const r = Math.max(0, Math.min(1, Number.isFinite(rpmFrac) ? rpmFrac : 0.5));
  const od = Math.max(0, Math.min(1, Number.isFinite(overdrive) ? overdrive : 0));

  // Механический клац лапки КПП.
  playTone({
    freq: up ? 310 : 250,
    sweepTo: up ? 145 : 120,
    dur: 0.042,
    type: 'triangle',
    level: 0.042,
    filterFrom: 980,
    filterTo: 320,
  });

  if (up && (r > 0.55 || od > 0.1)) {
    // На разгоне вверх — короткий сухой «пых» глушителя при сбросе тяги на переключении.
    playNoiseBurst({
      dur: 0.055,
      delay: 0.012,
      level: 0.055 + 0.045 * od,
      attack: 0.005,
      filterType: 'bandpass',
      freqFrom: 420 + 280 * od,
      freqTo: 210,
      q: 1.2,
    });
  } else if (!up) {
    // Перегазовка при сбросе передачи вниз.
    playTone({
      freq: 140 + r * 55,
      sweepTo: 185 + r * 70,
      dur: 0.065,
      delay: 0.01,
      type: 'triangle',
      level: 0.036,
      filterFrom: 520,
      filterTo: 280,
    });
  }
}

/** Удар в бетонный разделитель / медиану: глухой удар шасси + короткий скрежет. */
export function playMedianHit(speedKmh: number): void {
  if (!st.settings.soundOn || !allowSfx('median_hit', performance.now(), st.lastPlayed)) return;
  const k = Math.max(0.35, Math.min(1.2, (Number.isFinite(speedKmh) ? speedKmh : 80) / 140));
  playTone({ freq: 118, sweepTo: 36, dur: 0.2, type: 'sine', level: 0.14 * k });
  playTone({
    freq: 360,
    sweepTo: 135,
    dur: 0.12,
    type: 'sawtooth',
    level: 0.055 * k,
    filterFrom: 1100,
    filterTo: 260,
  });
  playNoiseBurst({
    dur: 0.17,
    level: 0.14 * k,
    attack: 0.004,
    filterType: 'bandpass',
    freqFrom: 1400,
    freqTo: 420,
    q: 1.1,
  });
}

/** Шлепок мусора о визор: влажный приглушённый удар вместо металлического скрежета. */
export function playVisorSplat(): void {
  if (!st.settings.soundOn || !allowSfx('visor_splat', performance.now(), st.lastPlayed)) return;
  playTone({ freq: 240, sweepTo: 72, dur: 0.095, type: 'sine', level: 0.1 });
  playNoiseBurst({
    dur: 0.11,
    level: 0.13,
    attack: 0.006,
    filterType: 'bandpass',
    freqFrom: 760,
    freqTo: 260,
    q: 1.6,
  });
}

/** Предупреждающий щелчок замка и скрип открывающейся двери машины впереди. */
export function playDoorOpen(): void {
  if (!st.settings.soundOn || !allowSfx('door_open', performance.now(), st.lastPlayed)) return;
  if (!ensureContext()) return;
  playNoiseBurst({
    dur: 0.025,
    level: 0.09,
    attack: 0.003,
    filterType: 'highpass',
    freqFrom: 1900,
  });
  playTone({
    freq: 520,
    sweepTo: 690,
    dur: 0.13,
    delay: 0.025,
    type: 'sawtooth',
    level: 0.035,
    filterFrom: 1200,
    filterTo: 780,
  });
}

/** Живой отклик на начало и завершение трюков (вилли, стоппи, мягкая посадка, вытащенный занос, рубеж). */
export function playStuntSfx(event: 'wheelie' | 'stoppie' | 'soft' | 'caught' | 'milestone'): void {
  if (!st.settings.soundOn || !allowSfx(`stunt_${event}`, performance.now(), st.lastPlayed)) return;
  switch (event) {
    case 'wheelie':
      // Подрыв переднего колеса: упругий толчок вилки и подхват газа.
      playTone({ freq: 110, sweepTo: 215, dur: 0.12, type: 'triangle', level: 0.075, filterFrom: 620, filterTo: 280 });
      playNoiseBurst({ dur: 0.07, level: 0.06, filterType: 'bandpass', freqFrom: 480, freqTo: 920, q: 1.2 });
      break;
    case 'stoppie':
      // Укус переднего тормоза и сжатие вилки.
      playTone({ freq: 380, sweepTo: 165, dur: 0.11, type: 'triangle', level: 0.065, filterFrom: 1100, filterTo: 320 });
      playNoiseBurst({ dur: 0.09, level: 0.075, filterType: 'bandpass', freqFrom: 1650, freqTo: 900, q: 2.2 });
      break;
    case 'soft':
      // Мягкое приземление колеса + тёплый гармонический сигнал.
      playTone({ freq: 92, sweepTo: 58, dur: 0.08, type: 'sine', level: 0.075 });
      playTone({ freq: 659.25, dur: 0.12, delay: 0.02, type: 'sine', level: 0.045 });
      playTone({ freq: 987.77, dur: 0.16, delay: 0.085, type: 'sine', level: 0.04 });
      break;
    case 'caught':
      // Поймал занос контррулением: короткий чёткий «хват» резины и похвала.
      playNoiseBurst({ dur: 0.06, level: 0.07, filterType: 'bandpass', freqFrom: 1100, freqTo: 520, q: 1.8 });
      playTone({ freq: 587.33, dur: 0.09, delay: 0.02, type: 'triangle', level: 0.05 });
      playTone({ freq: 880, dur: 0.15, delay: 0.08, type: 'sine', level: 0.05 });
      break;
    case 'milestone':
      // Рубеж дистанции в трюке (100м / 250м / 500м / 1000м).
      playTone({ freq: 587.33, dur: 0.09, type: 'triangle', level: 0.05 });
      playTone({ freq: 880, dur: 0.12, delay: 0.065, type: 'triangle', level: 0.055 });
      playTone({ freq: 1174.66, dur: 0.18, delay: 0.13, type: 'sine', level: 0.05 });
      break;
  }
}

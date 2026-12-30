/**
 * Распердоливание (перекрут выше лимита скорости). Без Three.js и DOM.
 *
 * Когда байк разогнался к лимиту (>= 86% maxSpeed), ритмичная раскачка рулём
 * влево↔вправо или ритмичные подгазовки постепенно пробивают лимит до +30%.
 * Перегрева и отсечки нет: можно упереться в 100% максимум и держать его
 * сколько угодно. Цена — «разнос» (strain): чем выше перекрут, тем сильнее
 * руль и раму начинает водить (shimmy), слегка падает держак и растёт расход
 * топлива, масла и свечей. Выше лимита байк борется с ветром: напор растёт
 * как квадрат скорости, встречный его добавляет, а фура впереди снимает.
 */

import { clamp } from '../math.ts';

export const OVERDRIVE = {
  /** Доля максимальной скорости, с которой можно распердоливать байк. */
  ENGAGE_FRAC: 0.86,
  /** Максимальная прибавка к лимиту скорости (+30%). */
  MAX_BONUS_FRAC: 0.3,
  /** Порог буста, с которого считается, что байк упёрся в максимум распердола. */
  MAX_HOLD_FRAC: 0.95,
  /** Свитспот распердола: оптимальная зона (высокая скорость + бонус очков, ноль разноса). */
  SWEET_MIN: 0.55,
  SWEET_MAX: 0.82,
  /** С какой доли буста начинается ощутимый «разнос» (сразу за верхней границей свитспота). */
  STRAIN_START: 0.82,
  /** Ритмичное окно между качками, с: слишком часто или слишком редко не качает. */
  RHYTHM_MIN_S: 0.14,
  RHYTHM_MAX_S: 0.95,
  /** Порог отклонения руля для засчёта качка стороны. */
  STEER_THRESHOLD: 0.25,
  /** Прирост буста за качок (~6–7 ритмичных качков до максимума). */
  PUMP_BOOST: 0.2,
  /** Сколько секунд буст держится без спада после качка. */
  HOLD_GRACE_S: 1.35,
  /** Плавный спад буста без качков, 1/с — распердол держится плавно, без обрыва. */
  DECAY_PER_S: 0.075,
} as const;

export interface OverdriveState {
  /** Текущий перекрут выше лимита, 0…1 (1 = +30% к максималке). */
  boost: number;
  /** Нестабильность/«разнос» на высоком перекруте, 0…1 (биение руля, увод, дрожь). */
  strain: number;
  /** Детерминированная фаза биения руля, рад. */
  shimmyPhase: number;
  /** Мгновенное боковое биение руля от разноса, −1…1. */
  shimmy: number;
  /** True, когда буст находится в свитспоте (SWEET_MIN…SWEET_MAX): максимум пользы без разноса. */
  inSweet: boolean;
  /** True, когда буст упёрся в максимум (>= MAX_HOLD_FRAC). */
  atMax: boolean;
  /** Сколько секунд подряд байк удерживается в максимуме распердола. */
  maxHoldS: number;
  /** Последняя сторона качка рулём: −1 лево, 1 право, 0 нет. */
  lastSide: -1 | 0 | 1;
  /** Сколько прошло с последнего засчитанного качка, с. */
  sincePumpS: number;
  /** Был ли нажат ручной газ в прошлом кадре (для детекции подгазовки). */
  prevManualGas: boolean;
  /** Количество качков подряд в текущей серии. */
  pumps: number;
  /** True только в кадре, когда случился чистый качок. */
  pumped: boolean;
}

export interface OverdriveInput {
  dt: number;
  speed: number;
  maxSpeed: number;
  /** Текущее положение руля −1…1. */
  steer: number;
  /** Нажат ли ручной газ (подгазовка). */
  manualGas: boolean;
  /** Фактический газ (включая автогаз). */
  driveGas: boolean;
  brake: boolean;
  airborne: boolean;
  /** Встречный ветер, м/с (минус — попутный), и воздушный мешок за машиной, 0…1. */
  headwindMs: number;
  draft: number;
  /** Доступно только для транспорта с двигателем (не пеший, не пустой бак). */
  enabled: boolean;
}

export interface OverdriveResourceRates {
  fuel: number;
  pads: number;
  oil: number;
  plugs: number;
  scoreMult: number;
}

export function blankOverdriveState(): OverdriveState {
  return {
    boost: 0,
    strain: 0,
    shimmyPhase: 0,
    shimmy: 0,
    inSweet: false,
    atMax: false,
    maxHoldS: 0,
    lastSide: 0,
    sincePumpS: 99,
    prevManualGas: false,
    pumps: 0,
    pumped: false,
  };
}

/** Множители расхода топлива/деталей и бонус очков от текущего перекрута. */
export function overdriveResourceRates(
  state: Pick<OverdriveState, 'boost' | 'strain'> & { inSweet?: boolean },
  brakingAboveLimit: boolean
): OverdriveResourceRates {
  const b = clamp(state.boost, 0, 1);
  const st = clamp(state.strain, 0, 1);
  const sweet = state.inSweet ?? (b >= OVERDRIVE.SWEET_MIN && b <= OVERDRIVE.SWEET_MAX);
  return {
    fuel: 1 + 2.0 * b + 0.4 * st,
    pads: brakingAboveLimit ? 1.85 : 1,
    oil: 1 + 2.8 * b + 1.2 * st * b,
    plugs: 1 + 3.6 * b + 1.5 * st * b,
    scoreMult: 1 + 0.55 * b + (sweet ? 0.2 : 0),
  };
}

/** Напор воздуха: 1 — у лимита в штиль. Чем он больше, тем слабее качок и быстрее тает буст. */
function airPressure(speed: number, maxSpeed: number, headwindMs: number, draft: number): number {
  const air = Math.max(0, speed + headwindMs * 3.6) / Math.max(1, maxSpeed);
  return clamp(air * air * (1 - 0.45 * clamp(draft, 0, 1)), 0.4, 2.4);
}

export function stepOverdrive(prev: OverdriveState, input: OverdriveInput): OverdriveState {
  const { dt, speed, maxSpeed, steer, manualGas, driveGas, brake, airborne, enabled } = input;
  const s: OverdriveState = { ...prev, pumped: false, prevManualGas: manualGas };

  if (!enabled || maxSpeed <= 1) {
    s.boost = Math.max(0, s.boost - dt * 2.5);
    s.strain = Math.max(0, s.strain - dt * 2.2);
    s.shimmy = 0;
    s.inSweet = false;
    s.atMax = false;
    s.maxHoldS = 0;
    s.pumps = 0;
    s.lastSide = 0;
    return s;
  }

  const pressure = airPressure(speed, maxSpeed, input.headwindMs, input.draft);
  s.sincePumpS = Math.min(99, s.sincePumpS + dt);

  const nearLimit = speed >= maxSpeed * OVERDRIVE.ENGAGE_FRAC;
  const canPump = nearLimit && driveGas && !brake && !airborne;

  if (canPump) {
    let trigger = false;

    // 1. Раскачка байка рулём влево↔вправо в ритм.
    const side: -1 | 0 | 1 = steer >= OVERDRIVE.STEER_THRESHOLD ? 1 : steer <= -OVERDRIVE.STEER_THRESHOLD ? -1 : 0;
    if (side !== 0 && side !== s.lastSide) {
      const inRhythm =
        s.lastSide !== 0 && s.sincePumpS >= OVERDRIVE.RHYTHM_MIN_S && s.sincePumpS <= OVERDRIVE.RHYTHM_MAX_S;
      const firstRock = s.lastSide === 0 || s.sincePumpS > OVERDRIVE.RHYTHM_MAX_S;
      s.lastSide = side;
      if (inRhythm) {
        trigger = true;
      } else if (firstRock) {
        // Первое качание задаёт начало ритма; следующее в обратную сторону даёт качок.
        s.sincePumpS = 0;
      }
    }

    // 2. Ритмичная подгазовка (короткие нажатия газа/вверх у лимита).
    if (!trigger && manualGas && !prev.prevManualGas) {
      const inRhythm = s.sincePumpS >= OVERDRIVE.RHYTHM_MIN_S && s.sincePumpS <= OVERDRIVE.RHYTHM_MAX_S;
      if (inRhythm || s.boost > 0.05) {
        trigger = true;
      } else {
        s.sincePumpS = 0;
      }
    }

    if (trigger) {
      s.pumped = true;
      s.pumps += 1;
      s.sincePumpS = 0;
      // Бодрый подхват с уверенным докрутом до упора в 1.0 (MAX).
      const gain = (OVERDRIVE.PUMP_BOOST * (1 - 0.3 * s.boost)) / clamp(pressure, 0.8, 1.45);
      s.boost = clamp(s.boost + gain, 0, 1);
    }
  } else if (brake || !nearLimit) {
    s.lastSide = 0;
    s.pumps = 0;
  }

  // Спад перекрута: при торможении сразу, без качков — только после паузы удержания.
  // Внутри свитспота буст держится заметно стабильнее, чтобы зону было приятно ловить.
  if (brake || !driveGas) {
    s.boost = Math.max(0, s.boost - dt * (brake ? 2.2 : 0.7));
  } else if (s.sincePumpS > OVERDRIVE.HOLD_GRACE_S) {
    const inSweetBand = s.boost >= OVERDRIVE.SWEET_MIN && s.boost <= OVERDRIVE.SWEET_MAX;
    const decayMul = inSweetBand ? 0.62 : 1;
    s.boost = Math.max(0, s.boost - dt * OVERDRIVE.DECAY_PER_S * decayMul * pressure);
    if (s.boost <= 0.01) s.pumps = 0;
  }

  // Свитспот, упор в максимум и таймер непрерывного удержания.
  const activeDrive = driveGas && !brake && !airborne;
  s.inSweet = activeDrive && s.boost >= OVERDRIVE.SWEET_MIN && s.boost <= OVERDRIVE.SWEET_MAX;
  s.atMax = activeDrive && s.boost >= OVERDRIVE.MAX_HOLD_FRAC;
  s.maxHoldS = s.atMax ? s.maxHoldS + dt : 0;

  // «Разнос» (strain): нарастает на высоком бусте и на максимуме, но никогда не отключает байк.
  const targetStrain =
    brake || !driveGas
      ? 0
      : clamp((s.boost - OVERDRIVE.STRAIN_START) / (1 - OVERDRIVE.STRAIN_START), 0, 1) *
        (0.7 + 0.3 * clamp(s.maxHoldS / 4, 0, 1));
  const rate = targetStrain > s.strain ? 2.2 : 2.8;
  s.strain = clamp(s.strain + (targetStrain - s.strain) * Math.min(1, dt * rate), 0, 1);

  // Живое низкочастотное гуляние + нервное биение руля: реально таскает байк по полосе,
  // вынуждает постоянно ловить траекторию, но не отбирает скорость и управление.
  if (s.strain > 0.02 && !airborne) {
    const freq = 2.8 + 2.4 * s.strain;
    s.shimmyPhase = (s.shimmyPhase + dt * freq) % (Math.PI * 200);
    const wave = 0.72 * Math.sin(s.shimmyPhase) + 0.28 * Math.sin(s.shimmyPhase * 2.73 + 0.9);
    s.shimmy = clamp(wave * s.strain, -1, 1);
  } else {
    s.shimmy = 0;
  }

  return s;
}

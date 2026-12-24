/**
 * Распердоливание (перекрут выше лимита скорости). Без Three.js и DOM.
 *
 * Когда байк разогнался к лимиту (>= 85% maxSpeed), ритмичная раскачка рулём
 * влево↔вправо или ритмичные подгазовки постепенно пробивают лимит до +40%.
 * Механика рассчитана на долгую игру: между сериями качков есть пауза удержания
 * (1.5 с), за которую мотор остывает без потери набранной скорости — перегрев
 * наступает, только если жадно спамить без пауз. Цена — усиленный расход
 * топлива, масла и свечей.
 */

import { clamp } from '../math.ts';

export const OVERDRIVE = {
  /** Доля максимальной скорости, с которой можно распердоливать байк. */
  ENGAGE_FRAC: 0.86,
  /** Максимальная прибавка к лимиту скорости (+30%). */
  MAX_BONUS_FRAC: 0.3,
  /** Ритмичное окно между качками, с: слишком часто или слишком редко не качает. */
  RHYTHM_MIN_S: 0.14,
  RHYTHM_MAX_S: 0.95,
  /** Порог отклонения руля для засчёта качка стороны. */
  STEER_THRESHOLD: 0.25,
  /** Прирост буста за качок (~8–9 ритмичных качков до пика). */
  PUMP_BOOST: 0.17,
  /** Нагрев за один качок (ощутимый риск перегрева при жадной серии). */
  PUMP_HEAT: 0.09,
  /** Пауза после качка, после которой мотор начинает остывать, с. */
  COOL_AFTER_S: 0.85,
  /** Сколько секунд буст держится без спада после качка. */
  HOLD_GRACE_S: 1.4,
  /** Плавный спад буста без качков, 1/с — распердол держится дольше. */
  DECAY_PER_S: 0.085,
  /** Опасный порог перегрева (вибрация/предупреждение). */
  HEAT_DANGER: 0.76,
  /** Блокировка после отсечки/перегрева, с. */
  COOLDOWN_S: 2.3,
  /** Мгновенный износ при отсечке/перегреве (эквивалент пройденных метров). */
  BLOWOUT_OIL_M: 850,
  BLOWOUT_PLUGS_M: 1300,
} as const;

export interface OverdriveState {
  /** Текущий перекрут выше лимита, 0…1 (1 = +40% к максималке). */
  boost: number;
  /** Нагрев двигателя, 0…1 (1 = отсечка/перегрев). */
  heat: number;
  /** Оставшаяся блокировка после перегрева, с. */
  cooldownS: number;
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
  /** True только в кадре перегрева (отсечка). */
  overheated: boolean;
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
    heat: 0,
    cooldownS: 0,
    lastSide: 0,
    sincePumpS: 99,
    prevManualGas: false,
    pumps: 0,
    pumped: false,
    overheated: false,
  };
}

/** Множители расхода топлива/деталей и бонус очков от текущего перекрута. */
export function overdriveResourceRates(
  state: Pick<OverdriveState, 'boost' | 'heat'>,
  brakingAboveLimit: boolean
): OverdriveResourceRates {
  const b = clamp(state.boost, 0, 1);
  const h = clamp(state.heat, 0, 1);
  return {
    fuel: 1 + 2.0 * b,
    pads: brakingAboveLimit ? 1.85 : 1,
    oil: 1 + 2.8 * b + 1.4 * h * b,
    plugs: 1 + 3.6 * b + 1.8 * h * b,
    scoreMult: 1 + 0.5 * b,
  };
}

export function stepOverdrive(prev: OverdriveState, input: OverdriveInput): OverdriveState {
  const { dt, speed, maxSpeed, steer, manualGas, driveGas, brake, airborne, enabled } = input;
  const s: OverdriveState = { ...prev, pumped: false, overheated: false, prevManualGas: manualGas };

  if (!enabled || maxSpeed <= 1) {
    s.boost = Math.max(0, s.boost - dt * 2.5);
    s.heat = Math.max(0, s.heat - dt * 0.45);
    s.cooldownS = Math.max(0, s.cooldownS - dt);
    s.pumps = 0;
    s.lastSide = 0;
    return s;
  }

  s.cooldownS = Math.max(0, s.cooldownS - dt);
  s.sincePumpS = Math.min(99, s.sincePumpS + dt);

  const nearLimit = speed >= maxSpeed * OVERDRIVE.ENGAGE_FRAC;
  const canPump = nearLimit && driveGas && !brake && !airborne && s.cooldownS <= 0;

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
      // Бодрый подхват с плавным докрутом до +30%.
      const gain = OVERDRIVE.PUMP_BOOST * (1 - 0.38 * s.boost);
      s.boost = clamp(s.boost + gain, 0, 1);
      s.heat = clamp(s.heat + OVERDRIVE.PUMP_HEAT * (0.7 + 0.65 * s.boost), 0, 1);
    }
  } else if (brake || !nearLimit) {
    s.lastSide = 0;
    s.pumps = 0;
  }

  // Спад перекрута: при торможении сразу, без качков — только после 1.5 с удержания, и плавно.
  if (brake || !driveGas || s.cooldownS > 0) {
    s.boost = Math.max(0, s.boost - dt * (brake ? 2.2 : 0.7));
  } else if (s.sincePumpS > OVERDRIVE.HOLD_GRACE_S) {
    s.boost = Math.max(0, s.boost - dt * OVERDRIVE.DECAY_PER_S);
    if (s.boost <= 0.01) s.pumps = 0;
  }

  // Нагрев и охлаждение: при активной раскачке и высоком перекруте (>65%) мотор
  // быстро перегревается; чтобы остудить, нужно реально дать передышку или притормозить.
  const activelyPumping = s.boost > 0.08 && s.sincePumpS < OVERDRIVE.COOL_AFTER_S && s.cooldownS <= 0 && !brake;
  if (activelyPumping) {
    s.heat = clamp(s.heat + (0.035 + 0.12 * s.boost * s.boost) * dt, 0, 1);
  } else if (s.boost > 0.72 && s.cooldownS <= 0 && !brake) {
    s.heat = clamp(s.heat + 0.032 * s.boost * dt, 0, 1);
  } else {
    const coolRate = brake ? 0.46 : s.cooldownS > 0 ? 0.42 : 0.21;
    s.heat = Math.max(0, s.heat - coolRate * dt);
  }

  // Перегрев → отсечка!
  if (s.heat >= 1 && s.cooldownS <= 0) {
    s.overheated = true;
    s.boost = 0;
    s.pumps = 0;
    s.lastSide = 0;
    s.cooldownS = OVERDRIVE.COOLDOWN_S;
  }

  return s;
}

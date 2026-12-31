/**
 * Распердоливание («пихание / раскачка мотика»). Без Three.js и DOM.
 *
 * Гонщик физически раскачивает байк вперёд в резонанс с подвеской (Shift,
 * подгазовки, рывок стика вверх или ритмичная раскачка рулём) и прижимается
 * к баку (tuck):
 * - Внатяг (25–84% максималки): каждый качок даёт ощутимый импульс тяги
 *   (помогает слабым байкам и на подъёмах).
 * - У лимита (>= 84%): попадание в такт маятника копит резонанс и пробивает
 *   потолок скорости до +30%. Качок на спуске, в ложбине или сразу после
 *   приземления («продавил») даёт усиленный пинок.
 * - Выше 78% начинается красная зона «разноса»: растёт биение руля (shimmy),
 *   расход топлива/масла/свечей — и одновременно максимальный множитель очков.
 *   Спам не в такт сбивает резонанс, а на пике вызывает короткий срыв руля.
 */

import { clamp, lerp } from '../math.ts';

export const OVERDRIVE = {
  /** С какой доли максималки работает пихание «внатяг» (помощь разгону). */
  PULL_FRAC: 0.25,
  /** Доля максимальной скорости, с которой качки пробивают потолок скорости. */
  ENGAGE_FRAC: 0.84,
  /** Порог для подгазовки газом (чуть выше WHEELIE_START_FRAC = 0.75, чтобы не мешать вилли). */
  GAS_PUMP_FRAC: 0.76,
  /** Максимальная прибавка к лимиту скорости (+30%). */
  MAX_BONUS_FRAC: 0.3,
  /** Порог буста, с которого считается, что байк упёрся в максимум распердола. */
  MAX_HOLD_FRAC: 0.92,
  /** С какой доли буста начинается красная зона разноса (shimmy + пик награды). */
  STRAIN_START: 0.78,
  /** Идеальный период маятника раскачки: внизу медленнее, на пике быстрее, с. */
  CYCLE_BASE_S: 0.56,
  CYCLE_FAST_S: 0.38,
  /** Полуширина окна резонанса вокруг идеального такта, с. */
  RESONANCE_HALF_S: 0.17,
  /** Быстрее этого — спам в противофазу (сбивает ритм, не качает). */
  RHYTHM_MIN_S: 0.16,
  /** Дольше этого — серия резонанса сбрасывается, начинается новый такт. */
  RHYTHM_MAX_S: 1.15,
  /** Порог отклонения руля для засчёта качка стороны. */
  STEER_THRESHOLD: 0.28,
  /** Базовый прирост буста за чистый качок (усиливается резонансом и рельефом). */
  PUMP_BOOST: 0.17,
  /** Сколько секунд буст держится без спада после качка. */
  HOLD_GRACE_S: 0.9,
  /** Плавный спад буста без качков, 1/с (зависит от напора воздуха). */
  DECAY_PER_S: 0.105,
} as const;

type PumpKind = 'none' | 'normal' | 'resonance' | 'terrain' | 'misfire';

export interface OverdriveState {
  /** Текущий перекрут выше лимита, 0…1 (1 = +30% к максималке). */
  boost: number;
  /** Пригибание гонщика к баку, 0…1 (опускает камеру, снижает парусность). */
  tuck: number;
  /** Импульс физического толчка корпусом вперёд, 0…1 (быстро гаснет). */
  rock: number;
  /** Кратковременный пинок ускорения от качка, 0…1 (работает и внатяг, и в распердоле). */
  surge: number;
  /** Попадание в резонанс качелей, 0…1 (усиливает качки и множитель очков). */
  resonance: number;
  /** Серия попаданий в резонанс подряд. */
  streak: number;
  /** Фаза текущего цикла раскачки: 0 сразу после качка, 1 — идеальный момент следующего. */
  cyclePhase: number;
  /** True, когда прямо сейчас открыто окно идеального следующего качка. */
  inBeat: boolean;
  /** Нестабильность/«разнос» в красной зоне, 0…1 (биение руля, увод, дрожь). */
  strain: number;
  /** Детерминированная фаза биения руля, рад. */
  shimmyPhase: number;
  /** Мгновенное боковое биение руля от разноса, −1…1. */
  shimmy: number;
  /** True, когда буст упёрся в максимум (>= MAX_HOLD_FRAC). */
  atMax: boolean;
  /** Сколько секунд подряд байк удерживается в максимуме распердола. */
  maxHoldS: number;
  /** Последняя сторона качка рулём: −1 лево, 1 право, 0 нет. */
  lastSide: -1 | 0 | 1;
  /** Сколько прошло с последнего засчитанного качка, с. */
  sincePumpS: number;
  /** Был ли нажат ручной газ в прошлом кадре. */
  prevManualGas: boolean;
  /** Была ли нажата отдельная кнопка/жест пихания (Shift / стик вверх) в прошлом кадре. */
  prevPumpPress: boolean;
  /** Количество качков подряд в текущей серии. */
  pumps: number;
  /** True только в кадре, когда случился чистый качок. */
  pumped: boolean;
  /** Событие этого кадра: обычный качок, резонанс, рельеф («продавил») или сбой ритма. */
  pumpKind: PumpKind;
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
  /** Специальная кнопка/жест пихания корпусом (Shift или рывок стика вверх). */
  pumpPress?: boolean;
  brake: boolean;
  airborne: boolean;
  /** Встречный ветер, м/с (минус — попутный), и воздушный мешок за машиной, 0…1. */
  headwindMs: number;
  draft: number;
  /** Уклон дороги (минус — спуск), вес на колёсах (>1.08 — вдавило в ложбине), окно после посадки. */
  grade?: number;
  load?: number;
  justLanded?: boolean;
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

/** Идеальный интервал между качками для текущего уровня буста, с. */
export function overdriveCycleS(boost: number): number {
  return lerp(OVERDRIVE.CYCLE_BASE_S, OVERDRIVE.CYCLE_FAST_S, clamp(boost, 0, 1));
}

export function blankOverdriveState(): OverdriveState {
  return {
    boost: 0,
    tuck: 0,
    rock: 0,
    surge: 0,
    resonance: 0,
    streak: 0,
    cyclePhase: 0,
    inBeat: false,
    strain: 0,
    shimmyPhase: 0,
    shimmy: 0,
    atMax: false,
    maxHoldS: 0,
    lastSide: 0,
    sincePumpS: 99,
    prevManualGas: false,
    prevPumpPress: false,
    pumps: 0,
    pumped: false,
    pumpKind: 'none',
  };
}

/**
 * Множители расхода топлива/деталей и бонус очков от текущего перекрута.
 * Честная кривая «риск → награда»: чем выше буст, резонанс и разнос, тем выше множитель (до ×2.35).
 */
export function overdriveResourceRates(
  state: Pick<OverdriveState, 'boost' | 'strain'> & { resonance?: number },
  brakingAboveLimit: boolean
): OverdriveResourceRates {
  const b = clamp(state.boost, 0, 1);
  const st = clamp(state.strain, 0, 1);
  const res = clamp(state.resonance ?? 0, 0, 1);
  return {
    fuel: 1 + 2.0 * b + 0.45 * st,
    pads: brakingAboveLimit ? 1.85 : 1,
    oil: 1 + 2.8 * b + 1.2 * st * b,
    plugs: 1 + 3.6 * b + 1.5 * st * b,
    scoreMult: 1 + 0.75 * b + 0.25 * res * b + 0.35 * st,
  };
}

/** Напор воздуха: 1 — у лимита в штиль. Пригнувшись к баку или за фурой, воздух мешает меньше. */
function airPressure(speed: number, maxSpeed: number, headwindMs: number, draft: number, tuck: number): number {
  const air = Math.max(0, speed + headwindMs * 3.6) / Math.max(1, maxSpeed);
  const aeroCover = (1 - 0.45 * clamp(draft, 0, 1)) * (1 - 0.16 * clamp(tuck, 0, 1));
  return clamp(air * air * aeroCover, 0.38, 2.4);
}

/** Есть ли под колёсами рельеф для бонусного памп-толчка («продавил»): спуск, ложбина или посадка. */
function isTerrainPump(input: OverdriveInput): boolean {
  const downhill = (input.grade ?? 0) < -0.025;
  const compressed = (input.load ?? 1) > 1.08;
  return Boolean(input.justLanded) || downhill || compressed;
}

export function stepOverdrive(prev: OverdriveState, input: OverdriveInput): OverdriveState {
  const { dt, speed, maxSpeed, steer, manualGas, driveGas, brake, airborne, enabled } = input;
  const pumpPress = Boolean(input.pumpPress);
  const s: OverdriveState = {
    ...prev,
    pumped: false,
    pumpKind: 'none',
    prevManualGas: manualGas,
    prevPumpPress: pumpPress,
  };

  if (!enabled || maxSpeed <= 1) {
    s.boost = Math.max(0, s.boost - dt * 2.5);
    s.tuck = Math.max(0, s.tuck - dt * 3.2);
    s.rock = Math.max(0, s.rock - dt * 5.0);
    s.surge = Math.max(0, s.surge - dt * 4.0);
    s.resonance = Math.max(0, s.resonance - dt * 2.0);
    s.streak = 0;
    s.cyclePhase = 0;
    s.inBeat = false;
    s.strain = Math.max(0, s.strain - dt * 2.2);
    s.shimmy = 0;
    s.atMax = false;
    s.maxHoldS = 0;
    s.pumps = 0;
    s.lastSide = 0;
    return s;
  }

  const pressure = airPressure(speed, maxSpeed, input.headwindMs, input.draft, s.tuck);
  const cycleS = overdriveCycleS(s.boost);
  s.sincePumpS = Math.min(99, s.sincePumpS + dt);

  // Физический импульс толчка и рывка быстро сходят, создавая живую пульсацию на каждом качке.
  s.rock = Math.max(0, s.rock - dt * 3.6);
  s.surge = Math.max(0, s.surge - dt * 2.4);

  const canPull = speed >= maxSpeed * OVERDRIVE.PULL_FRAC;
  const nearLimit = speed >= maxSpeed * OVERDRIVE.ENGAGE_FRAC;
  const canGasPump = speed >= maxSpeed * OVERDRIVE.GAS_PUMP_FRAC || s.boost > 0.05;
  const canPump = canPull && driveGas && !brake && !airborne;

  if (canPump) {
    let attempted = false;
    let viaSteer = false;

    // 1. Выделенное «пихание» корпусом (Shift / рывок стика вверх) — работает внатяг и на верхах.
    if (pumpPress && !prev.prevPumpPress) {
      attempted = true;
    }

    // 2. Ритмичная подгазовка (короткие тапы газа выше порога вилли или при активном бусте).
    if (!attempted && canGasPump && manualGas && !prev.prevManualGas) {
      attempted = true;
    }

    // 3. Ритмичная раскачка рулём влево↔вправо у лимита (сохраняем привычный способ).
    if (!attempted && nearLimit) {
      const side: -1 | 0 | 1 = steer >= OVERDRIVE.STEER_THRESHOLD ? 1 : steer <= -OVERDRIVE.STEER_THRESHOLD ? -1 : 0;
      if (side !== 0 && side !== s.lastSide) {
        const firstRock = s.lastSide === 0 || s.sincePumpS > OVERDRIVE.RHYTHM_MAX_S;
        s.lastSide = side;
        if (firstRock) {
          // Первое отклонение задаёт начало ритма; обратное движение даёт качок.
          s.sincePumpS = 0;
        } else {
          attempted = true;
          viaSteer = true;
        }
      }
    }

    if (attempted) {
      const tooFast = s.pumps > 0 && s.sincePumpS < OVERDRIVE.RHYTHM_MIN_S;
      if (tooFast) {
        // Спам в противофазу сбивает раскачку вместо того, чтобы награждать долбёжку.
        s.pumpKind = 'misfire';
        s.resonance = Math.max(0, s.resonance - 0.35);
        s.streak = 0;
        s.sincePumpS = 0;
        if (s.boost >= OVERDRIVE.MAX_HOLD_FRAC) {
          s.strain = clamp(s.strain + 0.18, 0, 1);
        }
      } else {
        const inResonance =
          s.pumps > 0 &&
          Math.abs(s.sincePumpS - cycleS) <= OVERDRIVE.RESONANCE_HALF_S &&
          s.sincePumpS <= OVERDRIVE.RHYTHM_MAX_S;
        const fresh = s.pumps === 0 || s.sincePumpS > OVERDRIVE.RHYTHM_MAX_S;
        const terrain = isTerrainPump(input);

        if (inResonance) {
          s.streak += 1;
          s.resonance = clamp(s.resonance + 0.34, 0, 1);
        } else if (fresh) {
          s.streak = 0;
          s.resonance = Math.max(0, s.resonance * 0.4);
        } else {
          // Попал в допустимое окно, но чуть мимо пика качелей — резонанс держится мягко.
          s.resonance = clamp(s.resonance + 0.08, 0, 1);
        }

        s.pumped = true;
        s.pumps += 1;
        s.sincePumpS = 0;
        s.pumpKind = terrain ? 'terrain' : inResonance ? 'resonance' : 'normal';

        const resMul = 1 + 0.55 * s.resonance;
        const terrainMul = terrain ? 1.5 : 1;
        const steerScale = viaSteer ? 0.88 : 1;

        // Физический толчок корпуса и пинок ускорения (работает и «внатяг», и на максималке).
        s.rock = clamp(0.65 + 0.25 * s.resonance + (terrain ? 0.2 : 0), 0, 1);
        s.surge = clamp(0.55 * resMul * (terrain ? 1.3 : 1) * steerScale, 0, 1);

        // Пробитие потолка скорости включается ближе к лимиту.
        if (nearLimit) {
          const gain =
            (OVERDRIVE.PUMP_BOOST * resMul * terrainMul * steerScale * (1 - 0.24 * s.boost)) /
            clamp(pressure, 0.78, 1.45);
          s.boost = clamp(s.boost + gain, 0, 1);
        }
      }
    }
  } else if (brake || !canPull) {
    s.lastSide = 0;
    s.pumps = 0;
    s.streak = 0;
    s.resonance = Math.max(0, s.resonance - dt * 2.5);
  }

  // Спад перекрута: при торможении сразу, без качков — после короткой паузы (в мешке/на спуске держится дольше).
  if (brake || !driveGas) {
    s.boost = Math.max(0, s.boost - dt * (brake ? 2.4 : 0.8));
    s.resonance = Math.max(0, s.resonance - dt * 2.2);
    s.streak = 0;
  } else if (s.sincePumpS > OVERDRIVE.HOLD_GRACE_S) {
    const downhillHold = (input.grade ?? 0) < -0.025 ? 0.65 : 1;
    s.boost = Math.max(0, s.boost - dt * OVERDRIVE.DECAY_PER_S * pressure * downhillHold);
    s.resonance = Math.max(0, s.resonance - dt * 0.45);
    if (s.sincePumpS > OVERDRIVE.RHYTHM_MAX_S) s.streak = 0;
    if (s.boost <= 0.01) s.pumps = 0;
  }

  // Пригибание к баку («ложись на бак»): растёт от качков и удержания распердола, распрямляется на тормозе/паузе.
  const pumpingRecently = s.sincePumpS < OVERDRIVE.RHYTHM_MAX_S && canPump;
  const targetTuck =
    brake || !driveGas || airborne
      ? 0
      : clamp(Math.max(s.boost * 0.95, pumpingRecently ? 0.42 + 0.38 * s.resonance : 0) + (pumpPress ? 0.25 : 0), 0, 1);
  const tuckRate = targetTuck > s.tuck ? 5.2 : 2.6;
  s.tuck = clamp(s.tuck + (targetTuck - s.tuck) * Math.min(1, dt * tuckRate), 0, 1);

  // Фаза качелей для HUD и звука: 1.0 = идеальный момент следующего толчка.
  const activeCycle = canPump && (s.pumps > 0 || s.boost > 0.03) && s.sincePumpS <= OVERDRIVE.RHYTHM_MAX_S * 1.15;
  s.cyclePhase = activeCycle ? clamp(s.sincePumpS / cycleS, 0, 1.5) : 0;
  s.inBeat = activeCycle && Math.abs(s.sincePumpS - cycleS) <= OVERDRIVE.RESONANCE_HALF_S;

  // Упор в максимум и таймер непрерывного удержания (для достижения).
  const activeDrive = driveGas && !brake && !airborne;
  s.atMax = activeDrive && s.boost >= OVERDRIVE.MAX_HOLD_FRAC;
  s.maxHoldS = s.atMax ? s.maxHoldS + dt : 0;

  // Красная зона «разноса» (strain): нарастает выше STRAIN_START (78%), никогда не отключает байк.
  const targetStrain =
    brake || !driveGas
      ? 0
      : clamp((s.boost - OVERDRIVE.STRAIN_START) / (1 - OVERDRIVE.STRAIN_START), 0, 1) *
        (0.72 + 0.28 * clamp(s.maxHoldS / 4, 0, 1));
  const rate = targetStrain > s.strain ? 2.2 : 2.8;
  s.strain = clamp(s.strain + (targetStrain - s.strain) * Math.min(1, dt * rate), 0, 1);

  // Низкочастотное гуляние + нервное биение руля на красной зоне.
  if (s.strain > 0.02 && !airborne) {
    const freq = 3.0 + 2.6 * s.strain;
    s.shimmyPhase = (s.shimmyPhase + dt * freq) % (Math.PI * 200);
    const wave = 0.72 * Math.sin(s.shimmyPhase) + 0.28 * Math.sin(s.shimmyPhase * 2.73 + 0.9);
    s.shimmy = clamp(wave * s.strain, -1, 1);
  } else {
    s.shimmy = 0;
  }

  return s;
}

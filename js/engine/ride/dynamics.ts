/**
 * Продвинутая физика мотоцикла (СИ: м, м/с, рад, Н, Н·м, кг).
 * Без Three.js и DOM — детерминированный интегратор с фиксированным шагом
 * (120 Гц), честный баланс сил, перенос веса, круг сцепления шин (Pacejka),
 * динамика крена, 2-DOF подвеска (вилка + маятник), контакт с миром
 * (уклон, боковой ветер, сцепление биома и обочины) и полная телеметрия.
 */
import type { SurfaceKind, WorldContact } from '../world/surface.ts';

const G_ACCEL = 9.81;
const AIR_DENSITY = 1.225;
export const FIXED_DT = 1 / 120;

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export interface BikePhysicsParams {
  /** Масса байка + райдера, кг. */
  massKg: number;
  /** Колёсная база, м. */
  wheelbaseM: number;
  /** Высота центра масс, м. */
  cgHeightM: number;
  /** Доля статического веса на переднее колесо (0.45…0.52). */
  frontWeightBias: number;
  /** Радиус колеса, м. */
  wheelRadiusM: number;
  /** Пиковый крутящий момент двигателя, Н·м. */
  peakTorqueNm: number;
  /** Аэродинамическая площадь сопротивления Cd*A, м². */
  cdA: number;
  /** Коэффициент сопротивления качению. */
  crr: number;
  /** Максимальное тормозное усилие (перед + зад), Н. */
  maxBrakeForceN: number;
  /** Базовый коэффициент сцепления сухих шин μ. */
  dryMu: number;
  /** Максимальный физический угол крена, рад (например 0.78 ≈ 45°). */
  maxLeanRad: number;
  /** Жёсткость передней вилки, Н/м. */
  frontSpringK: number;
  /** Демпфирование передней вилки, Н·с/м. */
  frontDamperC: number;
  /** Жёсткость заднего амортизатора, Н/м. */
  rearSpringK: number;
  /** Демпфирование заднего амортизатора, Н·с/м. */
  rearDamperC: number;
  /** Максимальный ход подвески, м. */
  maxTravelM: number;
  /** Передаточные числа 1–6 (с учётом главной пары). */
  gearRatios: readonly number[];
  /** Красная зона оборотов, об/мин. */
  redlineRpm: number;
  /** Холостые обороты, об/мин. */
  idleRpm: number;
  /** Максимальная конструктивная скорость (для отсечки/ориентира), км/ч. */
  maxSpeedKmh: number;
  /** Квадрицикл (Qute): минимальный крен, жёстче подвеска. */
  isQute: boolean;
}

export const BIKE_PRESETS: Record<string, BikePhysicsParams> = {
  pulsar: {
    massKg: 235,
    wheelbaseM: 1.38,
    cgHeightM: 0.62,
    frontWeightBias: 0.49,
    wheelRadiusM: 0.33,
    peakTorqueNm: 24,
    cdA: 0.42,
    crr: 0.014,
    maxBrakeForceN: 2650,
    dryMu: 1.12,
    maxLeanRad: 0.76,
    frontSpringK: 14500,
    frontDamperC: 1550,
    rearSpringK: 16500,
    rearDamperC: 1750,
    maxTravelM: 0.13,
    gearRatios: [25.5, 17.5, 13.2, 10.5, 8.9, 7.8],
    redlineRpm: 10500,
    idleRpm: 1400,
    maxSpeedKmh: 165,
    isQute: false,
  },
  dominar: {
    massKg: 268,
    wheelbaseM: 1.45,
    cgHeightM: 0.64,
    frontWeightBias: 0.50,
    wheelRadiusM: 0.335,
    peakTorqueNm: 38,
    cdA: 0.44,
    crr: 0.014,
    maxBrakeForceN: 3150,
    dryMu: 1.18,
    maxLeanRad: 0.80,
    frontSpringK: 16500,
    frontDamperC: 1750,
    rearSpringK: 18500,
    rearDamperC: 1950,
    maxTravelM: 0.135,
    gearRatios: [21.0, 14.8, 11.2, 8.9, 7.3, 6.2],
    redlineRpm: 9500,
    idleRpm: 1350,
    maxSpeedKmh: 195,
    isQute: false,
  },
  boxer: {
    massKg: 205,
    wheelbaseM: 1.30,
    cgHeightM: 0.60,
    frontWeightBias: 0.47,
    wheelRadiusM: 0.32,
    peakTorqueNm: 14,
    cdA: 0.46,
    crr: 0.016,
    maxBrakeForceN: 1950,
    dryMu: 0.98,
    maxLeanRad: 0.66,
    frontSpringK: 11500,
    frontDamperC: 1250,
    rearSpringK: 13000,
    rearDamperC: 1400,
    maxTravelM: 0.125,
    gearRatios: [26.5, 18.2, 13.8, 11.1, 9.5, 8.5],
    redlineRpm: 8800,
    idleRpm: 1300,
    maxSpeedKmh: 118,
    isQute: false,
  },
  avenger: {
    massKg: 242,
    wheelbaseM: 1.49,
    cgHeightM: 0.54,
    frontWeightBias: 0.44,
    wheelRadiusM: 0.33,
    peakTorqueNm: 22,
    cdA: 0.48,
    crr: 0.015,
    maxBrakeForceN: 2450,
    dryMu: 1.06,
    maxLeanRad: 0.62,
    frontSpringK: 13000,
    frontDamperC: 1450,
    rearSpringK: 14500,
    rearDamperC: 1600,
    maxTravelM: 0.13,
    gearRatios: [23.5, 16.2, 12.2, 9.8, 8.3, 7.4],
    redlineRpm: 9000,
    idleRpm: 1250,
    maxSpeedKmh: 148,
    isQute: false,
  },
  qute: {
    massKg: 520,
    wheelbaseM: 1.92,
    cgHeightM: 0.68,
    frontWeightBias: 0.46,
    wheelRadiusM: 0.28,
    peakTorqueNm: 22,
    cdA: 0.78,
    crr: 0.018,
    maxBrakeForceN: 3600,
    dryMu: 0.92,
    maxLeanRad: 0.10,
    frontSpringK: 24000,
    frontDamperC: 2800,
    rearSpringK: 26000,
    rearDamperC: 3000,
    maxTravelM: 0.10,
    gearRatios: [24.0, 16.5, 12.4, 9.8, 8.3, 7.4],
    redlineRpm: 6500,
    idleRpm: 1000,
    maxSpeedKmh: 92,
    isQute: true,
  },
};

export interface DynamicsInput {
  /** Газ 0…1. */
  throttle: number;
  /** Тормоз 0…1. */
  brake: number;
  /** Руль −1 (лево) … +1 (право). */
  steer: number;
  /** Кривизна дороги (1/R), рад/м. */
  curvature: number;
  /** Мокрый асфальт 0…1. */
  wet: number;
  /** Воздушный мешок (слипстрим) 0…1. */
  draft: number;
  /** Высота дорожной неровности под передним колесом, м. */
  frontBumpM?: number;
  /** Высота дорожной неровности под задним колесом, м. */
  rearBumpM?: number;
  /** Контакт с миром (биом, уклон, боковой ветер, обочина, стыки). */
  world?: WorldContact;
  /** Продольный уклон (sin θ): >0 подъём, <0 спуск (если не задан world). */
  grade?: number;
  /** Боковой ветер, м/с (если не задан world). */
  crosswindMs?: number;
  /** В воздухе (прыжок с трамплина). */
  airborne?: boolean;
}

export interface DynamicsTelemetry {
  speedKmh: number;
  rpm: number;
  gear: number;
  longG: number;
  latG: number;
  leanDeg: number;
  steerDeg: number;
  frontLoadN: number;
  rearLoadN: number;
  frontTravelMm: number;
  rearTravelMm: number;
  driveForceN: number;
  brakeForceN: number;
  dragForceN: number;
  engineBrakeN: number;
  latForceN: number;
  /** Загрузка круга сцепления 0…1 (1 = на пределе скольжения). */
  tireUtilization: number;
  /** Текущий эффективный коэффициент сцепления μ. */
  effectiveMu: number;
  slipAngleDeg: number;
  draft: number;
  gradePct: number;
  crosswindMs: number;
  surfaceKind: SurfaceKind;
}

export interface DynamicsState {
  /** Продольная скорость, м/с. */
  vx: number;
  /** Боковая скорость относительно дороги, м/с. */
  vy: number;
  /** Позиция вдоль трассы, м. */
  s: number;
  /** Боковое смещение, м. */
  lat: number;
  /** Угол крена, рад (>0 наклон вправо). */
  lean: number;
  /** Скорость крена, рад/с. */
  leanVel: number;
  /** Фактический угол поворота руля, рад. */
  steerAngle: number;
  /** Передача 0 (нейтраль) … 6. */
  gear: number;
  /** Обороты двигателя, об/мин. */
  rpm: number;
  /** Остаток паузы переключения, с. */
  shiftTimer: number;
  /** Сжатие передней вилки, м (от свободного состояния, 0…maxTravelM). */
  frontTravel: number;
  /** Скорость сжатия передней вилки, м/с. */
  frontTravelVel: number;
  /** Сжатие заднего амортизатора, м. */
  rearTravel: number;
  /** Скорость сжатия заднего амортизатора, м/с. */
  rearTravelVel: number;
  /** Накопитель времени для фиксированного шага 120 Гц. */
  accum: number;
  /** Суммарное время симуляции, с. */
  time: number;
  /** Последний снимок телеметрии. */
  telemetry: DynamicsTelemetry;
}

/**
 * Упрощённая формула Пасейки (Magic Formula) для боковой силы шины:
 * линейна при малых углах увода, плавно выходит на полку μ*N при заносе.
 */
export function pacejkaLateral(slipRad: number, normalLoadN: number, mu: number): number {
  const N = Math.max(0, normalLoadN);
  if (N <= 0 || mu <= 0) return 0;
  const B = 9.5;
  const C = 1.35;
  return mu * N * Math.sin(C * Math.atan(B * slipRad));
}

/** Нормированная кривая крутящего момента двигателя (0…1) от доли оборотов. */
export function engineTorqueCurve(rpmFrac: number): number {
  const x = clamp(rpmFrac, 0, 1.05);
  // Плавная полка момента: ~0.68 на низах, пик 1.0 в районе 0.65–0.80, мягкий спад к отсечке.
  if (x >= 1.0) return Math.max(0, 1 - (x - 1.0) * 18);
  const low = 0.68 + 0.32 * Math.sin(clamp(x / 0.72, 0, 1) * (Math.PI / 2));
  const highDrop = x > 0.82 ? ((x - 0.82) / 0.18) ** 2 * 0.14 : 0;
  return clamp(low - highDrop, 0.25, 1);
}

/** Ограничивает пару сил (Fx, Fy) кругом сцепления μ*N. */
export function clampFrictionCircle(
  fx: number,
  fy: number,
  maxGripN: number,
): { fx: number; fy: number; utilization: number } {
  const cap = Math.max(1, maxGripN);
  const mag = Math.hypot(fx, fy);
  if (mag <= cap) return { fx, fy, utilization: mag / cap };
  const scale = cap / mag;
  return { fx: fx * scale, fy: fy * scale, utilization: 1 };
}

export function createDynamicsState(params: BikePhysicsParams = BIKE_PRESETS.pulsar): DynamicsState {
  const weightN = params.massKg * G_ACCEL;
  const staticFront = clamp((weightN * params.frontWeightBias) / params.frontSpringK, 0, params.maxTravelM * 0.7);
  const staticRear = clamp((weightN * (1 - params.frontWeightBias)) / params.rearSpringK, 0, params.maxTravelM * 0.7);
  return {
    vx: 0,
    vy: 0,
    s: 0,
    lat: 0,
    lean: 0,
    leanVel: 0,
    steerAngle: 0,
    gear: 0,
    rpm: params.idleRpm,
    shiftTimer: 0,
    frontTravel: staticFront,
    frontTravelVel: 0,
    rearTravel: staticRear,
    rearTravelVel: 0,
    accum: 0,
    time: 0,
    telemetry: {
      speedKmh: 0,
      rpm: params.idleRpm,
      gear: 0,
      longG: 0,
      latG: 0,
      leanDeg: 0,
      steerDeg: 0,
      frontLoadN: weightN * params.frontWeightBias,
      rearLoadN: weightN * (1 - params.frontWeightBias),
      frontTravelMm: staticFront * 1000,
      rearTravelMm: staticRear * 1000,
      driveForceN: 0,
      brakeForceN: 0,
      dragForceN: 0,
      engineBrakeN: 0,
      latForceN: 0,
      tireUtilization: 0,
      effectiveMu: params.dryMu,
      slipAngleDeg: 0,
      draft: 0,
      gradePct: 0,
      crosswindMs: 0,
      surfaceKind: 'asphalt',
    },
  };
}

/** Удар в подвеску при приземлении (impactVy в м/с, отрицательное — вниз). */
export function applyLandingImpulse(
  state: DynamicsState,
  impactVyMs: number,
  params: BikePhysicsParams,
): DynamicsState {
  const next = { ...state };
  const imp = clamp(Math.abs(impactVyMs) * 0.24, 0.15, 2.2);
  next.frontTravelVel = clamp(next.frontTravelVel + imp * (params.frontWeightBias * 2.1), -3, 3);
  next.rearTravelVel = clamp(next.rearTravelVel + imp * ((1 - params.frontWeightBias) * 2.1), -3, 3);
  return next;
}

function stepFixed(s: DynamicsState, input: DynamicsInput, p: BikePhysicsParams, dt: number): void {
  const throttle = clamp(input.throttle, 0, 1);
  const brake = clamp(input.brake, 0, 1);
  const steer = clamp(input.steer, -1, 1);
  const world = input.world;
  const wet = clamp(world ? world.wet : input.wet, 0, 1);
  const draft = clamp(input.draft, 0, 1);
  const airborne = !!input.airborne;
  const frontBump = input.frontBumpM ?? world?.frontBumpM ?? 0;
  const rearBump = input.rearBumpM ?? world?.rearBumpM ?? 0;
  const gripMul = world ? world.gripMul : 1;
  const rollMul = world ? world.rollMul : 1;
  const grade = clamp(input.grade ?? world?.grade ?? 0, -0.35, 0.35);
  const crosswindMs = input.crosswindMs ?? world?.crosswindMs ?? 0;
  const curvature = world ? world.curvature : input.curvature;
  const surfaceKind: SurfaceKind = world ? world.surfaceKind : 'asphalt';

  const weightN = p.massKg * G_ACCEL;
  // Сцепление = базовое μ байка × покрытие мира × мокрый асфальт (−35%).
  const effectiveMu = p.dryMu * gripMul * (1 - 0.35 * wet);

  /* --- 1. Коробка передач и обороты --- */
  if (s.shiftTimer > 0) s.shiftTimer = Math.max(0, s.shiftTimer - dt);
  const wheelOmega = s.vx / Math.max(0.15, p.wheelRadiusM);
  const speedKmh = s.vx * 3.6;

  if (speedKmh < 1.5 && throttle < 0.05) {
    s.gear = 0;
    s.rpm = p.idleRpm;
  } else {
    if (s.gear === 0) s.gear = 1;
    const ratio = p.gearRatios[s.gear - 1] ?? p.gearRatios[p.gearRatios.length - 1];
    const drivenRpm = (wheelOmega * ratio * 60) / (Math.PI * 2);
    // Сцепление мягко подхватывает на трогании, не давая мотору заглохнуть.
    s.rpm = clamp(Math.max(p.idleRpm + throttle * 1600, drivenRpm), p.idleRpm, p.redlineRpm * 1.03);

    if (s.shiftTimer <= 0 && !airborne) {
      if (s.gear < p.gearRatios.length && s.rpm >= p.redlineRpm * 0.90) {
        s.gear += 1;
        s.shiftTimer = 0.14;
      } else if (s.gear > 1 && s.rpm <= p.redlineRpm * 0.42 && throttle < 0.85) {
        s.gear -= 1;
        s.shiftTimer = 0.14;
      } else if (s.gear > 1 && s.rpm <= p.redlineRpm * 0.34) {
        s.gear -= 1;
        s.shiftTimer = 0.14;
      }
    }
  }

  const activeRatio = s.gear > 0 ? p.gearRatios[s.gear - 1] : 0;
  const rpmFrac = clamp((s.rpm - p.idleRpm) / Math.max(1, p.redlineRpm - p.idleRpm), 0, 1.05);
  // Короткий разрыв тяги при переключении (первые 70 мс).
  const shiftCut = s.shiftTimer > 0.07 ? 0.25 : 1.0;

  /* --- 2. Продольные силы --- */
  const torqueNm = p.peakTorqueNm * engineTorqueCurve(rpmFrac) * throttle * shiftCut;
  const rawDriveN = airborne || s.gear <= 0 ? 0 : (torqueNm * activeRatio * 0.91) / p.wheelRadiusM;
  // Мягкая отсечка по максимальной скорости.
  const maxVx = p.maxSpeedKmh / 3.6 * (1 + 0.08 * draft);
  const limiter = s.vx > maxVx ? clamp(1 - (s.vx - maxVx) / 3, 0, 1) : 1;
  const driveForceN = rawDriveN * limiter;

  // Торможение двигателем при отпущенном газе.
  const engineBrakeN = airborne || s.gear <= 0 || throttle > 0.08 || s.vx < 0.5
    ? 0
    : ((0.09 + 0.22 * rpmFrac) * p.peakTorqueNm * activeRatio * 0.28) / p.wheelRadiusM;

  // Аэродинамика: честный квадрат скорости + разрежение в слипстриме (−35% CdA).
  const dragForceN = 0.5 * AIR_DENSITY * p.cdA * (1 - 0.35 * draft) * s.vx * s.vx;
  const rollForceN = airborne || s.vx < 0.05 ? 0 : p.crr * rollMul * weightN;
  // Гравитация на подъёме/спуске: F = −m*g*sin(θ).
  const gradeForceN = -weightN * grade;
  const rawBrakeN = airborne || s.vx < 0.05 ? 0 : brake * p.maxBrakeForceN;

  /* --- 3. Динамический перенос веса (перед / зад) --- */
  const estAx = (driveForceN - rawBrakeN - dragForceN - rollForceN - engineBrakeN + gradeForceN) / p.massKg;
  const loadTransferN = airborne ? 0 : clamp((p.massKg * estAx * p.cgHeightM) / p.wheelbaseM, -weightN * 0.44, weightN * 0.44);
  const frontLoadN = airborne ? 0 : clamp(weightN * p.frontWeightBias - loadTransferN, weightN * 0.06, weightN * 0.94);
  const rearLoadN = airborne ? 0 : clamp(weightN - frontLoadN, weightN * 0.06, weightN * 0.94);

  /* --- 4. Крен (roll) и боковые силы (круг сцепления + Пасейка) --- */
  const airFactor = airborne ? 0.25 : 1;
  // Угол поворота руля: больше на малых скоростях, точнее на трассе.
  const speedNorm = clamp(s.vx / 45, 0, 1);
  const targetSteer = steer * (0.34 * (1 - speedNorm) + 0.11 * speedNorm);
  s.steerAngle += (targetSteer - s.steerAngle) * Math.min(1, dt * 14);

  // Боковой ветер (вантовый мост, поля): сила и лёгкий ветровой крен в сторону сноса.
  const sideArea = p.isQute ? 1.8 : 1.35;
  const crosswindForceN = 0.5 * AIR_DENSITY * sideArea * crosswindMs * Math.abs(crosswindMs);
  const windLeanBias = p.isQute ? 0 : clamp((crosswindForceN / weightN) * 0.45, -0.14, 0.14);

  // Целевой угол крена: сумма желаемого заклада от руля и ветрового крена.
  const targetLean = clamp(steer * p.maxLeanRad * (0.35 + 0.65 * speedNorm) + windLeanBias, -p.maxLeanRad, p.maxLeanRad);
  const leanK = p.isQute ? 85 : 38;
  const leanC = p.isQute ? 16 : 9.5;
  const leanAcc = -leanK * (s.lean - targetLean) - leanC * s.leanVel;
  s.leanVel = clamp(s.leanVel + leanAcc * dt, -6, 6);
  s.lean = clamp(s.lean + s.leanVel * dt, -p.maxLeanRad, p.maxLeanRad);

  // Угол увода и боковая сила шины: крен создаёт центростремительную тягу g*tan(lean).
  const desiredLatVel = (p.isQute ? steer * (5.5 + s.vx * 0.14) : Math.tan(s.lean) * (6.5 + s.vx * 0.22)) * airFactor;
  const slipAngle = airborne
    ? 0
    : clamp((desiredLatVel - s.vy) / Math.max(6, s.vx * 0.5 + 4), -0.45, 0.45);
  const rawLatForceN = airborne ? 0 : pacejkaLateral(slipAngle, frontLoadN + rearLoadN, effectiveMu);
  // Центробежная сила от кривизны дороги.
  const centrifugalN = -curvature * p.massKg * s.vx * s.vx * airFactor;

  // Круг сцепления: ограничиваем суммарные продольные и боковые силы шин пределом μ*N.
  const netLongTire = driveForceN - rawBrakeN - engineBrakeN;
  const clampedTire = airborne
    ? { fx: 0, fy: 0, utilization: 0 }
    : clampFrictionCircle(netLongTire, rawLatForceN, effectiveMu * weightN);

  const ax = (clampedTire.fx - dragForceN - rollForceN + gradeForceN) / p.massKg;
  const ay = (clampedTire.fy + centrifugalN + crosswindForceN) / p.massKg;

  s.vx = Math.max(0, s.vx + ax * dt);
  if (s.vx < 0.05 && brake > 0.1 && throttle < 0.05) s.vx = 0;
  s.vy = clamp(s.vy + ay * dt, -18, 18);
  // Естественное затухание боковой скорости при выпрямлении.
  if (!airborne && Math.abs(steer) < 0.05) s.vy *= Math.max(0, 1 - dt * 5.5);

  s.s += s.vx * dt;
  s.lat += s.vy * dt;

  /* --- 5. 2-DOF подвеска (передняя вилка + задний амортизатор) --- */
  if (airborne) {
    const droop = Math.min(1, dt * 10);
    s.frontTravel *= 1 - droop;
    s.frontTravelVel *= 1 - droop;
    s.rearTravel *= 1 - droop;
    s.rearTravelVel *= 1 - droop;
  } else {
    // Прогрессивный отбойник в последних 20 % хода предотвращает жёсткий пробой.
    const bumpStop = (travel: number) => {
      const ratio = travel / p.maxTravelM;
      return ratio > 0.8 ? 1 + ((ratio - 0.8) / 0.2) ** 2 * 3.5 : 1;
    };
    const fTarget = frontLoadN / p.frontSpringK + frontBump;
    const fAcc = (fTarget - s.frontTravel) * (p.frontSpringK / (p.massKg * 0.45)) * bumpStop(s.frontTravel)
      - (p.frontDamperC / (p.massKg * 0.45)) * s.frontTravelVel;
    s.frontTravelVel = clamp(s.frontTravelVel + fAcc * dt, -2.5, 2.5);
    s.frontTravel = clamp(s.frontTravel + s.frontTravelVel * dt, 0, p.maxTravelM);

    const rTarget = rearLoadN / p.rearSpringK + rearBump;
    const rAcc = (rTarget - s.rearTravel) * (p.rearSpringK / (p.massKg * 0.55)) * bumpStop(s.rearTravel)
      - (p.rearDamperC / (p.massKg * 0.55)) * s.rearTravelVel;
    s.rearTravelVel = clamp(s.rearTravelVel + rAcc * dt, -2.5, 2.5);
    s.rearTravel = clamp(s.rearTravel + s.rearTravelVel * dt, 0, p.maxTravelM);
  }

  s.time += dt;
  s.telemetry = {
    speedKmh: s.vx * 3.6,
    rpm: s.rpm,
    gear: s.gear,
    longG: ax / G_ACCEL,
    latG: ay / G_ACCEL,
    leanDeg: (s.lean * 180) / Math.PI,
    steerDeg: (s.steerAngle * 180) / Math.PI,
    frontLoadN,
    rearLoadN,
    frontTravelMm: s.frontTravel * 1000,
    rearTravelMm: s.rearTravel * 1000,
    driveForceN,
    brakeForceN: rawBrakeN,
    dragForceN,
    engineBrakeN,
    latForceN: clampedTire.fy,
    tireUtilization: clampedTire.utilization,
    effectiveMu,
    slipAngleDeg: (slipAngle * 180) / Math.PI,
    draft,
    gradePct: grade * 100,
    crosswindMs,
    surfaceKind,
  };
}

/**
 * Делает шаг физической симуляции с фиксированным подшагом 120 Гц.
 * Результат не зависит от FPS рендера (30, 60 или 144 Гц).
 */
export function stepDynamics(
  prev: DynamicsState,
  input: DynamicsInput,
  params: BikePhysicsParams,
  dt: number,
): DynamicsState {
  const s: DynamicsState = { ...prev, telemetry: { ...prev.telemetry } };
  const clampedDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
  s.accum += clampedDt;
  let steps = 0;
  while (s.accum >= FIXED_DT && steps < 12) {
    stepFixed(s, input, params, FIXED_DT);
    s.accum -= FIXED_DT;
    steps += 1;
  }
  return s;
}

/**
 * Строит физические параметры BikePhysicsParams из игрового байка и тюнинга.
 * Единый источник правды для основной игры и испытательного стенда (chamber).
 */
export function physicsParamsForBike(bike: {
  id?: string;
  variant?: string;
  vType?: string;
  maxSpeed?: number;
  accel?: number;
  brakeDecel?: number;
  tireGripMult?: number;
  isQute?: boolean;
}): BikePhysicsParams {
  const key = bike.isQute || bike.vType === 'qute'
    ? 'qute'
    : bike.id?.includes('dominar')
      ? 'dominar'
      : bike.variant === 'boxer'
        ? 'boxer'
        : bike.variant === 'avenger'
          ? 'avenger'
          : 'pulsar';
  const base = BIKE_PRESETS[key] ?? BIKE_PRESETS.pulsar;
  const maxSpeedKmh = typeof bike.maxSpeed === 'number' && bike.maxSpeed > 20 ? bike.maxSpeed : base.maxSpeedKmh;
  const speedScale = maxSpeedKmh / base.maxSpeedKmh;
  const gripMult = typeof bike.tireGripMult === 'number' && bike.tireGripMult > 0 ? bike.tireGripMult : 1;
  return {
    ...base,
    maxSpeedKmh,
    peakTorqueNm: base.peakTorqueNm * clamp(speedScale, 0.7, 1.8),
    dryMu: clamp(base.dryMu * gripMult, 0.6, 1.6),
    isQute: !!bike.isQute || base.isQute,
  };
}

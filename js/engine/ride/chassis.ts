/**
 * Физическая классификация и профили управления транспортных средств:
 *   - two_wheel  — мотоциклы трёх семейств: commuter (Boxer), sport (Pulsar/Dominar), cruiser (Avenger);
 *   - four_wheel — автомобили Qute (understeer) и Qute Юры (спортивный oversteer / занос);
 *   - walker     — пеший режим (без подвески и крена).
 *
 * Чистый модуль без Three.js и DOM: единый источник параметров для bike.ts,
 * suspension.ts, stunts.ts, gearbox.ts, loop/pose.ts, loop/ride.ts и camera/follow.ts.
 */

import { BIKE_FRAMES } from './bikeFrame.ts';
import { isQuteBody, isYuraType } from './vehicle.ts';
import { isWalkerBike } from './walker.ts';

export type VehicleKind = 'two_wheel' | 'four_wheel' | 'walker';
type RollModel = 'inward' | 'outward' | 'none';

export interface VehicleHandlingProfile {
  readonly kind: VehicleKind;
  readonly wheelbaseM: number;
  readonly halfWidthM: number;
  /** Полуширина контакта с трафиком, медианой и препятствиями, м. */
  readonly hitHalfWidthM: number;
  /** Точка глаз в кокпите: высота и смещение вперёд (−) / назад (+) от центра, м. */
  readonly seatHeightM: number;
  readonly seatForwardM: number;
  readonly aeroDrag: number;
  readonly rollingDrag: number;
  /** Отклик и инерция руления на малой (40 км/ч) и высокой (180 км/ч) скорости. */
  readonly steerRespSlow: number;
  readonly steerRespFast: number;
  readonly latSpeedSlow: number;
  readonly latSpeedFast: number;
  readonly latInertiaSlow: number;
  readonly latInertiaFast: number;
  readonly nonlinearExp: number;
  /** Модель крена шасси: внутрь (мото), наружу (авто), нет (пеший). */
  readonly rollModel: RollModel;
  readonly maxRollRad: number;
  /** Скорость нарастания крена (на малой / высокой скорости). */
  readonly rollRateSlow: number;
  readonly rollRateFast: number;
  /** Сцепление и баланс поворачиваемости. */
  readonly baseGrip: number;
  /** Насколько сильно центробежная сила давит на корпус в дуге. */
  readonly centrifugalCoeff: number;
  /** Недостаточная поворачиваемость на пределе (0 у байка, >0 у авто). */
  readonly understeerFactor: number;
  /** Склонность задней оси к управляемому заносу (повышена у Qute Юры). */
  readonly oversteerBias: number;
  /** Чувствительность к боковому ветру (авто и тяжёлый круизёр устойчивее). */
  readonly windSensitivity: number;
  /** Подвеска: жёсткость пружины, демпфирование и масштаб клевка от ускорения. */
  readonly suspStiffness: number;
  readonly suspDamping: number;
  readonly pitchScale: number;
  /** Трансмиссия и тормоза: торможение двигателем, провал тяги и базовое замедление тормозов (км/ч/с). */
  readonly engineBrakeScale: number;
  readonly shiftDipMult: number;
  readonly baseBrakeDecel: number;
  /** Компенсация крена в кокпите (0..1): мотоциклист держит горизонт, в авто кабина кренится с кузовом. */
  readonly cockpitHorizonKeep: number;
  readonly canWheelie: boolean;
  readonly canStoppie: boolean;
  readonly canDriftLaunch: boolean;
}

/** Двухколёсный спорт-стрит / нейкед (Pulsar / Dominar): глубокий заклад, чёткая перекладка. */
export const TWO_WHEEL_PROFILE: Readonly<VehicleHandlingProfile> = Object.freeze({
  kind: 'two_wheel',
  wheelbaseM: BIKE_FRAMES.pulsar.wheelbaseM,
  halfWidthM: 0.42,
  hitHalfWidthM: 0.38,
  seatHeightM: 1.56,
  seatForwardM: 0.35,
  aeroDrag: 0.00095,
  rollingDrag: 6.2,
  steerRespSlow: 4.0,
  steerRespFast: 4.2,
  latSpeedSlow: 5.0,
  latSpeedFast: 12.2,
  latInertiaSlow: 4.8,
  latInertiaFast: 5.4,
  nonlinearExp: 1.68,
  rollModel: 'inward',
  maxRollRad: 0.58,
  rollRateSlow: 7.5,
  rollRateFast: 5.5,
  baseGrip: 1.0,
  centrifugalCoeff: 0.038,
  understeerFactor: 0,
  oversteerBias: 0,
  windSensitivity: 1.0,
  suspStiffness: 145,
  suspDamping: 17,
  pitchScale: 0.00145,
  engineBrakeScale: 1.0,
  shiftDipMult: 0.78,
  baseBrakeDecel: 95,
  cockpitHorizonKeep: 0.68,
  canWheelie: true,
  canStoppie: true,
  canDriftLaunch: false,
});

/** Двухколёсный дорожный утилитарник (Boxer): лёгкий и юркий в городе, мягкая подвеска. */
export const TWO_WHEEL_COMMUTER_PROFILE: Readonly<VehicleHandlingProfile> = Object.freeze({
  ...TWO_WHEEL_PROFILE,
  wheelbaseM: BIKE_FRAMES.boxer.wheelbaseM,
  steerRespSlow: 4.4,
  steerRespFast: 3.9,
  latSpeedSlow: 5.4,
  latSpeedFast: 11.4,
  latInertiaSlow: 5.1,
  latInertiaFast: 5.0,
  maxRollRad: 0.52,
  rollRateSlow: 8.2,
  rollRateFast: 6.0,
  suspStiffness: 132,
  suspDamping: 16,
  pitchScale: 0.00155,
});

/** Двухколёсный круизёр / чоппер (Avenger 220): длинная база, плавная перекладка, ниже заклад. */
export const TWO_WHEEL_CRUISER_PROFILE: Readonly<VehicleHandlingProfile> = Object.freeze({
  ...TWO_WHEEL_PROFILE,
  wheelbaseM: BIKE_FRAMES.avenger.wheelbaseM,
  steerRespSlow: 3.5,
  steerRespFast: 3.6,
  latSpeedSlow: 4.5,
  latSpeedFast: 11.2,
  latInertiaSlow: 4.3,
  latInertiaFast: 4.6,
  maxRollRad: 0.46,
  rollRateSlow: 6.4,
  rollRateFast: 4.8,
  windSensitivity: 0.85,
  suspStiffness: 158,
  suspDamping: 19,
  pitchScale: 0.00115,
  baseBrakeDecel: 90,
  canStoppie: false,
});

/** Четырёхколёсный автомобиль (Bajaj Qute): крен кузова наружу, 4 пятна контакта, лёгкий understeer на пределе. */
export const FOUR_WHEEL_PROFILE: Readonly<VehicleHandlingProfile> = Object.freeze({
  kind: 'four_wheel',
  wheelbaseM: 1.92,
  halfWidthM: 0.78,
  hitHalfWidthM: 0.66,
  seatHeightM: 1.33,
  seatForwardM: -0.14,
  aeroDrag: 0.00112,
  rollingDrag: 5.4,
  steerRespSlow: 3.8,
  steerRespFast: 3.4,
  latSpeedSlow: 4.4,
  latSpeedFast: 9.8,
  latInertiaSlow: 4.2,
  latInertiaFast: 4.4,
  nonlinearExp: 1.45,
  rollModel: 'outward',
  maxRollRad: 0.095,
  rollRateSlow: 9.0,
  rollRateFast: 8.5,
  baseGrip: 1.16,
  centrifugalCoeff: 0.034,
  understeerFactor: 0.24,
  oversteerBias: 0.08,
  windSensitivity: 0.55,
  suspStiffness: 210,
  suspDamping: 24,
  pitchScale: 0.0005,
  engineBrakeScale: 0.72,
  shiftDipMult: 0.84,
  baseBrakeDecel: 76,
  cockpitHorizonKeep: 0.15,
  canWheelie: false,
  canStoppie: false,
  canDriftLaunch: false,
});

/** Заряженный Qute Юры Волкова: 4 колеса с заднеприводным oversteer-балансом для управляемого заноса. */
export const FOUR_WHEEL_SPORT_PROFILE: Readonly<VehicleHandlingProfile> = Object.freeze({
  ...FOUR_WHEEL_PROFILE,
  steerRespSlow: 4.2,
  steerRespFast: 3.9,
  latSpeedSlow: 4.8,
  latSpeedFast: 11.2,
  latInertiaSlow: 4.6,
  latInertiaFast: 4.9,
  baseGrip: 1.08,
  centrifugalCoeff: 0.044,
  understeerFactor: 0.08,
  oversteerBias: 0.34,
  suspStiffness: 235,
  suspDamping: 26,
  pitchScale: 0.00042,
  engineBrakeScale: 0.65,
  shiftDipMult: 0.9,
  baseBrakeDecel: 84,
  canDriftLaunch: true,
});

/** Пеший режим: без подвески, крена и центробежного сноса. */
export const WALKER_PROFILE: Readonly<VehicleHandlingProfile> = Object.freeze({
  kind: 'walker',
  wheelbaseM: 0.6,
  halfWidthM: 0.35,
  hitHalfWidthM: 0.38,
  seatHeightM: 1.56,
  seatForwardM: 0.35,
  aeroDrag: 0,
  rollingDrag: 8.0,
  steerRespSlow: 5.0,
  steerRespFast: 5.0,
  latSpeedSlow: 3.2,
  latSpeedFast: 3.2,
  latInertiaSlow: 6.0,
  latInertiaFast: 6.0,
  nonlinearExp: 1.15,
  rollModel: 'none',
  maxRollRad: 0,
  rollRateSlow: 10,
  rollRateFast: 10,
  baseGrip: 1.5,
  centrifugalCoeff: 0,
  understeerFactor: 0,
  oversteerBias: 0,
  windSensitivity: 0.2,
  suspStiffness: 150,
  suspDamping: 18,
  pitchScale: 0,
  engineBrakeScale: 0,
  shiftDipMult: 1,
  baseBrakeDecel: 95,
  cockpitHorizonKeep: 1,
  canWheelie: false,
  canStoppie: false,
  canDriftLaunch: false,
});

export interface VehicleDescriptor {
  id?: string;
  vType?: string;
  variant?: string;
  isWalker?: boolean;
  handlingProfile?: Readonly<VehicleHandlingProfile>;
}

/** Определяет класс транспорта (2 колеса, 4 колеса, пеший). */
export function vehicleKindOf(vehicle: VehicleDescriptor | null | undefined): VehicleKind {
  if (vehicle?.handlingProfile) return vehicle.handlingProfile.kind;
  if (isWalkerBike(vehicle)) return 'walker';
  if (isQuteBody(vehicle?.vType)) return 'four_wheel';
  return 'two_wheel';
}

/** Возвращает физический профиль шасси по описанию транспорта из каталога. */
export function resolveVehicleProfile(vehicle: VehicleDescriptor | null | undefined): Readonly<VehicleHandlingProfile> {
  if (vehicle?.handlingProfile) return vehicle.handlingProfile;
  if (isWalkerBike(vehicle)) return WALKER_PROFILE;
  if (isYuraType(vehicle?.vType)) return FOUR_WHEEL_SPORT_PROFILE;
  if (isQuteBody(vehicle?.vType)) return FOUR_WHEEL_PROFILE;
  const variant = vehicle?.variant;
  if (variant === 'boxer' || vehicle?.id?.startsWith('boxer')) return TWO_WHEEL_COMMUTER_PROFILE;
  if (variant === 'avenger' || vehicle?.id?.startsWith('avenger')) return TWO_WHEEL_CRUISER_PROFILE;
  return TWO_WHEEL_PROFILE;
}

/**
 * Геометрия Аккермана для передней оси 4-колёсного автомобиля:
 * внутреннее колесо поворачивается на больший угол, чем внешнее.
 * Знак steerRad совпадает с Three.js rotation.y (+влево, -вправо).
 */
export function ackermannAngles(
  steerRad: number,
  wheelbaseM: number,
  trackWidthM: number
): { left: number; right: number } {
  const absAngle = Math.abs(steerRad);
  if (absAngle < 1e-4 || wheelbaseM <= 0 || trackWidthM <= 0) {
    return { left: 0, right: 0 };
  }
  const L = wheelbaseM;
  const halfW = trackWidthM * 0.5;
  const turnRadius = L / Math.tan(Math.min(absAngle, 1.1));
  const inner = Math.atan(L / Math.max(0.25, turnRadius - halfW));
  const outer = Math.atan(L / (turnRadius + halfW));
  // steerRad > 0 — поворот влево (левое колесо внутреннее), < 0 — вправо (правое внутреннее).
  return steerRad > 0 ? { left: inner, right: outer } : { left: -outer, right: -inner };
}

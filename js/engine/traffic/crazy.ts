/**
 * «Ебнутые» (неадекватные) водители: глобальное свойство для всех видов транспорта.
 * У каждого типа транспорта своя вероятность заспавниться неадекватом; поведение
 * включает агрессивные перестроения («шашки»), подрезание игрока, повышенную
 * скорость, игнорирование дальнего света, нервное виляние в полосе и повышенный
 * шанс выходок (дверь, мусор, гиря). Чистый модуль без Three.js и DOM.
 */

import type { TrafficModel } from '../world/biomeTypes.ts';

/**
 * Вероятность встретить неадекватного водителя для каждого типа транспорта.
 * От самых отбитых (самокаты, такси, байки) до редких, но пугающих (фуры, автобусы).
 */
export const CRAZY_CHANCE_BY_TYPE: Readonly<Record<TrafficModel, number>> = Object.freeze({
  scooter: 0.22,
  taxi: 0.18,
  moto: 0.16,
  gazelle_van: 0.14,
  suv: 0.14,
  gazelle_flatbed: 0.12,
  qashqai: 0.12,
  hatchback: 0.12,
  sedan: 0.1,
  crossover: 0.1,
  qute_traffic: 0.08,
  kamaz: 0.07,
  truck: 0.06,
  bus: 0.05,
});

/** Параметры поведения и визуального строба неадекватного водителя. */
export const CRAZY_PARAMS = Object.freeze({
  /** Прибавка к целевой скорости для легковых, мото, самокатов и Qute, км/ч. */
  lightSpeedBonusKmh: 15,
  /** Прибавка к целевой скорости для тяжёлых (КАМАЗ, фура, автобус), км/ч. */
  heavySpeedBonusKmh: 9,
  /** Обычная скорость перестроения поперёк полосы, м/с. */
  normalLaneChangeMps: 4.2,
  /** Резкое перестроение неадеквата поперёк полосы, м/с. */
  crazyLaneChangeMps: 5.8,
  /** Дистанция до медленной машины впереди, при которой неадекват лезет в шашки, м. */
  overtakeGapM: 34,
  /** Сколько секунд держит полосу после обгона (короче обычных 5–8 с). */
  laneHoldS: 3.5,
  /** Минимальная дистанция впереди игрока для подрезания (чтобы игрок успел увернуться), м. */
  cutInMinDistM: 22,
  /** Максимальная дистанция впереди игрока для подрезания, м. */
  cutInMaxDistM: 75,
  /** Пауза между подрезаниями одного водителя, с. */
  cutInCooldownS: 5.5,
  /** Множитель шансов выходок водителя (мусор, дверь, гиря). */
  driverActionMult: 2.5,
  /** Амплитуда нервного покачивания в полосе для лёгкого транспорта, м. */
  wobbleAmpLightM: 0.2,
  /** Амплитуда нервного покачивания в полосе для тяжёлого транспорта, м. */
  wobbleAmpHeavyM: 0.1,
  /** Частота нервного покачивания, Гц. */
  wobbleFreqHz: 1.35,
  /** Период переключения красно-оранжевого строба маячка, мс. */
  strobePeriodMs: 140,
} as const);

const HEAVY_TYPES: ReadonlySet<TrafficModel> = new Set(['kamaz', 'truck', 'bus']);

function isHeavyModel(type: TrafficModel): boolean {
  return HEAVY_TYPES.has(type);
}

/** Вероятность неадекватного водителя для конкретного типа транспорта. */
export function crazyChanceFor(type: TrafficModel): number {
  return CRAZY_CHANCE_BY_TYPE[type] ?? 0.1;
}

/** Детерминированный бросок при спавне машины из пула. */
export function rollCrazyDriver(type: TrafficModel, roll: number): boolean {
  if (!Number.isFinite(roll)) return false;
  return roll >= 0 && roll < crazyChanceFor(type);
}

/** Прибавка скорости для неадекватного водителя с учётом массы транспорта. */
export function crazySpeedBonus(type: TrafficModel): number {
  return isHeavyModel(type) ? CRAZY_PARAMS.heavySpeedBonusKmh : CRAZY_PARAMS.lightSpeedBonusKmh;
}

/** Скорость смещения поперёк дороги при перестроении, м/с. */
export function crazyLaneChangeSpeed(crazy: boolean): number {
  return crazy ? CRAZY_PARAMS.crazyLaneChangeMps : CRAZY_PARAMS.normalLaneChangeMps;
}

/** Неадекват догоняет медленного лидера и ищет свободную соседнюю полосу для «шашек». */
export function crazyWantsOvertake(gapM: number, ownTargetKmh: number, leaderSpeedKmh: number): boolean {
  return gapM <= CRAZY_PARAMS.overtakeGapM && leaderSpeedKmh < ownTargetKmh - 3;
}

/**
 * Пора ли неадеквату подрезать игрока: он впереди игрока в читаемом окне
 * [cutInMinDistM, cutInMaxDistM] и кулдаун прошёл.
 */
export function crazyWantsCutIn(aheadM: number, cooldownLeftS: number): boolean {
  return cooldownLeftS <= 0 && aheadM >= CRAZY_PARAMS.cutInMinDistM && aheadM <= CRAZY_PARAMS.cutInMaxDistM;
}

/**
 * Лёгкое нервное виляние внутри полосы: выдаёт смещение (м) и поперечную скорость (м/с).
 * На стоящей машине (speedKmh < 12) плавно гасится в ноль.
 */
export function crazyWobble(
  type: TrafficModel,
  speedKmh: number,
  timeS: number,
  phase: number
): { offset: number; rate: number } {
  if (speedKmh < 12) return { offset: 0, rate: 0 };
  const speedScale = Math.min(1, (speedKmh - 12) / 30);
  const amp = (isHeavyModel(type) ? CRAZY_PARAMS.wobbleAmpHeavyM : CRAZY_PARAMS.wobbleAmpLightM) * speedScale;
  const omega = Math.PI * 2 * CRAZY_PARAMS.wobbleFreqHz;
  const angle = timeS * omega + phase;
  return {
    offset: Math.sin(angle) * amp,
    rate: Math.cos(angle) * amp * omega,
  };
}

/** Состояние визуального строба и пульсации метки в кадре. */
export function crazyStrobe(nowMs: number, phase: number): { left: boolean; right: boolean; pulse: number } {
  const step = Math.floor((nowMs + phase * 1000) / CRAZY_PARAMS.strobePeriodMs);
  const left = step % 2 === 0;
  const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.011 + phase);
  return { left, right: !left, pulse };
}

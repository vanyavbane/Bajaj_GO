/**
 * Физические свойства мира и дорожного покрытия без Three.js и DOM.
 * Связывает биом (асфальт, МКАД, горы, вантовый мост, тоннель), обочину,
 * уклон дороги, кривизну и погоду в единый WorldContact для физического движка.
 */
import { clamp, lerp } from '../math.ts';
import type { BiomeId } from './biomeTypes.ts';
import { windGust, windOnRoad, windSwirl } from './wind.ts';

type SurfaceKind = 'asphalt' | 'highway' | 'bridge' | 'tunnel' | 'shoulder';

export interface BiomeSurfaceSpec {
  /** Множитель сцепления покрытия (1.0 — стандартный сухой асфальт). */
  gripMul: number;
  /** Множитель сопротивления качению. */
  rollMul: number;
  /** Сила ветра в порыве, м/с. */
  windMs: number;
  /** Порывистость: 0 — дует ровно, 1 — стихает до штиля. */
  gusty: number;
  /** На сколько радиан ветер крутит из стороны в сторону. */
  swirl: number;
  /** Амплитуда неровностей/стыков покрытия, м. */
  bumpAmpM: number;
  /** Пространственная частота неровностей, рад/м. */
  bumpFreqRadM: number;
  kind: SurfaceKind;
}

export const BIOME_SURFACES: Record<BiomeId, BiomeSurfaceSpec> = {
  /** Из просветов между домами: то тихо, то толчок. */
  city: {
    gripMul: 1.0,
    rollMul: 1.0,
    windMs: 4.5,
    gusty: 0.85,
    swirl: 0.3,
    bumpAmpM: 0.006,
    bumpFreqRadM: 0.8,
    kind: 'asphalt',
  },
  /** Давит ровно и долго. */
  field: {
    gripMul: 0.96,
    rollMul: 1.04,
    windMs: 5.5,
    gusty: 0.25,
    swirl: 0.1,
    bumpAmpM: 0.009,
    bumpFreqRadM: 0.9,
    kind: 'asphalt',
  },
  /** Тихо, зато скользко и неровно. */
  forest: {
    gripMul: 0.89,
    rollMul: 1.08,
    windMs: 1.8,
    gusty: 0.4,
    swirl: 0.2,
    bumpAmpM: 0.011,
    bumpFreqRadM: 1.1,
    kind: 'asphalt',
  },
  /** Крутит: за скалой меняет сторону. */
  mountain: {
    gripMul: 0.98,
    rollMul: 1.06,
    windMs: 7,
    gusty: 0.7,
    swirl: 0.9,
    bumpAmpM: 0.01,
    bumpFreqRadM: 1.2,
    kind: 'asphalt',
  },
  /** Ровная быстрая дорога, ветер отнимает скорость. */
  mkad: {
    gripMul: 1.04,
    rollMul: 0.94,
    windMs: 4,
    gusty: 0.4,
    swirl: 0.15,
    bumpAmpM: 0.004,
    bumpFreqRadM: 0.5,
    kind: 'highway',
  },
  /** С воды, волнами. */
  embankment: {
    gripMul: 0.97,
    rollMul: 1.02,
    windMs: 6,
    gusty: 0.5,
    swirl: 0.1,
    bumpAmpM: 0.008,
    bumpFreqRadM: 0.9,
    kind: 'asphalt',
  },
  /** Сильные порывы над водой и стыки. */
  cable_bridge: {
    gripMul: 0.95,
    rollMul: 1.0,
    windMs: 11.5,
    gusty: 0.65,
    swirl: 0.2,
    bumpAmpM: 0.018,
    bumpFreqRadM: 0.42,
    kind: 'bridge',
  },
  /** Ветра нет, темно и тесно. */
  tunnel: {
    gripMul: 1.02,
    rollMul: 0.96,
    windMs: 0,
    gusty: 0,
    swirl: 0,
    bumpAmpM: 0.003,
    bumpFreqRadM: 0.4,
    kind: 'tunnel',
  },
};

/** На столько ветер сильнее в ливень. */
const RAIN_WIND = 0.35;

const SHOULDER_SURFACE: BiomeSurfaceSpec = {
  gripMul: 0.62,
  rollMul: 3.4,
  windMs: 0,
  gusty: 0,
  swirl: 0,
  bumpAmpM: 0.032,
  bumpFreqRadM: 2.2,
  kind: 'shoulder',
};

export interface WorldContactQuery {
  biomeFrom: BiomeId;
  biomeTo?: BiomeId;
  /** Доля перехода biomeFrom → biomeTo, 0…1. */
  biomeT?: number;
  /** Влажность погоды снаружи, 0…1. */
  weatherWet: number;
  /** Насколько дорога здесь под сводом, 0…1: под ним сухо даже в ливень. */
  roof?: number;
  /** Продольный уклон дороги (sin θ ≈ dy/ds): >0 подъём, <0 спуск. */
  grade: number;
  /** Кривизна дороги (1/R), рад/м. */
  curvature: number;
  /** Позиция вдоль дороги, м (для стыков и порывов ветра). */
  s: number;
  /** Время симуляции, с (для плавных порывов ветра). */
  time?: number;
  /** Курс дороги и куда дует ветер, рад (engine/world/wind.ts). По умолчанию дует поперёк, вправо. */
  heading?: number;
  windCourse?: number;
  /** Насколько колесо вышло на обочину, 0 (на асфальте) … 1 (полностью на обочине). */
  shoulderFrac?: number;
}

export interface WorldContact {
  gripMul: number;
  wet: number;
  rollMul: number;
  grade: number;
  curvature: number;
  /** Боковой ветер: плюс — толкает вправо, м/с. */
  crosswindMs: number;
  /** Встречный ветер: плюс — в лицо, минус — в спину, м/с. */
  headwindMs: number;
  bumpAmpM: number;
  bumpFreqRadM: number;
  /** Текущая высота неровности под передним колесом в точке s, м. */
  frontBumpM: number;
  /** Текущая высота неровности под задним колесом, м. */
  rearBumpM: number;
  onShoulder: boolean;
  surfaceKind: SurfaceKind;
}

/** Единый запрос физических свойств мира в точке (biome, s, lat, weather). */
export function worldContactAt(q: WorldContactQuery, wheelbaseM = 1.38): WorldContact {
  const a = BIOME_SURFACES[q.biomeFrom] ?? BIOME_SURFACES.city;
  const b = q.biomeTo && BIOME_SURFACES[q.biomeTo] ? BIOME_SURFACES[q.biomeTo] : a;
  const t = clamp(q.biomeT ?? 0, 0, 1);

  let gripMul = lerp(a.gripMul, b.gripMul, t);
  let rollMul = lerp(a.rollMul, b.rollMul, t);
  let bumpAmpM = lerp(a.bumpAmpM, b.bumpAmpM, t);
  let bumpFreqRadM = lerp(a.bumpFreqRadM, b.bumpFreqRadM, t);
  const baseWind = lerp(a.windMs, b.windMs, t);

  // Свод защищает от дождя: влажность под колёсами плавно падает до 0 на въезде.
  const open = 1 - clamp(q.roof ?? 0, 0, 1);
  const wet = clamp(q.weatherWet, 0, 1) * open;

  // Обочина: гравий/грунт с резким падением сцепления, ростом сопротивления качению и тряской.
  const sh = clamp(q.shoulderFrac ?? 0, 0, 1);
  if (sh > 0) {
    gripMul = lerp(gripMul, SHOULDER_SURFACE.gripMul, sh);
    rollMul = lerp(rollMul, SHOULDER_SURFACE.rollMul, sh);
    bumpAmpM = lerp(bumpAmpM, SHOULDER_SURFACE.bumpAmpM, sh);
    bumpFreqRadM = lerp(bumpFreqRadM, SHOULDER_SURFACE.bumpFreqRadM, sh);
  }

  // Под сводом ветра нет, в дождь он сильнее.
  const time = q.time ?? 0;
  const gust = windGust(lerp(a.gusty, b.gusty, t), q.s, time);
  const windMs = baseWind * open * (1 + RAIN_WIND * wet) * gust;
  const course = (q.windCourse ?? Math.PI / 2) + lerp(a.swirl, b.swirl, t) * windSwirl(q.s, time);
  const wind = windOnRoad(windMs, course, q.heading ?? 0);

  // Детерминированные неровности / стыки моста по продольной координате s.
  const bumpAt = (pos: number) =>
    bumpAmpM * (0.65 * Math.sin(pos * bumpFreqRadM) + 0.35 * Math.sin(pos * bumpFreqRadM * 2.31));

  const domKind = t < 0.5 ? a.kind : b.kind;
  return {
    gripMul,
    wet,
    rollMul,
    grade: clamp(Number.isFinite(q.grade) ? q.grade : 0, -0.35, 0.35),
    curvature: Number.isFinite(q.curvature) ? q.curvature : 0,
    crosswindMs: wind.sideMs,
    headwindMs: wind.headMs,
    bumpAmpM,
    bumpFreqRadM,
    frontBumpM: bumpAt(q.s),
    rearBumpM: bumpAt(q.s - wheelbaseM),
    onShoulder: sh > 0.2,
    surfaceKind: sh > 0.35 ? 'shoulder' : domKind,
  };
}

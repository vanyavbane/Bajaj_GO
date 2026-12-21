/**
 * Физические свойства мира и дорожного покрытия без Three.js и DOM.
 * Связывает биом (асфальт, МКАД, горы, вантовый мост, тоннель), обочину,
 * уклон дороги, кривизну и погоду в единый WorldContact для физического движка.
 */
import { clamp, lerp } from '../math.ts';
import type { BiomeId } from './biomeTypes.ts';

type SurfaceKind = 'asphalt' | 'highway' | 'bridge' | 'tunnel' | 'shoulder';

export interface BiomeSurfaceSpec {
  /** Множитель сцепления покрытия (1.0 — стандартный сухой асфальт). */
  gripMul: number;
  /** Множитель сопротивления качению. */
  rollMul: number;
  /** Базовая сила бокового ветра на открытом участке, м/с. */
  crosswindMs: number;
  /** Амплитуда неровностей/стыков покрытия, м. */
  bumpAmpM: number;
  /** Пространственная частота неровностей, рад/м. */
  bumpFreqRadM: number;
  /** Закрыто от дождя (тоннель): под колёсами сухо даже в ливень. */
  sheltered: boolean;
  kind: SurfaceKind;
}

export const BIOME_SURFACES: Record<BiomeId, BiomeSurfaceSpec> = {
  city: {
    gripMul: 1.0,
    rollMul: 1.0,
    crosswindMs: 1.5,
    bumpAmpM: 0.006,
    bumpFreqRadM: 0.8,
    sheltered: false,
    kind: 'asphalt',
  },
  field: {
    gripMul: 0.96,
    rollMul: 1.04,
    crosswindMs: 6.5,
    bumpAmpM: 0.009,
    bumpFreqRadM: 0.9,
    sheltered: false,
    kind: 'asphalt',
  },
  forest: {
    gripMul: 0.92,
    rollMul: 1.08,
    crosswindMs: 1.0,
    bumpAmpM: 0.011,
    bumpFreqRadM: 1.1,
    sheltered: false,
    kind: 'asphalt',
  },
  mountain: {
    gripMul: 0.98,
    rollMul: 1.06,
    crosswindMs: 5.0,
    bumpAmpM: 0.01,
    bumpFreqRadM: 1.2,
    sheltered: false,
    kind: 'asphalt',
  },
  mkad: {
    gripMul: 1.04,
    rollMul: 0.94,
    crosswindMs: 3.0,
    bumpAmpM: 0.004,
    bumpFreqRadM: 0.5,
    sheltered: false,
    kind: 'highway',
  },
  embankment: {
    gripMul: 0.97,
    rollMul: 1.02,
    crosswindMs: 5.5,
    bumpAmpM: 0.008,
    bumpFreqRadM: 0.9,
    sheltered: false,
    kind: 'asphalt',
  },
  cable_bridge: {
    gripMul: 0.95,
    rollMul: 1.0,
    crosswindMs: 10.5,
    bumpAmpM: 0.018,
    bumpFreqRadM: 0.42,
    sheltered: false,
    kind: 'bridge',
  },
  tunnel: {
    gripMul: 1.02,
    rollMul: 0.96,
    crosswindMs: 0.0,
    bumpAmpM: 0.003,
    bumpFreqRadM: 0.4,
    sheltered: true,
    kind: 'tunnel',
  },
};

const SHOULDER_SURFACE: BiomeSurfaceSpec = {
  gripMul: 0.62,
  rollMul: 3.4,
  crosswindMs: 0,
  bumpAmpM: 0.032,
  bumpFreqRadM: 2.2,
  sheltered: false,
  kind: 'shoulder',
};

export interface WorldContactQuery {
  biomeFrom: BiomeId;
  biomeTo?: BiomeId;
  /** Доля перехода biomeFrom → biomeTo, 0…1. */
  biomeT?: number;
  /** Влажность погоды снаружи, 0…1. */
  weatherWet: number;
  /** Продольный уклон дороги (sin θ ≈ dy/ds): >0 подъём, <0 спуск. */
  grade: number;
  /** Кривизна дороги (1/R), рад/м. */
  curvature: number;
  /** Позиция вдоль дороги, м (для стыков и порывов ветра). */
  s: number;
  /** Время симуляции, с (для плавных порывов ветра). */
  time?: number;
  /** Насколько колесо вышло на обочину, 0 (на асфальте) … 1 (полностью на обочине). */
  shoulderFrac?: number;
}

export interface WorldContact {
  gripMul: number;
  wet: number;
  rollMul: number;
  grade: number;
  curvature: number;
  crosswindMs: number;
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
  const baseWind = lerp(a.crosswindMs, b.crosswindMs, t);

  // Тоннель защищает от дождя: влажность под колёсами плавно падает до 0 на въезде.
  const shelter = lerp(a.sheltered ? 1 : 0, b.sheltered ? 1 : 0, t);
  const wet = clamp(q.weatherWet, 0, 1) * (1 - shelter);

  // Обочина: гравий/грунт с резким падением сцепления, ростом сопротивления качению и тряской.
  const sh = clamp(q.shoulderFrac ?? 0, 0, 1);
  if (sh > 0) {
    gripMul = lerp(gripMul, SHOULDER_SURFACE.gripMul, sh);
    rollMul = lerp(rollMul, SHOULDER_SURFACE.rollMul, sh);
    bumpAmpM = lerp(bumpAmpM, SHOULDER_SURFACE.bumpAmpM, sh);
    bumpFreqRadM = lerp(bumpFreqRadM, SHOULDER_SURFACE.bumpFreqRadM, sh);
  }

  // Плавные порывы бокового ветра (зависит от места и времени, без резких рывков).
  const time = q.time ?? 0;
  const gust = 0.55 + 0.45 * Math.sin(q.s * 0.017 + time * 0.45);
  const crosswindMs = baseWind * gust;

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
    crosswindMs,
    bumpAmpM,
    bumpFreqRadM,
    frontBumpM: bumpAt(q.s),
    rearBumpM: bumpAt(q.s - wheelbaseM),
    onShoulder: sh > 0.2,
    surfaceKind: sh > 0.35 ? 'shoulder' : domKind,
  };
}

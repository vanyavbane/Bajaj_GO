/* =========================================================================
 * ЦИКЛ: СОСТОЯНИЕ КАДРА
 * -------------------------------------------------------------------------
 * Телеметрия шага заезда и эффективные характеристики текущего кадра.
 * Пишет цикл (loop/index.ts, loop/ride.ts), читают камера, трафик, пост-эффекты.
 * ========================================================================= */
import type { LaneDirection } from '../engine/road/lanes.js';
import type { WorldContact } from '../engine/world/surface.js';
import type { EffectiveStats } from '../game-state.d.ts';
import { G } from '../state.js';

/** Телеметрия шага заезда: крен, занос, тяга, сцепление с дорогой. */
export interface MotionState {
  /** Физический угол заклада мотоцикла в поворот (рад, >0 — вправо). */
  leanAngle: number;
  /** Боковое ускорение (центробежное + перестроение), м/с². */
  latAccel: number;
  /** Угол срыва заднего колеса (рад, >0 — хвост вправо). */
  rearSlipAngle: number;
  /** Таймер активного подскальзывания, с. */
  slideTimer: number;
  swayEnergy: number;
  /** Сила воздушного мешка (слипстрима), 0…1. */
  draft: number;
  tireSlip: number;
  tractionRatio: number;
  isBraking: boolean;
  /** Вес на колёсах: 1 — обычный, меньше — на гребне (engine/ride/load.ts). */
  load: number;
  /** Сколько секунд шины ещё ловят дорогу после посадки. */
  settleS: number;
  /** Куда дует ветер в этом заезде, рад (engine/world/wind.ts). */
  windBase: number;
  /** Телеметрия распердола («пихания мотика») для камеры, позы и звука. */
  overdriveBoost: number;
  overdriveTuck: number;
  overdriveRock: number;
  overdriveStrain: number;
  overdriveShimmy: number;
  /** Окно после мягкого приземления для бонусного памп-толчка, с. */
  justLandedS: number;
  /** Физический контакт с миром (биом, уклон, обочина, ветер, влажность). */
  worldContact?: WorldContact;
}

const REST: Readonly<MotionState> = {
  leanAngle: 0,
  latAccel: 0,
  rearSlipAngle: 0,
  slideTimer: 0,
  swayEnergy: 0,
  draft: 0,
  tireSlip: 0,
  tractionRatio: 1,
  isBraking: false,
  load: 1,
  settleS: 0,
  windBase: 0,
  overdriveBoost: 0,
  overdriveTuck: 0,
  overdriveRock: 0,
  overdriveStrain: 0,
  overdriveShimmy: 0,
  justLandedS: 0,
};

export const motion: MotionState = { ...REST };

/** Новый заезд: крен, занос и воздушный мешок прошлого не переносятся. */
export function resetMotion(): void {
  Object.assign(motion, REST, { worldContact: undefined });
}

export let frameStats: EffectiveStats | null = null;

export function setFrameStats(stats: EffectiveStats | null): void {
  frameStats = stats;
}

/** Байк по ходу своей полосы или на встречной: встречная даёт двойные очки. */
export function riderDirection(): LaneDirection {
  return G.roads.directionAt(G.playerS, G.laneOffset);
}

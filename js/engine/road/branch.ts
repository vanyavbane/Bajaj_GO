/**
 * Декларативные типы ветвления дорог (BranchSpec) — база генератора развязок.
 *
 * Все развилки строятся единым механизмом без костылей:
 *   - 'right-90' — правый съезд 90° с эстакадой над перпендикулярным шоссе B
 *   - 'y-fork'   — широкая 2-полосная Y-развилка 35° без моста (раздвоение трассы)
 *   - 'right-45' — скоростной правый съезд 45° без моста
 *   - 'left-45'  — скоростной левый съезд 45° от левой кромки шоссе без моста
 */

import type { InterchangeShape } from './interchange.ts';

/** Сторона отхода ветки: +1 — вправо от шоссе A, −1 — влево. */
type BranchSide = 1 | -1;

type BranchKind = 'right-90' | 'y-fork' | 'right-45' | 'left-45';

export interface BranchSpec {
  readonly kind: BranchKind;
  readonly side: BranchSide;
  /** Угол поворота выходной ветки (по модулю, рад). Знак задаётся `side`. */
  readonly angleRad: number;
  /** Число полос выходной ветки (1 — съезд, 2 — широкая Y-развилка). */
  readonly rampLanes: number;
  /** Есть ли пересечение с перпендикулярным шоссе B и мост (эстакада) на A. */
  readonly hasOverpass: boolean;
  /** Переопределения геометрии развязки (при необходимости). */
  readonly shape?: Partial<InterchangeShape>;
}

export const BRANCH_SPECS: Readonly<Record<BranchKind, BranchSpec>> = {
  'right-90': {
    kind: 'right-90',
    side: 1,
    angleRad: Math.PI / 2,
    rampLanes: 1,
    hasOverpass: true,
  },
  'y-fork': {
    kind: 'y-fork',
    side: 1,
    angleRad: (35 * Math.PI) / 180,
    rampLanes: 2,
    hasOverpass: false,
    shape: {
      taper: 70,
      decel: 80,
      peel: 150,
      peelShift: 18,
      goreGap: 4.5,
      run: 25,
      turn: 210,
      out: 30,
      accel: 120,
      merge: 70,
      rise: 0,
      bLead: 50,
    },
  },
  'right-45': {
    kind: 'right-45',
    side: 1,
    angleRad: Math.PI / 4,
    rampLanes: 1,
    hasOverpass: false,
    shape: {
      taper: 60,
      decel: 80,
      peel: 140,
      peelShift: 14,
      goreGap: 3.8,
      run: 25,
      turn: 220,
      out: 30,
      accel: 130,
      merge: 70,
      rise: 0,
      bLead: 50,
    },
  },
  'left-45': {
    kind: 'left-45',
    side: -1,
    angleRad: Math.PI / 4,
    rampLanes: 1,
    hasOverpass: false,
    shape: {
      taper: 60,
      decel: 80,
      peel: 140,
      peelShift: 14,
      goreGap: 3.8,
      run: 25,
      turn: 220,
      out: 30,
      accel: 130,
      merge: 70,
      rise: 0,
      bLead: 50,
    },
  },
};

/**
 * Детерминированный цикл развилок по номеру зоны:
 *   зона 0 → правый 90° с эстакадой (классическая развязка на старте)
 *   зона 1 → 2-полосная Y-развилка 35°
 *   зона 2 → скоростной правый съезд 45°
 *   зона 3 → скоростной левый съезд 45°
 * Далее цикл повторяется на каждой зоне.
 */
const ZONE_CYCLE: readonly BranchKind[] = ['right-90', 'y-fork', 'right-45', 'left-45'];

export function branchForZone(zone: number): BranchSpec {
  const index = ((zone % ZONE_CYCLE.length) + ZONE_CYCLE.length) % ZONE_CYCLE.length;
  const kind = ZONE_CYCLE[index] ?? 'right-90';
  return BRANCH_SPECS[kind];
}

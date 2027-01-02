/* =========================================================================
 * ДВИЖОК ПРОГРЕССА: ПРАВИЛА РАЗБЛОКИРОВКИ ТЕХНИКИ
 * -------------------------------------------------------------------------
 * Единый источник истины для условий открытия особых байков (без хардкода
 * порогов внутри UI). Проверяется в unlocks.check.ts.
 * ========================================================================= */
import { WALKER_ID } from '../ride/walker.ts';
import type { PlayerStats } from '../save/schemas.ts';
import type { AchievementId } from './achievements.ts';

export type BikeLockReasonKey = 'shopLockSpeed' | 'shopLockCourier' | 'shopLockTow';

type BikeUnlockRule =
  | { kind: 'stat'; field: 'maxSpeedKmh' | 'fuelTowRefusals'; min: number; reasonKey: BikeLockReasonKey }
  | { kind: 'achievement'; id: AchievementId; minLevel: number; reasonKey: BikeLockReasonKey };

const BIKE_UNLOCK_RULES: Readonly<Record<string, BikeUnlockRule>> = {
  dominar1000: { kind: 'stat', field: 'maxSpeedKmh', min: 175, reasonKey: 'shopLockSpeed' },
  qute_yura: { kind: 'achievement', id: 'courier', minLevel: 4, reasonKey: 'shopLockCourier' },
  [WALKER_ID]: { kind: 'stat', field: 'fuelTowRefusals', min: 1, reasonKey: 'shopLockTow' },
};

/** Ключ причины блокировки техники или null, если транспорт уже доступен к покупке/выбору. */
export function bikeLockReasonKey(
  bikeId: string,
  stats: Pick<PlayerStats, 'maxSpeedKmh' | 'fuelTowRefusals'>,
  achievementLevelOf: (id: AchievementId) => number
): BikeLockReasonKey | null {
  const rule = BIKE_UNLOCK_RULES[bikeId];
  if (!rule) return null;
  if (rule.kind === 'stat') {
    return stats[rule.field] < rule.min ? rule.reasonKey : null;
  }
  return achievementLevelOf(rule.id) < rule.minLevel ? rule.reasonKey : null;
}

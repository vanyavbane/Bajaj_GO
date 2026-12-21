import { assert } from '../check.ts';
import {
  MONTHS_IN_YEAR,
  SEASON_PASS_END_M,
  SEASON_PASS_LEVELS,
  SEASON_PASS_LEVEL_DISTANCES,
  SEASON_PASS_START_M,
  TOW_TOKEN_LEVEL,
  advanceSeasonMeters,
  buildSeasonPassRewards,
  monthIndexFromKey,
  normalizeSeasonPassState,
  seasonPassSnapshot,
} from './seasonPass.ts';

// 1. Пороги уровней: 21 уровень от 5 000 до 15 000 м с шагом 500 м.
assert(SEASON_PASS_LEVEL_DISTANCES.length === SEASON_PASS_LEVELS, '21 уровень пропуска');
assert(SEASON_PASS_LEVEL_DISTANCES[0] === SEASON_PASS_START_M, 'L1 = 5000 м');
assert(SEASON_PASS_LEVEL_DISTANCES[SEASON_PASS_LEVELS - 1] === SEASON_PASS_END_M, 'L21 = 15000 м');

// 2. Таблица наград 12×21: L10 содержит жетон эвакуатора, L21 — джекпот, наклейки не повторяются за год.
const pool = Array.from({ length: 300 }, (_, i) => `s${i + 1}`);
const table = buildSeasonPassRewards(pool, (id) => `Sticker ${id}`);
assert(table.length === MONTHS_IN_YEAR, '12 месяцев в таблице наград');
const seenStickers = new Set<string>();
for (let m = 0; m < MONTHS_IN_YEAR; m++) {
  assert(table[m].length === SEASON_PASS_LEVELS, `в месяце ${m} 21 уровень`);
  const l10 = table[m][TOW_TOKEN_LEVEL - 1];
  assert(
    l10.items.some((it) => it.kind === 'tow'),
    'на L10 всегда жетон эвакуатора'
  );
  const l21 = table[m][SEASON_PASS_LEVELS - 1];
  assert(
    l21.items.some((it) => it.kind === 'sticker') &&
      l21.items.some((it) => it.kind === 'money') &&
      l21.items.some((it) => it.kind === 'tuning'),
    'на L21 всегда джекпот: наклейка + деньги + тюнинг'
  );
  for (const reward of table[m]) {
    for (const item of reward.items) {
      if (item.kind === 'sticker') {
        assert(!seenStickers.has(item.id), `повтор наклейки ${item.id} в годовой таблице`);
        seenStickers.add(item.id);
      }
    }
  }
}

// 3. Миграция v1 -> v2 и нормализация.
const migrated = normalizeSeasonPassState(
  { distanceM: 6100, claimed: ['0-1'], unlockedCosmetics: ['s1', 'unknown'] },
  (id) => id === 's1',
  '2026-12'
);
assert(migrated.version === 2, 'версия мигрирована на v2');
assert(migrated.level === 3 && migrated.progressM === 0, 'v1 6100 м -> L3 с нулевым остатком');
assert(migrated.claimed['0-1'] === true, 'массив claimed перенесён в словарь');
assert(
  migrated.unlockedCosmetics.length === 1 && migrated.unlockedCosmetics[0] === 's1',
  'неизвестные наклейки отфильтрованы'
);

// 4. Начисление метров: перенос остатка между уровнями и потолок на L21.
const fresh = normalizeSeasonPassState(null, () => true, '2026-12');
const step1 = advanceSeasonMeters(fresh, 11000); // 5000 (L1) + 5500 (L2) + 500 остаток
assert(step1.level === 2 && step1.progressM === 500 && step1.opened === 2, 'перенос остатка через 2 уровня');
const capped = advanceSeasonMeters({ ...fresh, level: 20, progressM: 0 }, 999999);
assert(
  capped.level === SEASON_PASS_LEVELS && capped.progressM === 0 && capped.opened === 1,
  'потолок L21 с progressM = 0'
);
const noop = advanceSeasonMeters(fresh, -100);
assert(noop.level === 0 && noop.progressM === 0 && noop.opened === 0, 'отрицательные метры игнорируются');

// 5. Снимок и индекс месяца.
assert(monthIndexFromKey('2026-01') === 0 && monthIndexFromKey('2026-12') === 11, 'индекс месяца 0..11');
const snap = seasonPassSnapshot({ ...fresh, level: 2, progressM: 1500 }, table);
assert(snap.level === 2 && snap.nextLevel === 3 && snap.claimableCount === 2, 'снимок считает claimableCount');
assert(snap.toNextM === 4500, 'до L3 при 1500/6000 остаётся 4500 м');

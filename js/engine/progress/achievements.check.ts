/** Достижения: пороги растут, уровни и прогресс считаются чисто, старое сохранение читается. */
import { assert } from '../check.ts';
import { checkSave, emptyStats, PlayerStatsSave } from '../save/schemas.ts';
import { BIOMES } from '../world/biomes.ts';
import {
  ACHIEVEMENTS,
  achievementLevel,
  achievementProgress,
  achievementRoman,
  achievementSnapshots,
  achievementsSummary,
} from './achievements.ts';

assert(new Set(ACHIEVEMENTS.map((a) => a.id)).size === ACHIEVEMENTS.length, 'id не повторяются');
for (const { id, levels } of ACHIEVEMENTS) {
  assert(
    levels.every((v, i) => v > (levels[i - 1] ?? 0)),
    `${id}: пороги растут`
  );
}
assert(achievementLevel(0, [1, 5]) === 0 && achievementLevel(1, [1, 5]) === 1, 'порог включительно');
assert(achievementLevel(99, [1, 5]) === 2, 'выше последнего порога — последний уровень');
assert(achievementLevel(-10, [1, 5]) === 0 && achievementLevel(Number.NaN, [1, 5]) === 0, 'невалидные числа — 0');
assert(
  achievementRoman(0) === '—' &&
    achievementRoman(1) === 'I' &&
    achievementRoman(5) === 'V' &&
    achievementRoman(7) === '7',
  'римские цифры с безопасным fallback'
);

const empty = checkSave(PlayerStatsSave, {});
assert(empty.ok, 'пустая статистика проходит');
if (empty.ok) {
  for (const a of ACHIEVEMENTS) assert(a.value(empty.value) === 0, `${a.id}: с нуля`);
  const summary = achievementsSummary(empty.value);
  assert(summary.opened === 0 && summary.maxed === 0 && summary.total === ACHIEVEMENTS.length, 'пустая сводка');
}

// Прогресс внутри интервала уровней и завершённое состояние.
const pilotDef = ACHIEVEMENTS.find((a) => a.id === 'pilot');
assert(pilotDef !== undefined, 'pilot существует');
if (pilotDef) {
  const mid = achievementProgress(pilotDef, { ...emptyStats(), flightDistanceM: 3000 }); // между 1000 и 5000 = 50%
  assert(
    mid.level === 1 && mid.inProgress && !mid.done && mid.nextThreshold === 5000 && mid.progressPct === 50,
    'прогресс между L1 и L2 равен 50%'
  );
  const max = achievementProgress(pilotDef, { ...emptyStats(), flightDistanceM: 999999 });
  assert(max.done && max.level === 5 && max.nextThreshold === null && max.progressPct === 100, 'максимум на L5');
}

// Битое поле не стирает остальные; лишние поля старых сохранений отбрасываются.
const mixed = checkSave(PlayerStatsSave, {
  chirks: 12,
  maxSpeedKmh: 'много',
  achievements: [{ id: 'pilot' }],
  biomeDistanceM: { city: 6000, forest: null },
  biomesVisited: Object.fromEntries(BIOMES.map((b) => [b.id, true])),
});
assert(mixed.ok, 'статистика с битым полем проходит');
if (mixed.ok) {
  const snaps = achievementSnapshots(mixed.value);
  const byId = (id: string) => snaps.find((s) => s.id === id);
  assert(byId('mirrorWorld')?.value === 12 && byId('speedDemon')?.value === 0, 'битое поле — ноль, соседнее цело');
  assert(byId('trucker')?.value === 6000 && byId('disturber')?.value === 6000, 'пробег по биомам');
  assert(byId('traveler')?.done === true && !('achievements' in mixed.value), 'все биомы посещены, лишнее отброшено');
  const summary = achievementsSummary(mixed.value);
  assert(summary.opened === 3 && summary.maxed === 1, 'сводка по смешанной статистике');
}

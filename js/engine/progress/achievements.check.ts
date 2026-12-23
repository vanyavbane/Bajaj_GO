/** Достижения: пороги растут, уровни считаются по порогам, старое сохранение читается. */
import { assert } from '../check.ts';
import { checkSave, PlayerStatsSave } from '../save/schemas.ts';
import { BIOMES } from '../world/biomes.ts';
import { ACHIEVEMENTS, achievementLevel } from './achievements.ts';

assert(new Set(ACHIEVEMENTS.map((a) => a.id)).size === ACHIEVEMENTS.length, 'id не повторяются');
for (const { id, levels } of ACHIEVEMENTS) {
  assert(
    levels.every((v, i) => v > (levels[i - 1] ?? 0)),
    `${id}: пороги растут`
  );
}
assert(achievementLevel(0, [1, 5]) === 0 && achievementLevel(1, [1, 5]) === 1, 'порог включительно');
assert(achievementLevel(99, [1, 5]) === 2, 'выше последнего порога — последний уровень');

const empty = checkSave(PlayerStatsSave, {});
assert(empty.ok, 'пустая статистика проходит');
if (empty.ok) {
  for (const a of ACHIEVEMENTS) assert(a.value(empty.value) === 0, `${a.id}: с нуля`);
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
  const total = (id: string) => ACHIEVEMENTS.find((a) => a.id === id)?.value(mixed.value);
  assert(total('mirrorWorld') === 12 && total('speedDemon') === 0, 'битое поле — ноль, соседнее цело');
  assert(total('trucker') === 6000 && total('disturber') === 6000, 'пробег по биомам');
  assert(total('traveler') === 1 && !('achievements' in mixed.value), 'все биомы посещены, лишнее отброшено');
}

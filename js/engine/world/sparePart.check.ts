import { assert } from '../check.ts';
import { BIOMES } from './biomes.ts';
import {
  SPARE_PART_MIN_AHEAD_M,
  SPARE_PART_SPREAD_M,
  SPARE_PART_VARIANTS,
  sparePartCollision,
  sparePartLaneIndex,
  sparePartMark,
  sparePartVariant,
} from './sparePart.ts';

assert(SPARE_PART_MIN_AHEAD_M === 220 && SPARE_PART_SPREAD_M === 120, 'окно подбора впереди');
assert(sparePartMark(0) === 220 && sparePartMark(1) === 340, 'границы дистанции');
assert(Math.abs(sparePartMark(0.5) - 280) < 1e-9, 'середина дистанции');
assert(sparePartLaneIndex(4, 0) === 0 && sparePartLaneIndex(4, 0.99) === 3, 'выбор полосы');
assert(sparePartLaneIndex(0, 0.5) === 0, 'без полос — нулевой индекс');

for (const biome of BIOMES) {
  const variant = sparePartVariant(biome.id);
  assert(['rusty', 'dusty', 'clean'].includes(variant), `вариант для ${biome.id}`);
  assert(SPARE_PART_VARIANTS[biome.id] === variant, `вариант ${biome.id} из карты`);
}

assert(sparePartCollision(1000, 3, 1000, 3, 0.5), 'наезд на запчасть');
assert(sparePartCollision(1002, 3, 1000, 3, 0.5), 'запас по ходу');
assert(!sparePartCollision(1003, 3, 1000, 3, 0.5), 'дальше зоны попадания нет');
assert(!sparePartCollision(1000, 5, 1000, 3, 0.5), 'соседняя полоса не задевает');
assert(!sparePartCollision(NaN, 3, 1000, 3, 0.5), 'нечисловая координата не попадает');

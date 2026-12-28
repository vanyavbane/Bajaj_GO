import { assert } from '../check.ts';
import { BIOMES } from './biomes.ts';
import {
  BIKE_FAMILIES,
  BIKE_FAMILY_META,
  bestStashLootForUpgrade,
  bikeFamily,
  LOOT_CATALOG,
  lootItemById,
  lootMatchesUpgrade,
  rollLootTier,
  rollRoadLoot,
} from './loot.ts';

// 1. Все 14 моторизованных байков каталога попадают в одну из 5 линеек, пеший — null.
const expectedFamilies: Record<string, string | null> = {
  boxer100es: 'boxer',
  boxer125: 'boxer',
  boxer150: 'boxer',
  ns125: 'pulsar',
  ns200: 'pulsar',
  n250: 'pulsar',
  pulsar150ns: 'pulsar',
  pulsar180: 'pulsar',
  avenger220: 'avenger',
  dominar250: 'dominar',
  dominar400: 'dominar',
  dominar1000: 'dominar',
  qute: 'qute',
  qute_yura: 'qute',
  walker: null,
};
for (const [id, fam] of Object.entries(expectedFamilies)) {
  assert(bikeFamily(id) === fam, `линейка для ${id}`);
}

// 2. Уникальность ID, корректные цены и наличие деталей для каждой линейки.
const seen = new Set<string>();
for (const item of LOOT_CATALOG) {
  assert(!seen.has(item.id), `уникальный id лута ${item.id}`);
  seen.add(item.id);
  assert(lootItemById(item.id) === item, `поиск ${item.id}`);
  assert(item.repairParts >= 1 && item.sellPrice >= 10, `ценность ${item.id}`);
  if (item.tier === 'scrap') {
    assert(item.family === null && item.tuningProgress === 0, `хлам ${item.id} без тюнинга`);
  } else {
    assert(item.family !== null && item.tuningProgress >= 1, `деталь ${item.id} привязана к линейке`);
  }
  if (item.tier === 'rare') {
    assert(item.upgradeId !== null, `редкая деталь ${item.id} привязана к улучшению`);
  }
}
for (const fam of BIKE_FAMILIES) {
  assert(BIKE_FAMILY_META[fam].id === fam, `метаданные линейки ${fam}`);
  assert(
    LOOT_CATALOG.some((it) => it.tier === 'family' && it.family === fam),
    `есть деталь линейки ${fam}`
  );
  assert(
    LOOT_CATALOG.some((it) => it.tier === 'rare' && it.family === fam),
    `есть редкий модуль линейки ${fam}`
  );
}

// 3. Совместимость деталей с байком и приоритет редкой детали на складе.
const boxerPart = lootItemById('part_boxer')!;
const boxerCarb = lootItemById('rare_boxer_carb')!;
const dominarBrakes = lootItemById('rare_dominar_brakes')!;

assert(lootMatchesUpgrade(boxerPart, 'boxer125', 'zero_filter'), 'деталь Boxer подходит любому апгрейду Boxer');
assert(!lootMatchesUpgrade(boxerPart, 'ns200', 'zero_filter'), 'деталь Boxer не подходит Pulsar');
assert(lootMatchesUpgrade(boxerCarb, 'boxer150', 'carb_replace'), 'редкий карб подходит для carb_replace');
assert(!lootMatchesUpgrade(boxerCarb, 'boxer150', 'zero_filter'), 'редкий карб не подходит для другого апгрейда');
assert(!lootMatchesUpgrade(dominarBrakes, 'walker', 'new_brakes'), 'пешему тюнинг-детали не подходят');

const pickRare = bestStashLootForUpgrade({ part_boxer: 3, rare_boxer_carb: 1 }, 'boxer100es', 'carb_replace');
assert(pickRare?.id === 'rare_boxer_carb', 'при наличии редкого и обычного выбирается редкий');
const pickFamily = bestStashLootForUpgrade({ part_boxer: 2, rare_boxer_carb: 1 }, 'boxer100es', 'zero_filter');
assert(pickFamily?.id === 'part_boxer', 'для другого апгрейда выбирается деталь линейки');
const pickNone = bestStashLootForUpgrade({ part_dominar: 4 }, 'boxer100es', 'zero_filter');
assert(pickNone === null, 'чужая линейка не подставляется');

// 4. Бросок редкости и предметов по всем биомам.
for (const biome of BIOMES) {
  assert(rollLootTier(biome.id, 0.01) === 'rare', `редкий тир в ${biome.id}`);
  assert(rollLootTier(biome.id, 0.35) === 'family', `тир линейки в ${biome.id}`);
  assert(rollLootTier(biome.id, 0.95) === 'scrap', `тир хлама в ${biome.id}`);

  const rItem = rollRoadLoot(biome.id, 0.05, 0.5);
  const fItem = rollRoadLoot(biome.id, 0.35, 0.5);
  const sItem = rollRoadLoot(biome.id, 0.95, 0.5);
  assert(rItem.tier === 'rare' && fItem.tier === 'family' && sItem.tier === 'scrap', `корректные тиры в ${biome.id}`);
}
assert(rollRoadLoot('city', Number.NaN, Number.POSITIVE_INFINITY).tier === 'family', 'нечисловые броски не ломаются');

import { assert, log } from '../check.ts';
import {
  canClaimNewYearBonus,
  countUniqueNewYear,
  emptyNewYearBag,
  NEW_YEAR_TREATS,
  newYearCollision,
  newYearSpawnGapM,
  recordNewYearPickup,
  rollNewYearTreat,
  sanitizeNewYearBag,
} from './newYear.ts';

assert(NEW_YEAR_TREATS.length === 12, '12 новогодних вкусностей и подарков');
assert(new Set(NEW_YEAR_TREATS.map((t) => t.id)).size === 12, 'все id уникальны');
assert(
  NEW_YEAR_TREATS.some((t) => t.id === 'mandarin'),
  'есть мандарины'
);
assert(
  NEW_YEAR_TREATS.some((t) => t.id === 'gingerbread'),
  'есть имбирное печенье'
);
assert(
  NEW_YEAR_TREATS.some((t) => t.id === 'pryanik'),
  'есть тульский пряник'
);

assert(rollNewYearTreat(0.1, 0.0).tier === 'cozy', 'нижний порог — cozy');
assert(rollNewYearTreat(0.7, 0.5).tier === 'treat', 'средний порог — treat');
assert(rollNewYearTreat(0.95, 0.99).tier === 'festive', 'верхний порог — festive');

assert(newYearSpawnGapM(0) === 95 && newYearSpawnGapM(1) === 175, 'интервал спавна 95…175 м');
assert(newYearCollision(100, 2.0, 102.5, 2.6, 0.45), 'близкий подарок подбирается');
assert(!newYearCollision(100, 2.0, 106.0, 2.0, 0.45), 'далёкий подарок не подбирается');
assert(!newYearCollision(100, 2.0, 100.0, 5.0, 0.45), 'подарок на соседней полосе не подбирается');

let bag = emptyNewYearBag();
assert(bag.enabled === true && countUniqueNewYear(bag) === 0, 'новый мешок пуст и режим включён');
for (let i = 0; i < NEW_YEAR_TREATS.length; i++) {
  const res = recordNewYearPickup(bag, NEW_YEAR_TREATS[i]!.id);
  bag = res.next;
  assert(res.isNew, 'первый подбор помечается новым');
  assert(
    res.completedNow === (i === NEW_YEAR_TREATS.length - 1),
    'флаг завершения коллекции срабатывает ровно на 12-м'
  );
}
assert(canClaimNewYearBonus(bag), 'бонус коллекции доступен после 12/12');
assert(
  sanitizeNewYearBag({ enabled: false, counts: { mandarin: 3, bogus: 99 } }).totalCollected === 3,
  'санитайзер отбрасывает мусорные id'
);

log('newYear ok');

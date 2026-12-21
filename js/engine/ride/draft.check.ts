import { assert } from '../check.ts';
import { draftFromCar, stepDraft } from './draft.ts';

// 1. Встречная машина не даёт слипстрим.
assert(
  draftFromCar(120, { gapM: 8, dLat: 0, halfWidth: 1.0, roofHeight: 1.6, oncoming: true }) === 0,
  'встречная не даёт слипстрим'
);

// 2. На малой скорости слипстрима нет.
assert(
  draftFromCar(50, { gapM: 8, dLat: 0, halfWidth: 1.0, roofHeight: 1.6, oncoming: false }) === 0,
  'на малой скорости слипстрима нет'
);

// 3. За фурой мешок сильнее и длиннее, чем за седаном.
const behindSedan = draftFromCar(130, { gapM: 12, dLat: 0.1, halfWidth: 0.95, roofHeight: 1.5, oncoming: false });
const behindTruck = draftFromCar(130, { gapM: 12, dLat: 0.1, halfWidth: 1.25, roofHeight: 3.4, oncoming: false });
assert(behindSedan > 0.1, `за седаном есть мешок: ${behindSedan}`);
assert(behindTruck > behindSedan, `за фурой мешок сильнее: ${behindTruck} > ${behindSedan}`);

// 4. В стороне от полосы мешка нет.
assert(
  draftFromCar(130, { gapM: 8, dLat: 3.0, halfWidth: 1.0, roofHeight: 1.6, oncoming: false }) === 0,
  'в стороне мешка нет'
);

// 5. Плавный вход и выход из мешка.
const up = stepDraft(0, 1, 0.1);
assert(up > 0.15 && up < 0.5, `плавный набор мешка: ${up}`);
const down = stepDraft(1, 0, 0.1);
assert(down > 0.5 && down < 0.85, `плавный спад мешка: ${down}`);

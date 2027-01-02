import { assert } from '../check.ts';
import { WALKER_ID } from '../ride/walker.ts';
import { emptyStats } from '../save/schemas.ts';
import { bikeLockReasonKey } from './unlocks.ts';

const noAch = () => 0;

// Обычные байки не заблокированы.
assert(bikeLockReasonKey('boxer100es', emptyStats(), noAch) === null, 'обычный байк открыт сразу');

// Dominar 1000RR: нужен рекорд скорости 175 км/ч.
assert(bikeLockReasonKey('dominar1000', emptyStats(), noAch) === 'shopLockSpeed', 'dominar1000 закрыт без 175 км/ч');
assert(
  bikeLockReasonKey('dominar1000', { ...emptyStats(), maxSpeedKmh: 175 }, noAch) === null,
  'dominar1000 открывается ровно на 175 км/ч'
);

// Qute Юры: нужен 4-й уровень достижения «Успешный курьер».
assert(bikeLockReasonKey('qute_yura', emptyStats(), () => 3) === 'shopLockCourier', 'qute_yura закрыт на уровне 3');
assert(bikeLockReasonKey('qute_yura', emptyStats(), () => 4) === null, 'qute_yura открывается на уровне 4');

// Пеший мотоциклист: нужен хотя бы 1 отказ от эвакуатора.
assert(bikeLockReasonKey(WALKER_ID, emptyStats(), noAch) === 'shopLockTow', 'пеший закрыт без отказа от эвакуатора');
assert(
  bikeLockReasonKey(WALKER_ID, { ...emptyStats(), fuelTowRefusals: 1 }, noAch) === null,
  'пеший открывается после 1 отказа'
);

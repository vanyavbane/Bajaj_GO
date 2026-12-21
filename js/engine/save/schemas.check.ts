/** Проверки схем сохранений и миграций — без браузера. */
import { assert } from '../check.ts';
import { CURRENT_SAVE_VERSION, type Migration, migrateSave, SAVE_VERSION_KEY, type SaveStore } from './migrations.ts';
import { BikeColors, BikeTuning, checkSave, Order, OwnedBikes, Wear } from './schemas.ts';

// Схемы: хорошие данные проходят, битые — нет, умолчания подставляются.
assert(checkSave(OwnedBikes, ['boxer100es', 'ns125']).ok, 'список мотоциклов проходит');
assert(!checkSave(OwnedBikes, 'boxer100es').ok, 'строка вместо списка не проходит');
assert(!checkSave(BikeColors, { ns125: 'red' }).ok, 'цвет строкой не проходит');
assert(!checkSave(BikeColors, { ns125: 0x1000000 }).ok, 'цвет вне 0xFFFFFF не проходит');

const tuning = checkSave(BikeTuning, { ns125: { owned: ['nulevik'] } });
assert(tuning.ok && tuning.value.ns125.installed.length === 0, 'тюнинг: недостающий список — пустой');

const wear = checkSave(Wear, { pads: 120 });
assert(wear.ok && wear.value.oil === 0 && wear.value.pads === 120, 'износ: недостающая деталь — 0');
assert(!checkSave(Wear, { pads: -5 }).ok, 'износ: отрицательные метры не проходят');
assert(!checkSave(Wear, { pads: Number.NaN }).ok, 'износ: NaN не проходит');

assert(checkSave(Order, null).ok, 'заказа нет — это нормально');
const order = checkSave(Order, { restaurant: 'Боло', remainingM: 300 });
assert(order.ok && order.value?.timeLimit === 30, 'заказ: умолчания подставлены');
assert(!checkSave(Order, { restaurant: '' }).ok, 'заказ без ресторана не проходит');

const bad = checkSave(Wear, { oil: 'много' });
assert(!bad.ok && bad.reason.startsWith('oil'), 'причина называет поле');

// Миграции: выполняются по порядку один раз, версия запоминается.
function memoryStore(init: Record<string, string> = {}): SaveStore & { data: Record<string, string> } {
  const data = { ...init };
  return {
    data,
    read: (k) => (k in data ? data[k] : null),
    write: (k, val) => {
      data[k] = val;
      return true;
    },
    remove: (k) => {
      delete data[k];
      return true;
    },
  };
}
const ran: number[] = [];
const list: Migration[] = [
  { to: 1, what: 'база', run: () => ran.push(1) },
  {
    to: 2,
    what: 'переименовать',
    run: (s) => {
      const x = s.read('old');
      if (x !== null) {
        s.write('new', x);
        s.remove('old');
      }
      ran.push(2);
    },
  },
];
const store = memoryStore({ old: '42' });
const done = migrateSave(store, list);
assert(done.length === 2 && ran.join() === '1,2', 'старое сохранение проходит все миграции');
assert(store.data.new === '42' && !('old' in store.data), 'миграция переименовала ключ');
assert(store.data[SAVE_VERSION_KEY] === '2', 'версия запомнена');
assert(migrateSave(store, list).length === 0, 'повторно миграции не выполняются');

const fresh = memoryStore();
migrateSave(fresh);
assert(fresh.data[SAVE_VERSION_KEY] === String(CURRENT_SAVE_VERSION), 'новое сохранение получает текущую версию');

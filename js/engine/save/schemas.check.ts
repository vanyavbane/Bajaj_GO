/** Проверки схем сохранений и миграций — без браузера. */
import { assert } from '../check.ts';
import { CURRENT_SAVE_VERSION, type Migration, migrateSave, SAVE_VERSION_KEY, type SaveStore } from './migrations.ts';
import { BikeTuning, CustomizationSave, checkSave, LootStash, Order, OwnedBikes, Wear } from './schemas.ts';

// Схемы: хорошие данные проходят, битые — нет, умолчания подставляются.
assert(checkSave(OwnedBikes, ['boxer100es', 'ns125']).ok, 'список мотоциклов проходит');
assert(!checkSave(OwnedBikes, 'boxer100es').ok, 'строка вместо списка не проходит');

const stash = checkSave(LootStash, { scrap_bolt: 3, part_boxer: -1, rare_dominar_brakes: 'bad' });
assert(
  stash.ok && stash.value.scrap_bolt === 3 && stash.value.part_boxer === 0 && stash.value.rare_dominar_brakes === 0,
  'склад лута: валидные числа проходят, битые обнуляются'
);

const tuning = checkSave(BikeTuning, { ns125: { purchased: { nulevik: 1 } } });
assert(tuning.ok && Object.keys(tuning.value.ns125.installed).length === 0, 'тюнинг: недостающий список — пустой');
assert(tuning.ok && tuning.value.ns125.purchased.nulevik === 1, 'тюнинг: счётчик покупок читается');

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

// Цвет переезжает в кастомизацию: у Qute верен цвет гаража, у мотоцикла — экрана кастомизации.
const painted = memoryStore({
  bajajGO_colors: JSON.stringify({ qute: 1, ns125: 1, ns200: 1 }),
  bajajGO_customization: JSON.stringify({
    ownedStickers: ['heart'],
    bikeCustomization: { qute: { color: 2 }, ns125: { color: 2, tires: 'sport' }, ns200: { color: null } },
  }),
});
migrateSave(painted);
const moved = JSON.parse(painted.data.bajajGO_customization);
assert(moved.bikeCustomization.qute.color === 1, 'Qute: цвет из гаража');
assert(moved.bikeCustomization.ns125.color === 2, 'мотоцикл: цвет из кастомизации');
assert(moved.bikeCustomization.ns125.tires === 'sport', 'остальная кастомизация цела');
assert(moved.bikeCustomization.ns200.color === 1, 'без своего цвета — старый');
assert(moved.ownedStickers[0] === 'heart' && !('bajajGO_colors' in painted.data), 'наклейки целы, старый ключ удалён');

// Старая статистика: левые повороты становятся съездами, покупки видны по гаражу.
const veteran = memoryStore({
  bajajGO_playerStats: JSON.stringify({ forkLeftChoices: 7, chirks: 3 }),
  bajajGO_owned: JSON.stringify(['boxer100es', 'ns125', 'ns200']),
});
migrateSave(veteran);
const veteranStats = JSON.parse(veteran.data.bajajGO_playerStats);
assert(veteranStats.rampChoices === 7 && veteranStats.bikesBought === 2, 'съезды и покупки восстановлены');
assert(veteranStats.chirks === 3 && !('forkLeftChoices' in veteranStats), 'остальная статистика цела');

// Наклейки: сезонные и уже наклеенные попадают в один список купленных, перенос места не отмечен сделанным.
const stickers = memoryStore({
  bajajGO_colors: '{}',
  bajajGO_customization: JSON.stringify({
    ownedStickers: ['heart'],
    bikeCustomization: { ns125: { stickers: [{ id: 'city' }, null] }, ns200: { sticker: 'forest' }, qute: null },
  }),
  bajajGO_seasonPass: JSON.stringify({
    distanceM: 6100,
    claimed: ['0-1'],
    unlockedCosmetics: ['sp_neon_star', 'heart'],
  }),
});
migrateSave(stickers);
const glued = JSON.parse(stickers.data.bajajGO_customization);
assert(glued.ownedStickers.join() === 'heart,sp_neon_star,city,forest', 'купленные: свои, сезонные, наклеенные');
assert(!('placeVersion' in glued), 'старые наклейки ещё ждут переноса');
const season = JSON.parse(stickers.data.bajajGO_seasonPass);
assert(season.level === 3 && season.claimed['0-1'] === true, 'первый сезон: 6100 м — третий уровень, награда забрана');
assert(!('unlockedCosmetics' in season), 'второго списка наклеек больше нет');
const current = memoryStore({ bajajGO_seasonPass: JSON.stringify({ version: 2, level: 4, progressM: 70 }) });
migrateSave(current);
assert(JSON.parse(current.data.bajajGO_seasonPass).progressM === 70, 'текущий сезон не сбрасывается');

const look = checkSave(CustomizationSave, {
  bikeCustomization: {
    ns125: { color: -5, tires: 7, stickers: [{ id: 'city' }, { uid: 'a', id: 'city', x: 1, y: 1, z: 1 }] },
  },
});
assert(look.ok && look.value.bikeCustomization.ns125.stickers.length === 1, 'битая наклейка выпадает одна');
assert(look.ok && look.value.bikeCustomization.ns125.tires === 'road', 'битые шины — обычные');
assert(look.ok && look.value.bikeCustomization.ns125.color === null, 'битый цвет — заводской');

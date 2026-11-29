import { decorBand, decorClearOfCity, decorClosed, decorFree, fitDecor, type DecorBox, type DecorRoom, type DecorSide } from './decor.ts';

const log = (globalThis as { console?: { log: (message: string) => void } }).console?.log;

function assert(cond: boolean, message: string): void {
  if (!cond) throw new Error(message);
}

const barn: DecorBox = { minX: -4, maxX: 4, minZ: -5, maxZ: 5 };

function room(patch: Partial<DecorRoom>): DecorRoom {
  return {
    edge: 8,
    side: 1,
    city: 0,
    embankment: 0,
    free: 90,
    blocked: false,
    box: barn,
    yaw: 0,
    scale: 1,
    extra: 0,
    ...patch,
  };
}

const field = fitDecor(room({}));
assert(field != null && field > 22 && field < 32, `в поле амбар стоит у бровки, а не в кювете: ${field}`);

const tight = fitDecor(room({ free: 6 }));
assert(tight == null, 'если за кромкой 6 м, амбар шириной 8 м не встаёт на чужой асфальт');

const city = fitDecor(room({ city: 0.8, free: 90 }));
assert(city != null && city >= 8 + 20 + 4, `в городе слот уходит за дома: ${city}`);

const cityTight = fitDecor(room({ city: 0.8, free: 24 }));
assert(cityTight == null, 'в городе слот не встаёт внутрь ряда домов, даже если кювет свободен');

const bank = fitDecor(room({ embankment: 0.6 }));
assert(bank == null, 'справа на набережной слот не встаёт в воду');

const bankLeft = fitDecor(room({ side: -1, edge: -8, embankment: 0.6 }));
assert(bankLeft != null && bankLeft < -22, 'слева набережная воду не занимает, слот остаётся');

const bridge = fitDecor(room({ blocked: true }));
assert(bridge == null, 'у моста слот не закрывает нижнюю дорогу');

const left = fitDecor(room({ side: -1, edge: -8 }));
assert(left != null && left < 0 && Math.abs(left - -(field ?? 0)) < 1e-6, 'левая сторона зеркалит правую');

function side(patch: Partial<DecorSide>): DecorSide {
  return { edge: 8, side: 1, city: 0, embankment: 0, free: 40, blocked: false, ...patch };
}

const open = decorBand(side({}));
assert(open != null && open.min === 1.4 && open.max === 40, 'в поле полоса начинается сразу за кромкой');
const walk = decorBand(side({ city: 1 }));
assert(walk != null && walk.min > 3, 'в городе полоса начинается за тротуаром');
assert(decorBand(side({ embankment: 0.8 })) == null, 'справа вода закрывает полосу');
assert(decorClosed(side({ side: -1, embankment: 0.8 })) === false, 'слева вода набережной не мешает');
assert(decorClearOfCity(0, 1.4) === 1.4, 'без города лес подходит к кромке');
assert(decorClearOfCity(0.8, 1.4) === 20, 'при городе лес и слоты уходят за дома');
assert(decorFree(95) === Infinity, 'потолок поиска — не стена, дальний лес за ним остаётся');
assert(decorFree(40) === 40, 'найденный чужой асфальт остаётся границей полосы');
const openField = fitDecor(room({ free: Infinity }));
assert(openField != null && Math.abs(openField - (field ?? 0)) < 1e-6, 'открытое поле не уносит слот в бесконечность');

log?.('decor ok');

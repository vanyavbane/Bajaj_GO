/**
 * Выхлоп трафика: доли 30/10 и стабильность броска.
 */
import { EXHAUST_PARAMS, isTruckTraffic, rollTrafficSmoke, smokeChanceFor } from './exhaust.ts';

function assert(cond: boolean, message: string): void {
  if (!cond) throw new Error(message);
}

const log = (globalThis as { console?: { log: (message: string) => void } }).console?.log;

assert(isTruckTraffic('kamaz'), 'КАМАЗ — грузовой');
assert(isTruckTraffic('truck'), 'фура — грузовая');
assert(isTruckTraffic('bus'), 'автобус — грузовой');
assert(isTruckTraffic('gazelle_flatbed'), 'Газель бортовая — грузовая');
assert(isTruckTraffic('gazelle_van'), 'Газель фургон — грузовая');
assert(!isTruckTraffic('sedan'), 'седан — не грузовой');
assert(!isTruckTraffic('hatchback'), 'хэтчбек — не грузовой');
assert(!isTruckTraffic('taxi'), 'такси — не грузовой');
assert(!isTruckTraffic('qute_traffic'), 'кьют — не грузовой');

assert(smokeChanceFor('kamaz') === 0.30, 'у грузовика 30%');
assert(smokeChanceFor('sedan') === 0.10, 'у легковой 10%');

assert(rollTrafficSmoke('truck', 0.0) === true, '0 < 0.30 — дымит');
assert(rollTrafficSmoke('truck', 0.299) === true, '0.299 < 0.30 — дымит');
assert(rollTrafficSmoke('truck', 0.3) === false, '0.30 не меньше 0.30 — не дымит');
assert(rollTrafficSmoke('sedan', 0.09) === true, '0.09 < 0.10 — дымит');
assert(rollTrafficSmoke('sedan', 0.1) === false, '0.10 не меньше 0.10 — не дымит');

/** Распределение на длинной дистанции держится около 30/10. */
function rate(type: string, n: number): number {
  let hits = 0;
  for (let i = 0; i < n; i++) {
    // Детерминированная «случайность»: равномерная сетка, без реального рандома.
    if (rollTrafficSmoke(type, (i + 0.5) / n)) hits++;
  }
  return hits / n;
}
const truckRate = rate('truck', 10000);
const carRate = rate('sedan', 10000);
assert(Math.abs(truckRate - EXHAUST_PARAMS.truckSmokeChance) < 0.01, `грузовики ~30% (получилось ${truckRate})`);
assert(Math.abs(carRate - EXHAUST_PARAMS.carSmokeChance) < 0.01, `легковые ~10% (получилось ${carRate})`);

assert(EXHAUST_PARAMS.maxParticles >= 150 && EXHAUST_PARAMS.maxParticles <= 300, 'пул частиц ограничен 150-300');
assert(EXHAUST_PARAMS.spawnMinS > 0 && EXHAUST_PARAMS.spawnMaxS >= EXHAUST_PARAMS.spawnMinS, 'интервал спавна валиден');
assert(EXHAUST_PARAMS.lifeMaxS > EXHAUST_PARAMS.lifeMinS, 'время жизни валидно');

log?.('exhaust ok');

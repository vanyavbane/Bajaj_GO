import { assert, log } from '../check.ts';
import { TRAFFIC_MODELS } from '../world/biomeTypes.ts';
/** Проверки глобальной системы неадекватных водителей: вероятности по типам, шашки, подрезания, виляние. */
import {
  CRAZY_CHANCE_BY_TYPE,
  CRAZY_PARAMS,
  crazyChanceFor,
  crazyLaneChangeSpeed,
  crazySpeedBonus,
  crazyStrobe,
  crazyWantsCutIn,
  crazyWantsOvertake,
  crazyWobble,
  rollCrazyDriver,
} from './crazy.ts';

/* ---------- Покрытие всех видов транспорта ---------- */
for (const type of TRAFFIC_MODELS) {
  const chance = crazyChanceFor(type);
  assert(
    type in CRAZY_CHANCE_BY_TYPE && chance > 0 && chance < 0.5,
    `у каждого вида транспорта (${type}) есть осмысленная вероятность быть неадекватом`
  );
}
assert(crazyChanceFor('scooter') > crazyChanceFor('sedan'), 'самокатчики чаще неадекватны, чем обычные седаны');
assert(crazyChanceFor('taxi') > crazyChanceFor('bus'), 'таксисты чаще неадекватны, чем автобусы');

/* ---------- Детерминированный бросок ---------- */
assert(rollCrazyDriver('taxi', 0), 'бросок 0 всегда срабатывает');
assert(rollCrazyDriver('taxi', crazyChanceFor('taxi') - 1e-6), 'ниже порога — неадекват');
assert(!rollCrazyDriver('taxi', crazyChanceFor('taxi')), 'на границе порога — обычный водитель');
assert(!rollCrazyDriver('bus', 0.99), 'высокий бросок — обычный водитель');
assert(!rollCrazyDriver('sedan', Number.NaN) && !rollCrazyDriver('sedan', -0.1), 'некорректный бросок не ломает выбор');

/* ---------- Скорость и перестроения ---------- */
assert(crazySpeedBonus('sedan') === CRAZY_PARAMS.lightSpeedBonusKmh, 'лёгкий транспорт получает полный бонус скорости');
assert(crazySpeedBonus('truck') === CRAZY_PARAMS.heavySpeedBonusKmh, 'тяжёлый транспорт получает умеренный бонус');
assert(crazySpeedBonus('bus') < crazySpeedBonus('moto'), 'автобус ускоряется меньше мотоцикла');
assert(crazyLaneChangeSpeed(true) > crazyLaneChangeSpeed(false), 'неадекват перестраивается резче обычного');

/* ---------- Обгон и подрезание ---------- */
assert(crazyWantsOvertake(25, 80, 60), 'догоняет медленного лидера — ищет обгон');
assert(!crazyWantsOvertake(CRAZY_PARAMS.overtakeGapM + 5, 80, 60), 'далеко от лидера — не дёргается');
assert(!crazyWantsOvertake(20, 60, 60), 'при равной скорости не обгоняет');

assert(crazyWantsCutIn(40, 0), 'впереди игрока в окне и без кулдауна — подрезает');
assert(!crazyWantsCutIn(10, 0), 'слишком близко к игроку — не подрезает в упор');
assert(!crazyWantsCutIn(90, 0), 'слишком далеко от игрока — не подрезает');
assert(!crazyWantsCutIn(40, 2), 'на кулдауне не подрезает');
assert(!crazyWantsCutIn(-20, 0), 'позади игрока не подрезает');

/* ---------- Нервное виляние и строб ---------- */
const stopped = crazyWobble('sedan', 5, 1, 0);
assert(stopped.offset === 0 && stopped.rate === 0, 'стоящая машина не виляет');
const moving = crazyWobble('sedan', 60, 0.2, 0);
const heavy = crazyWobble('truck', 60, 0.2, 0);
assert(Math.abs(moving.offset) > Math.abs(heavy.offset), 'легковая виляет сильнее фуры');

const s0 = crazyStrobe(0, 0);
const s1 = crazyStrobe(CRAZY_PARAMS.strobePeriodMs, 0);
assert(s0.left !== s0.right && s0.left !== s1.left, 'строб чередует левый и правый огни');
assert(s0.pulse >= 0 && s0.pulse <= 1, 'пульсация в диапазоне [0, 1]');

log('crazy ok');

import { assert } from '../check.ts';
/**
 * Обстановка у кромки: веса биомов, бордюр с тротуаром и отбойник.
 * Главное — непрерывность на смене биома: при весе 0 обстановка сжата в
 * кромку, полосы прилегают друг к другу без щелей, отбойник растёт из земли.
 */
import { biomeIndexOf } from '../world/biomes.ts';
import {
  cityWeightOf,
  curbSpan,
  guardHeights,
  guardLat,
  metroWeightOf,
  mixWeight,
  rampGuardWeight,
  sidewalkSpan,
  walkWeight,
} from './dressing.ts';

const CITY = biomeIndexOf('city');
const MKAD = biomeIndexOf('mkad');
const OTHER = [0, 1, 2, 3, 4, 5].find((i) => i !== CITY && i !== MKAD) ?? 0;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

// Доля биома: вся смесь в сумме — 1, тот же биом с обеих сторон — тоже 1.
assert(near(mixWeight({ from: CITY, to: OTHER, t: 0.25 }, CITY), 0.75), 'город на четверти перехода — 0.75');
assert(near(mixWeight({ from: CITY, to: OTHER, t: 0.25 }, OTHER), 0.25), 'второй биом — 0.25');
assert(near(mixWeight({ from: CITY, to: CITY, t: 0.4 }, CITY), 1), 'тот же биом с обеих сторон — 1');
assert(mixWeight({ from: OTHER, to: OTHER, t: 0.5 }, CITY) === 0, 'чужой биом — 0');

// Отбойник стоит в городе и на МКАД, бордюр — только в городе.
assert(near(metroWeightOf({ from: MKAD, to: OTHER, t: 0.3 }), 0.7), 'МКАД даёт отбойник');
assert(cityWeightOf({ from: MKAD, to: MKAD, t: 0 }) === 0, 'на МКАД нет бордюра');
assert(near(metroWeightOf({ from: CITY, to: MKAD, t: 0.5 }), 0.5), 'берётся больший вес, а не сумма');

// Бордюр и тротуар: снаружи кромки, без щели между ними, при весе 0 сжаты в кромку.
for (const side of [-1, 1] as const) {
  const edge = side * 5.25;
  for (const cw of [0, 0.4, 1]) {
    const curb = curbSpan(edge, side, cw);
    const walk = sidewalkSpan(edge, side, cw);
    assert(curb.from <= curb.to && walk.from <= walk.to, 'полосы упорядочены');
    const inner = side > 0 ? curb.from : curb.to;
    assert(near(inner, edge), `бордюр начинается на кромке (сторона ${side}, вес ${cw})`);
    const joint = side > 0 ? [curb.to, walk.from] : [curb.from, walk.to];
    assert(near(joint[0], joint[1]), `тротуар прилегает к бордюру (сторона ${side}, вес ${cw})`);
    const outer = side > 0 ? walk.to : walk.from;
    assert(side * (outer - edge) >= 0, 'тротуар не заходит на асфальт');
    if (cw === 0) assert(near(curb.from, curb.to) && near(walk.from, walk.to), 'при весе 0 ширина 0');
  }
  assert(side * (guardLat(edge, side) - edge) > 0, 'отбойник снаружи кромки');
}

// Отбойник при весе 0 — в земле, при весе 1 — полная балка.
const flat = guardHeights(0);
const full = guardHeights(1);
assert(flat.low === 0 && flat.high === 0 && flat.half === 0, 'при весе 0 балка ушла в землю');
assert(full.low < full.high && full.half > 0, 'при весе 1 балка полная');

// Съезд: ровный и пологий — без отбойника, крутой — только снаружи поворота, эстакада — с обеих сторон.
assert(rampGuardWeight(-1, 0, 0) === 0 && rampGuardWeight(1, 0.004, 0) === 0, 'на пологом съезде отбойника нет');
assert(rampGuardWeight(-1, 0.007, 0) === 1 && rampGuardWeight(1, 0.007, 0) === 0, 'поворот вправо: балка слева');
assert(rampGuardWeight(-1, 0, 5) === 1 && rampGuardWeight(1, 0, 5) === 1, 'эстакада: балка с обеих сторон');

// Тротуара нет вдоль полосы съезда и на узком островке.
assert(walkWeight(1, 0, 95) === 0 && walkWeight(1, 200, 6) === 0 && walkWeight(1, 200, 95) === 1, 'тротуар у съезда');

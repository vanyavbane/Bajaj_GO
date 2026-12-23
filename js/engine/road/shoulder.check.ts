import { assert, log } from '../check.ts';
/** Проверки откоса: от кромки наружу, без складок, набережная плавно сменяет вал. */
import { CITY_EDGE_M, LIP_Y_M, quayWeight, slopeHeight, slopeOf } from './shoulder.ts';

for (const half of [4, 10.5, 28]) {
  for (const city of [0, 0.5, 1]) {
    for (const quay of [0, 0.5, 1]) {
      if (half > 17 && quay > 0) continue;
      const slope = slopeOf(half, city, quay);
      const [lip, berm, far] = slope;
      assert(lip.lat >= half && berm.lat > lip.lat && far.lat > berm.lat, 'откос идёт от кромки наружу');
      for (const point of slope) assert(Math.abs(slopeHeight(point.lat, slope) - point.y) < 1e-9, 'высота в переломах');
      assert(slopeHeight(half, slope) === LIP_Y_M, 'у кромки земля вровень с обочиной');
      assert(slopeHeight(500, slope) === far.y, 'дальше подножия высота не меняется');
    }
  }
}
assert(slopeOf(10, 1)[0].lat === 10 + CITY_EDGE_M, 'в городе откос начинается за тротуаром');
assert(slopeHeight(17, slopeOf(10, 0, 1)) < 0.1, 'на набережной берег ровный');
assert(quayWeight(0) === 0 && quayWeight(1) === 1, 'вес набережной от 0 до 1');

log('shoulder ok');

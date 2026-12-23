import { assert, log } from '../check.ts';
import { overpassFrom, overpassKind, overpassS, signShift } from './overpass.ts';

for (let m = -5; m < 40; m++) {
  const s = overpassS(m);
  assert(((s % 20) + 20) % 20 === 10, `мост ${m} стоит между домами, а не в доме`);
  assert(overpassFrom(s) === m && overpassFrom(s + 0.1) === m + 1, 'номер первого моста впереди');
}
const kinds = [0, 1, 2, 3, 4, 5, 6, 7].map(overpassKind);
assert(kinds.filter((k) => k === 'tunnel').length === 2, 'каждый четвёртый — тоннель');

for (let s = -700; s < 3000; s += 7.3) {
  const shift = signShift(s);
  const at = s + shift;
  assert(shift >= 0 && shift <= 100, `щит сдвигается только вперёд и недалеко: ${shift}`);
  assert(Math.abs((((at % 20) + 20) % 20) - 10) < 1e-6, 'щит остановки стоит между домами');
  const over = overpassS(overpassFrom(at));
  assert(over - at >= 30 && at - overpassS(overpassFrom(at) - 1) >= 30, 'щит не под мостом');
  assert(Math.abs(signShift(at)) < 1e-6, 'место уже хорошее — щит не едет');
}
log('overpass ok');

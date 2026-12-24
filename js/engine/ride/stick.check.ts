import { assert, log } from '../check.ts';
/** Проверки джойстика: покой, края, пороги педалей с автогазом и без. */
import { readStick } from './stick.ts';

const rest = readStick(0, 0, true);
assert(rest.steer === 0 && rest.pedal === 'idle', 'палец в центре ничего не делает');
assert(readStick(2, 0, false).steer === 0, 'дрожь пальца не рулит');
assert(readStick(50, 0, false).steer === 1 && readStick(-400, 0, false).steer === -1, 'край — полный руль');

const far = readStick(300, 400, false);
assert(Math.abs(Math.hypot(far.knobX, far.knobY) - 50) < 1e-9, 'ручка не выходит из круга');

let prev = 0;
for (let dx = 4; dx <= 50; dx += 2) {
  const { steer } = readStick(dx, 0, true);
  assert(steer > prev, `руль растёт вместе со сдвигом: ${dx} px`);
  prev = steer;
}

assert(readStick(0, -12, false).pedal === 'gas', 'без автогаза газ берётся легко');
assert(readStick(0, -12, true).pedal === 'idle', 'с автогазом лёгкий сдвиг вверх не поднимает вилли');
assert(readStick(0, -25, true).pedal === 'gas', 'с автогазом вверх до упора — ручной газ');
assert(readStick(0, 20, false).pedal === 'brake' && readStick(0, 20, true).pedal === 'brake', 'вниз — тормоз');

log('Проверка пройдена: руль и педали джойстика');

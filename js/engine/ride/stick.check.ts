import { assert, log } from '../check.ts';
/** Проверки джойстика: покой, края, пороги педалей с автогазом и без. */
import { type StickPush, readStick } from './stick.ts';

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
assert(readStick(0, -12, true).pedal === 'idle', 'с автогазом лёгкий сдвиг вверх — ещё не газ');
assert(readStick(0, -25, true).pedal === 'gas', 'с автогазом вверх до упора — ручной газ');
assert(readStick(0, 20, false).pedal === 'brake' && readStick(0, 20, true).pedal === 'brake', 'вниз — тормоз');

/* Рывок просит трюк: руление и обычный газ его не задевают. */
const pushOf = (dx: number, dy: number, prevPush: StickPush = 'none') => readStick(dx, dy, true, prevPush).push;
assert(pushOf(0, -30) === 'none', 'газ на полхода — не рывок');
assert(pushOf(35, -40) === 'aside' && pushOf(-90, -100) === 'aside', 'вбок и вверх — это руль, а не рывок');
assert(pushOf(8, -42) === 'up' && pushOf(-8, 42) === 'down', 'до упора вверх или вниз — рывок');
assert(pushOf(30, -30, 'up') === 'up', 'начатый рывок не рвётся, когда подруливают');
assert(pushOf(0, -18, 'up') === 'none', 'вернул палец к центру — рывок кончился');

log('Проверка пройдена: руль и педали джойстика');

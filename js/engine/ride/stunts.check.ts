import { assert, assertNear, log } from '../check.ts';
/** Проверки трюков: только двойное нажатие, баланс, цена ошибки и шанс спастись. */
import { TWO_WHEEL_PROFILE } from './chassis.ts';
import { STOPPIE, STUNT, type StuntState, WHEELIE, blankStuntState, stepStunt, stuntLift } from './stunts.ts';

const DT = 1 / 60;
type Pedals = { gas?: boolean; brake?: boolean };

function step(s: StuntState, pedals: Pedals, speed = 60, airborne = false): StuntState {
  const { gas = false, brake = false } = pedals;
  return stepStunt(s, { dt: DT, speed, gas, brake, airborne, maxSpeed: 160, profile: TWO_WHEEL_PROFILE });
}

function run(s: StuntState, pedals: Pedals, seconds: number, speed = 60): StuntState {
  let next = s;
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    next = step(next, pedals, speed);
    if (next.end) break;
  }
  return next;
}

/** Коротко, пауза, снова. */
function twice(pedals: Pedals, speed = 60, tapS = 0.1, gapS = 0.1): StuntState {
  const tapped = run(blankStuntState(), pedals, tapS, speed);
  return step(run(tapped, {}, gapS, speed), pedals, speed);
}

/* ---------- Трюк начинает только игрок ---------- */
assert(run(blankStuntState(), { gas: true }, 5, 0).mode === 'none', 'обычный старт с места — без вилли');
assert(run(blankStuntState(), { brake: true }, 2, 140).mode === 'none', 'обычное торможение — без стоппи');
assert(twice({ gas: true }).mode === 'wheelie', 'двойной газ — вилли');
assert(twice({ brake: true }, 100).mode === 'stoppie', 'двойной тормоз — стоппи');
assert(twice({ gas: true }, 60, 0.6).mode === 'none', 'после долгого газа второе нажатие — просто газ');
assert(twice({ gas: true }, 60, 0.1, 0.6).mode === 'none', 'нажатия с большой паузой — не двойное');
assert(twice({ gas: true }, 150).mode === 'none', 'у максималки тяги на вилли нет');
assert(twice({ brake: true }, STUNT.STOPPIE_MIN_SPEED - 5).mode === 'none', 'на малой скорости стоппи нет');

/* ---------- Баланс и цена ошибки ---------- */
const saved = run(twice({ gas: true }), { gas: true }, 6);
assert(saved.end?.how === 'saved' && saved.end.points === 0, 'первый перебор байк вытягивает, но без очков');
assert(run(saved, { gas: true }, 10).mode === 'none', 'после спасения зажатый газ трюк не продолжает');
const again = { ...twice({ gas: true }), shakenS: 5 };
assert(run(again, { gas: true }, 6).end?.how === 'flip', 'второй перебор вскоре после первого — переворот');
assert(run(twice({ gas: true }), {}, 3).end?.how === 'clean', 'отпустил газ — колесо мягко опустилось');
assert(
  run(twice({ brake: true }, 120), { brake: true }, 6, 120).end?.how === 'saved',
  'зажал тормоз — перебор и в стоппи'
);

let late = twice({ gas: true });
while (late.pitch < WHEELIE.danger + 0.02) late = step(late, { gas: true });
assert(run(late, {}, 8).end?.how === 'clean', 'за опасной чертой ещё можно спастись, отпустив газ');
assert(run(late, { brake: true }, 3).end?.how === 'slam', 'тормоз в вилли роняет колесо с ударом');

let held = twice({ gas: true });
for (let t = 0; t < 6; t += DT) held = step(held, { gas: held.pitch + held.rise * 0.15 < WHEELIE.balance });
assert(held.mode === 'wheelie' && held.points > 0, 'работая газом, вилли держат сколько хочешь');

let nose = twice({ brake: true }, 120);
for (let v = 120; v > 0; v -= 40 * DT) nose = step(nose, { brake: -nose.pitch < STOPPIE.balance }, v);
assert(run(nose, { brake: true }, 3, 0).end?.how === 'clean', 'остановился на переднем колесе — опустился, не упал');

const jumped = step(held, { gas: true }, 60, true);
assert(jumped.mode === 'none' && jumped.end?.how === 'clean', 'с трамплина трюк заканчивается с очками');

/* ---------- Опорное колесо остаётся на дороге ---------- */
assertNear(stuntLift(0, 1.4, 0.33), 0, 'без наклона байк не поднят');
const tilt = 0.6;
const axle = stuntLift(tilt, 1.4, 0.33) + 0.33 * Math.cos(tilt) - 0.7 * Math.sin(tilt);
assertNear(axle, 0.33, 'ось опорного колеса на своей высоте');

log('stunts ok');

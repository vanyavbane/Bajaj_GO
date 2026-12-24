import { assert, log } from '../check.ts';
import { TWO_WHEEL_PROFILE } from './chassis.ts';
import { type FlightMotion, flipBonus, judgeLanding, stepFlight } from './flight.ts';
/** Проверки полёта и заноса: сальто только по просьбе, посадка на колёса, срыв и контрруль. */
import { jumpLaunchVy } from './jump.ts';
import { noSlide, stepSlide } from './slide.ts';
import { DRY_STRAIGHT, STILL } from './steer.fixture.ts';
import { type SteerBody, type SteerSpec, stepSteer } from './steer.ts';
import { blankStuntState, STUNT, stepStunt } from './stunts.ts';

const DT = 1 / 60;

/** Прыжок на `speed`: педаль держат `holdS` секунд; `ask` — это сальто или просто газ. */
function fly(speed: number, holdS: number, ask: boolean, dt = DT) {
  let j: FlightMotion = { vy: jumpLaunchVy(speed, 1), height: 1.5, pitch: 0.2, spin: 0, flipping: false };
  for (let t = 0; ; t += dt) {
    const gas = t >= 0.2 && t < 0.2 + holdS;
    const next = stepFlight(j, dt, gas, false, gas && ask && !j.flipping ? 1 : 0);
    j = next;
    if (next.landed) return judgeLanding(next.pitch, next.flipping);
  }
}

/* ---------- Сальто ---------- */
for (const speed of [70, 140, 200]) {
  const plain = fly(speed, 9, false);
  assert(plain.how === 'soft' && plain.flips === 0, `зажатый газ на ${speed} — обычный прыжок`);
  assert(['hard', 'crash'].includes(fly(speed, 9, true).how), `сальто с зажатой педалью на ${speed} не прощается`);
}
for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
  const good = fly(140, 0.56, true, dt);
  assert(good.flips === 1 && good.how === 'perfect', `вовремя отпустил — ровно на колёса (${Math.round(1 / dt)} к/с)`);
}
assert(flipBonus({ how: 'perfect', flips: 2 }) > 2 * flipBonus({ how: 'perfect', flips: 1 }), 'двойное дороже двух');
assert(flipBonus({ how: 'crash', flips: 2 }) === 0, 'на голову — без очков');

/* Жест: зажатый с земли газ не крутит, отпустил и снова нажал — крутит. */
const air = { dt: DT, speed: 120, brake: false, airborne: true, maxSpeed: 160, profile: TWO_WHEEL_PROFILE };
let tap = blankStuntState();
for (let i = 0; i < 60; i++) {
  tap = stepStunt(tap, { ...air, gas: true });
  assert(tap.flip === 0, 'первое нажатие и удержание — не сальто');
}
for (let i = 0; i < 6; i++) tap = stepStunt(tap, { ...air, gas: false });
assert(stepStunt(tap, { ...air, gas: true }).flip === 1, 'отпустил и снова газ — сальто');
for (let t = 0; t <= STUNT.GAP_S; t += DT) tap = stepStunt(tap, { ...air, gas: false });
assert(stepStunt(tap, { ...air, gas: true }).flip === 0, 'после долгой паузы — просто газ');

/* ---------- Сцепление мотоцикла ---------- */
function steer(spec: Partial<SteerSpec>, seconds: number, from: SteerBody = STILL) {
  let b = stepSteer(from, DT, 0, { ...DRY_STRAIGHT, ...spec });
  let t = DT;
  let slid = b.sliding;
  for (; t < seconds; t += DT) {
    b = stepSteer(b, DT, 0, { ...DRY_STRAIGHT, ...spec });
    slid ||= b.sliding;
  }
  return { b, slid };
}
const braking = { brake: true, longAccel: -95, speed: 180 };
assert(!steer(braking, 1.5).slid, 'торможение по прямой не срывает шины');
assert(!steer({ steer: 1, speed: 180 }, 1.5).slid, 'полный руль на сухой прямой держит');
const wet = { steer: 1, speed: 150, wet: 1 };
const lost = steer({ ...wet, brake: true, longAccel: -80 }, 0.6);
assert(lost.slid, 'в дождь руль с тормозом срывает');
const timeToGrip = (dir: number): number => {
  let { b } = lost;
  let t = 0;
  for (; b.sliding && t < 4; t += DT) b = stepSteer(b, DT, 0, { ...DRY_STRAIGHT, ...wet, steer: dir });
  return t;
};
assert(timeToGrip(-1) < timeToGrip(0) * 0.7, 'контрруль ловит занос заметно быстрее');

/* ---------- Очки за занос ---------- */
function slideRun(counterSteer: boolean, scraped = false) {
  let s = noSlide();
  for (let i = 0; i < 30; i++) {
    s = stepSlide(s, { meters: 1, sliding: true, angle: -0.35, counterSteer, scraped: false }).state;
  }
  return stepSlide(s, { meters: 1, sliding: false, angle: 0, counterSteer: false, scraped }).end;
}
const caught = slideRun(true);
const snap = slideRun(false);
assert(caught?.how === 'caught' && snap?.how === 'snap', 'пойманный занос отличается от непойманного');
assert((caught?.points ?? 0) > (snap?.points ?? 0) * 2, 'поймать занос выгоднее');
assert(slideRun(true, true)?.points === 0, 'занос в кромку — без очков');

log('flight ok');

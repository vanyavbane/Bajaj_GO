import { assert, log } from '../check.ts';
/** Проверки полёта и заноса: сальто только по просьбе, посадка на колёса, срыв и контрруль. */
import { stepSpeed } from './bike.ts';
import { TWO_WHEEL_PROFILE } from './chassis.ts';
import { type FlightMotion, flipBonus, judgeLanding, stepFlight, touchdownOf } from './flight.ts';
import { jumpLaunchVy } from './jump.ts';
import { loadGrip, roadAccel, stepLoad } from './load.ts';
import { noSlide, stepSlide } from './slide.ts';
import { DRY_STRAIGHT, STILL } from './steer.fixture.ts';
import { type SteerBody, type SteerSpec, stepSteer } from './steer.ts';
import { blankStuntState, STUNT, stepStunt } from './stunts.ts';

const DT = 1 / 60;
/** Настил трамплина в игре: 1.08 м на 6.8 м. */
const DECK = Math.atan2(1.08, 6.8);

/** Прыжок на `speed`: педаль держат `holdS` секунд; `ask` — это сальто или просто газ. */
function fly(speed: number, holdS: number, ask: boolean, dt = DT) {
  let j: FlightMotion = { vy: jumpLaunchVy(speed, DECK, 1), height: 0.9, pitch: DECK, spin: 0, flipping: false };
  for (let t = 0; ; t += dt) {
    const gas = t >= 0.2 && t < 0.2 + holdS;
    const next = stepFlight(j, dt, gas, false, gas && ask && !j.flipping ? 1 : 0);
    j = next;
    if (next.landed) return { ...judgeLanding(next.pitch, next.flipping, -next.vy), t, pitch: next.pitch, vy: next.vy };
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

/* ---------- Полёт ---------- */
const airtime = (speed: number): number => fly(speed, 0, false).t;
assert(airtime(160) > airtime(90) * 1.4, 'быстрее разгон — заметно дольше полёт');

/** Держит педаль весь прыжок; `roadUp` — дорога уходит вниз (< 0) или поднимается навстречу. */
function arc(pedal: 'gas' | 'brake' | null, roadUp = 0) {
  let j: FlightMotion = { vy: 10, height: 0.9, pitch: DECK, spin: 0, flipping: false };
  for (let t = DT; ; t += DT) {
    const next = stepFlight(j, DT, pedal === 'gas', pedal === 'brake', 0, roadUp);
    j = next;
    if (next.landed) return { t, impact: -next.vy, pitch: next.pitch };
  }
}
assert(arc('gas').pitch > arc(null).pitch + 0.1, 'газ в воздухе поднимает нос');
assert(arc('brake').pitch < arc(null).pitch - 0.1, 'тормоз в воздухе опускает нос');
assert(arc(null, -8).t > arc(null).t && arc(null, 8).t < arc(null).t, 'над спуском летят дольше, в подъём — короче');

const flying = { maxSpeed: 200, accel: 30, brakeDecel: 95, profile: TWO_WHEEL_PROFILE, airborne: true };
const coast = stepSpeed(120, DT, { ...flying, gas: false, brake: false }).speed;
assert(stepSpeed(120, DT, { ...flying, gas: true, brake: false }).speed === coast, 'в воздухе газ не разгоняет');
assert(stepSpeed(120, DT, { ...flying, gas: false, brake: true }).speed === coast, 'в воздухе тормоз не тормозит');

/* ---------- Ветер и скорость ---------- */
function topSpeed(headwindMs: number, draft = 0): number {
  let v = 150;
  for (let i = 0; i < 60 * 20; i++)
    v = stepSpeed(v, DT, { ...flying, airborne: false, gas: true, brake: false, headwindMs, draft }).speed;
  return v;
}
assert(topSpeed(8) < topSpeed(0) - 8, 'встречный ветер режет максималку');
assert(topSpeed(-8) > topSpeed(0) + 8, 'попутный — добавляет');
assert(topSpeed(8, 1) - topSpeed(0, 1) > topSpeed(8) - topSpeed(0), 'за фурой встречный слабее');
const glide = (headwindMs: number) => stepSpeed(120, DT, { ...flying, gas: false, brake: false, headwindMs }).speed;
assert(glide(8) < glide(0) && glide(-8) > glide(0), 'ветер действует и в полёте');

/* ---------- Посадка ---------- */
assert(judgeLanding(0.08, false, 11).how === 'perfect', 'на заднее колесо — ровно');
assert(judgeLanding(-0.15, false, 11).how === 'soft', 'чуть на нос — обычная посадка');
assert(judgeLanding(-0.4, false, 11).how === 'hard', 'на нос — жёстко');
assert(judgeLanding(-0.1, false, 19).how === 'hard', 'сильный удар жёсткий и при хорошем наклоне');
const after = (pitch: number, impact: number, side = 0) =>
  touchdownOf(judgeLanding(pitch, false, impact), impact, side);
assert(after(0.08, 11).keep === 1 && after(-0.1, 14).keep < 1, 'ровная посадка хранит скорость');
assert(after(-0.4, 11).keep < after(-0.1, 14).keep, 'жёсткая теряет больше всех');
assert(after(0.08, 11, 12).wobbleS > 0 && after(0.08, 11, 8).wobbleS === 0, 'посадка боком раскачивает');

/* ---------- Вес на колёсах ---------- */
let light = 1;
for (let i = 0; i < 60; i++) light = stepLoad(light, DT, roadAccel(150, -0.004));
assert(light < 0.7, `гребень на скорости облегчает байк: ${light.toFixed(2)}`);
assert(roadAccel(40, -0.004) > -1.5, 'медленно гребня не чувствуешь');
assert(loadGrip(1, 0) === 1, 'на ровной дороге сцепление прежнее');
assert(loadGrip(0.5, 0) > 0.5 && loadGrip(0.5, 0) < 0.95, 'с половиной веса держит чуть хуже');
assert(loadGrip(1, 0.3) < loadGrip(1, 0.1), 'сразу после посадки шины держат хуже');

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

/* ---------- Помощь руля: одна на земле и в полёте ---------- */
const bend = { speed: 115, curvature: 0.01 };
for (const wish of [0, 0.4, 1]) {
  const ground = steer({ ...bend, steer: wish }, 0.8).b.laneOffset;
  const flown = steer({ ...bend, steer: wish, airborne: true }, 0.8).b.laneOffset;
  assert(
    Math.abs(ground - flown) < 0.05,
    `руль ${wish}: на земле ${ground.toFixed(2)} м, в полёте ${flown.toFixed(2)} м`
  );
}
assert(Math.abs(steer(bend, 1).b.laneOffset) < 2.2, 'в повороте без руля байк держится дороги');
assert(steer({ speed: 115, airborne: true, crosswindMs: 8 }, 1).b.laneOffset > 0.3, 'боковой ветер сносит и в полёте');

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

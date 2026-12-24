import { assert, log } from '../check.ts';
import { stepSpeed } from './bike.ts';
/** Проверки механики распердоливания: ритм-раскачка, пробитие лимита, перегрев и расход ресурсов. */
import { TWO_WHEEL_PROFILE } from './chassis.ts';
import {
  blankOverdriveState,
  OVERDRIVE,
  type OverdriveState,
  overdriveResourceRates,
  stepOverdrive,
} from './overdrive.ts';

const DT = 1 / 60;

function advance(
  state: OverdriveState,
  seconds: number,
  opts: Partial<Parameters<typeof stepOverdrive>[1]> = {}
): OverdriveState {
  let s = state;
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    s = stepOverdrive(s, {
      dt: DT,
      speed: 145,
      maxSpeed: 150,
      steer: 0,
      manualGas: false,
      driveGas: true,
      brake: false,
      airborne: false,
      headwindMs: 0,
      draft: 0,
      enabled: true,
      ...opts,
    });
  }
  return s;
}

// Ниже 88% максималки раскачка не включает перекрут.
let low = blankOverdriveState();
low = advance(low, 0.25, { speed: 90, steer: -0.6 });
low = advance(low, 0.25, { speed: 90, steer: 0.6 });
assert(low.boost === 0 && low.heat === 0, 'ниже порога скорости распердоливание не включается');

// Ритмичная раскачка влево↔вправо у лимита растит boost и нагрев.
let rocked = blankOverdriveState();
rocked = advance(rocked, 0.22, { steer: -0.5 });
rocked = advance(rocked, 0.22, { steer: 0.5 });
assert(rocked.boost > 0.1 && rocked.heat > 0, 'ритмичная раскачка рулём включает распердоливание');

// stepSpeed с overdrive пробивает базовую максималку.
const fast = stepSpeed(150, 0.5, {
  gas: true,
  brake: false,
  maxSpeed: 150,
  accel: 40,
  brakeDecel: 60,
  profile: TWO_WHEEL_PROFILE,
  overdrive: 1,
});
assert(fast.speed > 152, 'перекрут разгоняет байк выше лимита maxSpeed');

// Ресурсы тратятся ощутимо сильнее при перекруте.
const normalRates = overdriveResourceRates(blankOverdriveState(), false);
const hotRates = overdriveResourceRates({ boost: 1, heat: 0.8 }, false);
assert(normalRates.fuel === 1 && normalRates.oil === 1 && normalRates.plugs === 1, 'без перекрута расход штатный');
assert(
  hotRates.fuel >= 3 && hotRates.oil > 4.5 && hotRates.plugs > 6 && hotRates.scoreMult >= 1.5,
  'на полном распердоле растут расход топлива, масла, свечей и множитель очков'
);

// Короткая пауза 1.3 с на умеренном бусте остужает мотор, сохраняя часть перекрута.
const beforeCool = { ...rocked, boost: 0.5, heat: 0.55, sincePumpS: 0 };
const cooled = advance(beforeCool, 1.3, { steer: 0 });
assert(cooled.boost > 0.4 && cooled.heat < 0.6, 'пауза на умеренном перекруте сдерживает перегрев');

// Жадный спам без пауз всё равно доводит мотор до перегрева (отсечки) и сбрасывает boost.
let hot = rocked;
let hitOverheat = false;
for (let i = 0; i < 40 && !hitOverheat; i++) {
  hot = stepOverdrive(hot, {
    dt: 0.22,
    speed: 170,
    maxSpeed: 150,
    steer: i % 2 === 0 ? -0.6 : 0.6,
    manualGas: false,
    driveGas: true,
    brake: false,
    airborne: false,
    headwindMs: 0,
    draft: 0,
    enabled: true,
  });
  if (hot.overheated) hitOverheat = true;
}
assert(hitOverheat && hot.boost === 0 && hot.cooldownS > 0, 'перегрев срабатывает как отсечка и включает остывание');

// Торможение быстро сбрасывает буст и охлаждает мотор.
const braked = advance({ ...rocked, boost: 0.8, heat: 0.6 }, 0.4, { brake: true, driveGas: false });
assert(braked.boost < 0.2 && braked.heat < 0.5, 'тормоз сбрасывает распердол и охлаждает двигатель');

// Ветер: встречный съедает буст быстрее, фура впереди его бережёт.
const held = (wind: { headwindMs?: number; draft?: number }): number =>
  advance({ ...rocked, boost: 0.8, heat: 0.2, sincePumpS: 2 }, 3, { speed: 180, ...wind }).boost;
assert(held({ headwindMs: 8 }) < held({}) - 0.03, 'встречный ветер быстрее гасит распердол');
assert(held({ headwindMs: -8 }) > held({}) + 0.03, 'попутный ветер помогает держать распердол');
assert(held({ draft: 0.8 }) > held({}) + 0.03, 'за фурой распердол держится дольше');

assert(OVERDRIVE.MAX_BONUS_FRAC === 0.3, 'бонус лимита скорости +30%');

log('overdrive ok');

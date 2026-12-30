import { assert, log } from '../check.ts';
import { stepSpeed } from './bike.ts';
/** Проверки механики распердоливания: ритм-раскачка, упор в максимум, разнос (shimmy) и расход ресурсов. */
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

// Ниже 86% максималки раскачка не включает перекрут.
let low = blankOverdriveState();
low = advance(low, 0.25, { speed: 90, steer: -0.6 });
low = advance(low, 0.25, { speed: 90, steer: 0.6 });
assert(low.boost === 0 && low.strain === 0, 'ниже порога скорости распердоливание не включается');

// Ритмичная раскачка влево↔вправо у лимита растит boost.
let rocked = blankOverdriveState();
rocked = advance(rocked, 0.22, { steer: -0.5 });
rocked = advance(rocked, 0.22, { steer: 0.5 });
assert(rocked.boost > 0.1, 'ритмичная раскачка рулём включает распердоливание');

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

// Свитспот (SWEET_MIN..SWEET_MAX): нет разноса, бонус к очкам и замедленный спад.
const sweetState = advance({ ...rocked, boost: 0.68, strain: 0, sincePumpS: 0 }, 0.3, { speed: 175 });
assert(sweetState.inSweet && sweetState.strain === 0, 'в свитспоте inSweet = true и нулевой разнос');
const sweetRates = overdriveResourceRates(sweetState, false);
const belowSweetRates = overdriveResourceRates({ boost: 0.5, strain: 0, inSweet: false }, false);
assert(sweetRates.scoreMult > belowSweetRates.scoreMult + 0.2, 'свитспот даёт ощутимый бонус множителя очков');
const decaySweet = advance({ ...rocked, boost: 0.72, strain: 0, sincePumpS: 2 }, 1.5, { speed: 175 }).boost;
const decayLow = advance({ ...rocked, boost: 0.45, strain: 0, sincePumpS: 2 }, 1.5, { speed: 175 }).boost;
assert(0.72 - decaySweet < 0.45 - decayLow, 'внутри свитспота буст спадает медленнее');

// Ресурсы тратятся ощутимо сильнее при перекруте.
const normalRates = overdriveResourceRates(blankOverdriveState(), false);
const peakRates = overdriveResourceRates({ boost: 1, strain: 0.8 }, false);
assert(normalRates.fuel === 1 && normalRates.oil === 1 && normalRates.plugs === 1, 'без перекрута расход штатный');
assert(
  peakRates.fuel >= 3 && peakRates.oil > 4.5 && peakRates.plugs > 5.5 && peakRates.scoreMult >= 1.5,
  'на полном распердоле растут расход топлива, масла, свечей и множитель очков'
);

// Ритмичными качками можно уверенно упереться в максимум (1.0) и удерживать его без отсечки.
let maxed = rocked;
for (let i = 0; i < 36; i++) {
  maxed = advance(maxed, 0.24, {
    speed: 185,
    maxSpeed: 150,
    steer: i % 2 === 0 ? -0.6 : 0.6,
  });
}
assert(maxed.boost >= OVERDRIVE.MAX_HOLD_FRAC && maxed.atMax, 'ритмичной раскачкой можно упереться в максимум');
assert(maxed.maxHoldS > 4, `долгое удержание максимума копит maxHoldS (${maxed.maxHoldS.toFixed(1)} с)`);
assert(maxed.strain > 0.6, 'на максимуме ощущается разнос (strain)');

// На разносе появляется ненулевое биение руля (shimmy).
let sawShimmy = false;
let probe = maxed;
for (let i = 0; i < 20; i++) {
  probe = stepOverdrive(probe, {
    dt: DT,
    speed: 185,
    maxSpeed: 150,
    steer: 0,
    manualGas: false,
    driveGas: true,
    brake: false,
    airborne: false,
    headwindMs: 0,
    draft: 0,
    enabled: true,
  });
  if (Math.abs(probe.shimmy) > 0.05) sawShimmy = true;
}
assert(sawShimmy, 'при разносе появляется биение руля (shimmy)');

// Торможение быстро сбрасывает буст, убирает разнос и обнуляет таймер удержания максимума.
const braked = advance(maxed, 0.5, { brake: true, driveGas: false });
assert(braked.boost < 0.2 && !braked.atMax && braked.maxHoldS === 0, 'тормоз сбрасывает распердол и таймер максимума');

// Ветер: встречный съедает буст быстрее, фура впереди его бережёт.
const held = (wind: { headwindMs?: number; draft?: number }): number =>
  advance({ ...rocked, boost: 0.8, strain: 0.4, sincePumpS: 2 }, 3, { speed: 180, ...wind }).boost;
assert(held({ headwindMs: 8 }) < held({}) - 0.03, 'встречный ветер быстрее гасит распердол');
assert(held({ headwindMs: -8 }) > held({}) + 0.03, 'попутный ветер помогает держать распердол');
assert(held({ draft: 0.8 }) > held({}) + 0.03, 'за фурой распердол держится дольше');

assert(OVERDRIVE.MAX_BONUS_FRAC === 0.3, 'бонус лимита скорости +30%');

log('overdrive ok');

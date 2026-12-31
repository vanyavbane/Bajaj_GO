/** Проверки механики распердоливания («пихание мотика»): резонанс качелей, внатяг, рельеф, разнос и расход. */
import { assert, log } from '../check.ts';
import { stepSpeed } from './bike.ts';
import { TWO_WHEEL_PROFILE } from './chassis.ts';
import {
  blankOverdriveState,
  OVERDRIVE,
  type OverdriveState,
  overdriveCycleS,
  overdriveResourceRates,
  stepOverdrive,
} from './overdrive.ts';
import { impulsePump, initialSuspensionState } from './suspension.ts';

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
      pumpPress: false,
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

/** Один чёткий импульс кнопкой пихания (Shift / стик вверх). */
function tapPump(state: OverdriveState, opts: Partial<Parameters<typeof stepOverdrive>[1]> = {}): OverdriveState {
  let s = stepOverdrive(state, {
    dt: DT,
    speed: 145,
    maxSpeed: 150,
    steer: 0,
    manualGas: false,
    driveGas: true,
    pumpPress: true,
    brake: false,
    airborne: false,
    headwindMs: 0,
    draft: 0,
    enabled: true,
    ...opts,
  });
  s = stepOverdrive(s, {
    dt: DT,
    speed: 145,
    maxSpeed: 150,
    steer: 0,
    manualGas: false,
    driveGas: true,
    pumpPress: false,
    brake: false,
    airborne: false,
    headwindMs: 0,
    draft: 0,
    enabled: true,
    ...opts,
  });
  return s;
}

// Ниже PULL_FRAC (25%) пихание не срабатывает.
const crawl = tapPump(blankOverdriveState(), { speed: 20, maxSpeed: 150 });
assert(crawl.boost === 0 && crawl.surge === 0 && crawl.rock === 0, 'ниже 25% скорости пихание не включается');

// Внатяг (25–84%): пихание даёт физический толчок (rock, surge, tuck) и ускоряет разгон, но не пробивает потолок.
const pull = tapPump(blankOverdriveState(), { speed: 80, maxSpeed: 150 });
assert(
  pull.boost === 0 && pull.surge > 0.4 && pull.rock > 0.5 && pull.tuck > 0,
  'пихание внатяг даёт импульс ускорения, толчок и пригибание к баку'
);
const baseAccel = stepSpeed(80, 0.35, {
  gas: true,
  brake: false,
  maxSpeed: 150,
  accel: 32,
  brakeDecel: 60,
  profile: TWO_WHEEL_PROFILE,
  overdriveSurge: 0,
}).speed;
const pumpedAccel = stepSpeed(80, 0.35, {
  gas: true,
  brake: false,
  maxSpeed: 150,
  accel: 32,
  brakeDecel: 60,
  profile: TWO_WHEEL_PROFILE,
  overdriveSurge: pull.surge,
}).speed;
assert(pumpedAccel > baseAccel + 0.5, 'пинок качка заметно помогает разгону внатяг');

// Ритмичная раскачка рулём влево↔вправо у лимита по-прежнему включает распердол.
let rocked = blankOverdriveState();
rocked = advance(rocked, 0.35, { steer: -0.5 });
rocked = advance(rocked, 0.35, { steer: 0.5 });
assert(rocked.boost > 0.04, 'ритмичная раскачка рулём включает распердоливание');

// Попадание в такт качелей копит резонанс и серию, а спам быстрее RHYTHM_MIN_S даёт misfire.
let res = tapPump(blankOverdriveState());
res = advance(res, overdriveCycleS(res.boost));
res = tapPump(res);
assert(res.resonance > 0.25 && res.streak >= 1, 'попадание в такт маятника копит резонанс и серию');
const spammed = stepOverdrive(res, {
  dt: DT,
  speed: 145,
  maxSpeed: 150,
  steer: 0,
  manualGas: false,
  driveGas: true,
  pumpPress: true,
  brake: false,
  airborne: false,
  headwindMs: 0,
  draft: 0,
  enabled: true,
});
assert(
  spammed.pumpKind === 'misfire' && spammed.resonance < res.resonance && spammed.streak === 0,
  'спам быстрее окна ритма даёт misfire и сбивает резонанс'
);

// Памп-трек по рельефу / на посадке («Продавил!») усиливает качок.
const flatPump = tapPump(blankOverdriveState());
const downhillPump = tapPump(blankOverdriveState(), { grade: -0.06 });
const landedPump = tapPump(blankOverdriveState(), { justLanded: true });
assert(
  downhillPump.boost > flatPump.boost * 1.3 && landedPump.boost > flatPump.boost * 1.3,
  'качок на спуске и после приземления даёт усиленный прирост буста'
);
const landedFrame = stepOverdrive(blankOverdriveState(), {
  dt: DT,
  speed: 145,
  maxSpeed: 150,
  steer: 0,
  manualGas: false,
  driveGas: true,
  pumpPress: true,
  brake: false,
  airborne: false,
  headwindMs: 0,
  draft: 0,
  justLanded: true,
  enabled: true,
});
assert(landedFrame.pumpKind === 'terrain', 'качок на посадке/спуске помечается как terrain');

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

// Плавный рост награды: максимум с резонансом платит больше умеренного буста (до ×2.30).
const normalRates = overdriveResourceRates(blankOverdriveState(), false);
const midRates = overdriveResourceRates({ boost: 0.7, strain: 0.49, resonance: 0.5 }, false);
const peakRates = overdriveResourceRates({ boost: 1, strain: 1, resonance: 1 }, false);
assert(normalRates.fuel === 1 && normalRates.oil === 1 && normalRates.plugs === 1, 'без перекрута расход штатный');
assert(
  peakRates.scoreMult > midRates.scoreMult + 0.4 && peakRates.scoreMult >= 2.29,
  'полный распердол с резонансом даёт максимальный множитель очков'
);
assert(
  peakRates.fuel >= 3 && peakRates.oil > 4.5 && peakRates.plugs > 5.5,
  'на полном распердоле растут расход топлива, масла и свечей'
);

// До максимума нужно дольше добираться: за 5 качков буст ещё не на максимуме, а за ~18–26 качков уверенно упирается в 100%.
let climbing = blankOverdriveState();
for (let i = 0; i < 5; i++) {
  climbing = tapPump(climbing, { speed: 155, maxSpeed: 150 });
  climbing = advance(climbing, overdriveCycleS(climbing.boost), { speed: 155, maxSpeed: 150 });
}
assert(
  climbing.boost > 0.25 && climbing.boost < 0.65 && !climbing.atMax,
  `за 5 качков буст набирается постепенно, без мгновенного максимума (${climbing.boost.toFixed(2)})`
);

let maxed = climbing;
for (let i = 0; i < 24; i++) {
  maxed = tapPump(maxed, { speed: 185, maxSpeed: 150 });
  maxed = advance(maxed, overdriveCycleS(maxed.boost), { speed: 185, maxSpeed: 150 });
}
assert(
  maxed.boost >= OVERDRIVE.MAX_HOLD_FRAC && maxed.atMax,
  'ритмичными качками можно уверенно добраться до максимума'
);
assert(maxed.maxHoldS > 2, `долгое удержание максимума копит maxHoldS (${maxed.maxHoldS.toFixed(1)} с)`);
assert(maxed.strain > 0.6, 'на максимуме ощущается живая нагруженность байка');
assert(maxed.tuck > 0.7, 'на высоком распердоле гонщик пригнут к баку (tuck)');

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

// Торможение быстро сбрасывает буст, распрямляет посадку и обнуляет таймер максимума.
const braked = advance(maxed, 0.5, { brake: true, driveGas: false });
assert(braked.boost < 0.2 && !braked.atMax && braked.maxHoldS === 0, 'тормоз сбрасывает распердол и таймер максимума');
assert(braked.tuck < maxed.tuck * 0.5, 'при торможении гонщик распрямляется с бака');

// Ветер: встречный съедает буст быстрее, фура впереди его бережёт.
const held = (wind: { headwindMs?: number; draft?: number }): number =>
  advance({ ...rocked, boost: 0.8, strain: 0.4, sincePumpS: 2 }, 3, { speed: 180, ...wind }).boost;
assert(held({ headwindMs: 8 }) < held({}) - 0.03, 'встречный ветер быстрее гасит распердол');
assert(held({ headwindMs: -8 }) > held({}) + 0.03, 'попутный ветер помогает держать распердол');
assert(held({ draft: 0.8 }) > held({}) + 0.03, 'за фурой распердол держится дольше');

// Импульс подвески от пихания сжимает вилку и задаёт клевок.
const susp = impulsePump(initialSuspensionState(), 1);
assert(susp.heaveVel < -0.3 && susp.pitchVel < -0.4 && susp.frontComp > 0.25, 'пихание сжимает подвеску и клюёт носом');

assert(OVERDRIVE.MAX_BONUS_FRAC === 0.3, 'бонус лимита скорости +30%');

log('overdrive ok');

import { assert, log } from '../check.ts';
import { seedRun } from '../random.ts';
/** Проверки водителя: одно решение за встречу, шансы, дверь. */
import { createDriverState, decideDriverAction, DRIVER_PARAMS, type DriverMeeting, stepDriverDoor } from './driver.ts';

const { actMinM, actMaxM, trashChance, kettlebellChance, doorHoldS } = DRIVER_PARAMS;
const decide = (meeting: DriverMeeting, roll: number) => {
  const state = createDriverState(-0.4);
  return { state, action: decideDriverAction(state, meeting, () => roll) };
};

/* ---------- Решение: только на видимом расстоянии и один раз ---------- */
const state = createDriverState(-0.4);
let calls = 0;
const counting = () => {
  calls += 1;
  return 0.999;
};
for (const aheadM of [actMinM - 1, actMaxM + 1, Number.NaN])
  decideDriverAction(state, { oncoming: true, aheadM }, counting);
assert(calls === 0 && !state.decided, 'слишком близко и слишком далеко попытка не тратится');
for (let i = 0; i < 60; i++) decideDriverAction(state, { oncoming: true, aheadM: 45 }, counting);
assert(calls === 1 && state.decided, 'за встречу один бросок, сколько бы ни было кадров');

/* ---------- Что бросают ---------- */
const same = { oncoming: false, aheadM: 40 };
const facing = { oncoming: true, aheadM: 40 };
assert(decide(same, 0).action === 'trash', 'попутный бросает мусор, но никогда не гирю');
assert(decide(same, trashChance).action === 'none', 'попутный: на границе шанса ничего');
assert(decide(facing, 0).action === 'kettlebell', 'встречный изредка бросает гирю');
assert(decide(facing, kettlebellChance).action === 'trash', 'встречный: выше шанса гири — мусор');
assert(decide(facing, kettlebellChance + trashChance).action === 'none', 'встречный: выше обоих шансов ничего');
assert(
  decide({ ...same, crazy: true }, trashChance + 0.02).action === 'trash',
  'неадекватный водитель кидает мусор чаще обычного'
);
assert(
  decide({ ...facing, crazy: true }, kettlebellChance * 1.5).action === 'kettlebell',
  'неадекватный встречный кидает гирю чаще обычного'
);

/* ---------- Дверь настежь: попутная, издалека, в пробке чаще ---------- */
const far = { oncoming: false, aheadM: 80 };
const opened = decide({ ...far, doorSpeedKmh: 60 }, 0.08);
assert(opened.action === 'door' && opened.state.doorHold === doorHoldS, 'дверь держится до байка');
assert(decide({ ...far, doorSpeedKmh: 60 }, 0.3).action === 'none', 'на ходу дверь открывают редко');
assert(decide({ ...far, doorSpeedKmh: 5 }, 0.3).action === 'door', 'в пробке — чаще');
assert(decide({ ...far, aheadM: 30, doorSpeedKmh: 5 }, 0.08).action === 'none', 'перед носом дверь не открывают');
assert(decide(far, 0.08).action === 'none', 'у машины без двери открывать нечего');
assert(decide({ ...far, oncoming: true, doorSpeedKmh: 5 }, 0.08).action === 'none', 'встречные дверь не открывают');

const door = opened.state;
stepDriverDoor(door, 0.1);
assert(door.doorAngle > 0 && door.doorAngle < 1, 'дверь открывается плавно');
for (let t = 0.1; t < doorHoldS - 0.2; t += 0.1) stepDriverDoor(door, 0.1);
assert(door.doorAngle === 1, 'дверь стоит открытой');
for (let i = 0; i < 10; i++) stepDriverDoor(door, 0.1);
assert(door.doorAngle === 0, 'и закрывается сама');
assert(createDriverState(0.4).doorSide === 1 && createDriverState(0).doorSide === -1, 'дверь со стороны водителя');

/* ---------- Одно зерно — те же решения ---------- */
const sample = (seed: number) => {
  seedRun(seed);
  return Array.from({ length: 200 }, () => decideDriverAction(createDriverState(-0.4), facing)).join();
};
const first = sample(424242);
assert(sample(424242) === first, 'одно зерно заезда — те же поступки водителей');
assert(/trash/.test(first) && /none/.test(first), 'есть и броски, и пропуски');

log('driver ok');

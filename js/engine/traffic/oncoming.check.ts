import { assert, log } from '../check.ts';
/** Проверки реакции встречки: дистанции, один бросок 2%, таймеры и кувырок. */
import {
  beginKnockedTumble,
  beginOncomingManeuver,
  chooseOncomingLane,
  createOncomingState,
  inFlashRange,
  inReactionRange,
  KNOCK_MAX_M,
  KNOCK_MIN_M,
  knockOffset,
  ONCOMING_PARAMS,
  resetOncomingState,
  rollOncoming,
  stepOncomingDown,
  stepOncomingFlash,
  stepOncomingManeuver,
  stepOncomingTumble,
} from './oncoming.ts';

/* ---------- Дистанции ---------- */
assert(!inFlashRange(19) && inFlashRange(20) && inFlashRange(80) && !inFlashRange(81), 'окно моргания 20–80 м');
assert(
  !inReactionRange(29) && inReactionRange(30) && inReactionRange(60) && !inReactionRange(61),
  'окно броска 30–60 м'
);
assert(!inFlashRange(Number.NaN) && !inReactionRange(Infinity), 'нечисловая дистанция не реакция');

/* ---------- Моргание: три вспышки, пауза, сброс ---------- */
const flash = createOncomingState();
const pulses: boolean[] = [];
for (let i = 0; i < 600; i++) pulses.push(stepOncomingFlash(flash, 1 / 60, true));
const starts: number[] = [];
for (let i = 1; i < pulses.length; i++) if (pulses[i] && !pulses[i - 1]) starts.push(i);
assert(
  starts.length >= 9 && starts.length <= 12,
  `за 10 с должно быть около трёх серий по 3 вспышки, получено ${starts.length}`
);
assert(starts[2] - starts[1] > starts[3] - starts[2] + 40, 'между сериями пауза длиннее интервала вспышек');
assert(
  stepOncomingFlash(flash, 1 / 60, false) === false && !flash.flashOn && flash.flashTimer === 0,
  'снятие условия гасит моргание сразу'
);

/* ---------- Шанс 2% один раз на машину ---------- */
const miss = createOncomingState();
assert(rollOncoming(miss, () => 0.5) === false && miss.rolled, 'не выпало — машина едет дальше');
let calls = 0;
const counting = () => {
  calls++;
  return 0;
};
assert(rollOncoming(miss, counting) === false && calls === 0, 'шанс не перебрасывается после неудачи');
const hit = createOncomingState();
assert(rollOncoming(hit, () => 0.01) === true, '2% сработало');
assert(rollOncoming(hit, () => 0) === false, 'повторного срабатывания нет');

/* ---------- Выбор полосы того же направления ---------- */
const lanes = [
  { index: 0, offset: -7, speed: 45, direction: 'against' as const, side: 'left' as const },
  { index: 1, offset: -2, speed: 55, direction: 'against' as const, side: 'left' as const },
  { index: 2, offset: 3, speed: 60, direction: 'with' as const, side: 'right' as const },
];
assert(chooseOncomingLane(lanes, 1, () => true) === 0, 'уход в соседнюю встречную полосу');
assert(chooseOncomingLane(lanes, 1, () => false) === null, 'занято — перестроения нет');
assert(chooseOncomingLane(lanes, 2, () => true) === null, 'попутная машина не участвует');

/* ---------- Конец перестроения: кувырок только на встречке ---------- */
const calm = createOncomingState();
beginOncomingManeuver(calm, 0, -2, -7);
assert(stepOncomingManeuver(calm, 0.1, true, false) === 'none', 'перестроение ещё идёт');
assert(
  stepOncomingManeuver(calm, 0.1, false, false) === 'settle' && calm.phase === 'idle',
  'ушёл со встречки — кувырка нет'
);
assert(stepOncomingManeuver(calm, 0.1, false, true) === 'none', 'завершённый манёвр не повторяется');

const spin = createOncomingState();
beginOncomingManeuver(spin, 0, -2, -7);
let ended = 'none';
for (let i = 0; i < 120 && ended === 'none'; i++) ended = stepOncomingManeuver(spin, 1 / 60, true, true);
assert(ended === 'tumble' && spin.phase === 'tumble', 'страховочный таймер тоже доводит до кувырка');

/* ---------- Кувырок и лежание ---------- */
let maxHeight = 0;
for (let i = 0; i < 200; i++) {
  stepOncomingTumble(spin, 1 / 60);
  maxHeight = Math.max(maxHeight, spin.height);
  if (spin.phase !== 'tumble') break;
}
assert(maxHeight > 1, 'кувырок с подскоком читается визуально');
assert(spin.phase === 'down' && Math.abs(spin.roll) > 1.4 && spin.pitch > 6, 'машина легла на бок после оборота');
assert(!stepOncomingDown(spin, 0.1), 'лежит ещё DOWN_S');
let removed = false;
for (let i = 0; i < 300; i++)
  if (stepOncomingDown(spin, 1 / 60)) {
    removed = true;
    break;
  }
assert(removed, 'после лежания машина уходит в пул');

/* ---------- Сбитая скорой машина: сразу кувырок, обочина и долгое лежание ---------- */
const knocked = createOncomingState();
beginKnockedTumble(knocked, 1, 5);
assert(
  knocked.phase === 'tumble' && knocked.knocked && knocked.tumbleLateral === 5,
  'сбитая машина сразу кувыркается на 5 м вбок'
);
for (let i = 0; i < 400 && knocked.phase === 'tumble'; i++) stepOncomingTumble(knocked, 1 / 60);
assert(knocked.phase === 'down' && Math.abs(knocked.lateral - 5) < 1e-6, 'после кувырка кузов лежит на обочине');
let downSteps = 0;
let knockedGone = false;
while (downSteps < 5000) {
  downSteps += 1;
  if (stepOncomingDown(knocked, 1 / 60)) {
    knockedGone = true;
    break;
  }
}
assert(knockedGone, 'сбитая машина в конце концов уходит в пул');
assert(downSteps > ONCOMING_PARAMS.downS * 60, 'лежит на обочине дольше обычного кувырка');
assert(downSteps <= ONCOMING_PARAMS.knockedDownS * 60 + 2, 'но не остаётся навсегда');

const reused = createOncomingState();
beginOncomingManeuver(reused, 0, -2, -7);
stepOncomingTumble(reused, ONCOMING_PARAMS.tumbleS + 1);
resetOncomingState(reused);
assert(
  reused.phase === 'idle' && reused.roll === 0 && reused.height === 0 && !reused.rolled,
  'сброс чистит позу и шанс'
);
assert(!reused.knocked && reused.tumbleLateral === ONCOMING_PARAMS.tumbleLateral, 'сброс чистит следы удара скорой');

const knockRight = knockOffset(2, 6.5);
assert(knockRight.dir === 1 && knockRight.distanceM === 4.5, 'уносит вправо на обочину');
const knockLeft = knockOffset(2, -8);
assert(knockLeft.dir === -1 && knockLeft.distanceM === KNOCK_MAX_M, 'влево и не дальше предела');
const knockNear = knockOffset(4, 4.5);
assert(knockNear.distanceM === KNOCK_MIN_M, 'минимальный разлёт у самой обочины');

log('oncoming ok');

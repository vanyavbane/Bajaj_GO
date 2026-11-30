/** Проверки пешего варианта: скорость, id и фаза шагов. */
import {
  WALKER_ID,
  WALKER_MAX_SPEED_KMH,
  WALKER_NO_GEAR_TEXT,
  WALKER_POSE_RATE,
  WALKER_STRIDE_METERS,
  footfallSide,
  initialWalkerState,
  isWalkerBike,
  stepWalker,
  walkerPoseTime,
} from './walker.ts';

function assert(cond: boolean, message: string): void {
  if (!cond) throw new Error(message);
}

function near(a: number, b: number, message: string, eps = 1e-9): void {
  assert(Math.abs(a - b) < eps, `${message}: ${a} != ${b}`);
}

assert(WALKER_ID === 'runner', 'стабильный id пешего варианта');
assert(WALKER_MAX_SPEED_KMH === 10, 'пеший вариант ограничен 10 км/ч');
assert(WALKER_NO_GEAR_TEXT === '—', 'передачи не показываются');
assert(isWalkerBike({ id: WALKER_ID }), 'вариант узнаётся по id');
assert(isWalkerBike({ isWalker: true }), 'вариант узнаётся по флагу');
assert(!isWalkerBike({ id: 'ns125' }), 'обычный мотоцикл не пеший');
assert(!isWalkerBike(null), 'отсутствие байка не считается пешим вариантом');

const start = initialWalkerState();
assert(start.phase === 0 && start.footfalls === 0, 'заезд начинается без шагов');

const beforeStep = stepWalker(start, WALKER_STRIDE_METERS * 0.24);
assert(beforeStep.footfalls === 0, 'до касания звука нет');
const first = stepWalker(beforeStep, WALKER_STRIDE_METERS * 0.02);
assert(first.footfalls === 1, 'первый шаг на четверти цикла');
assert(footfallSide(first.footfalls - 1) === 'L', 'первый шаг левой ногой');
const second = stepWalker(first, WALKER_STRIDE_METERS * 0.49);
assert(second.footfalls === 2, 'второй шаг на трёх четвертях цикла');
assert(footfallSide(second.footfalls - 1) === 'R', 'второй шаг правой ногой');
const third = stepWalker(second, WALKER_STRIDE_METERS * 0.5);
assert(third.footfalls === 3, 'шаги чередуются дальше');
assert(footfallSide(third.footfalls - 1) === 'L', 'третий шаг снова левой');

const longRun = stepWalker(initialWalkerState(), WALKER_STRIDE_METERS * 10.25);
assert(longRun.footfalls === 21, 'длинный прогон даёт 21 касание');
near(longRun.phase, 10.25, 'фаза равна пройденным циклам');
assert(stepWalker(longRun, -50).footfalls === longRun.footfalls, 'отрицательный шаг не отматывает звук');

const quarterPose = walkerPoseTime(0.25);
near(Math.sin(quarterPose * 5.2), 1, 'первое касание совпадает с максимумом шага');
near(WALKER_POSE_RATE * 5.2, Math.PI * 2, 'цикл совпадает с анимацией бега');

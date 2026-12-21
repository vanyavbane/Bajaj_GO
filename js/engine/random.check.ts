/** Проверки случайности: тот же seed — та же последовательность заезда. */
import { assert } from './check.ts';
import { currentRunSeed, makeRandom, runRandom, seedRun } from './random.ts';

const a = makeRandom(42);
const b = makeRandom(42);
for (let i = 0; i < 1000; i++) assert(a() === b(), 'makeRandom: одно зерно — одна последовательность');

const c = makeRandom(43);
let differs = false;
const d = makeRandom(42);
for (let i = 0; i < 10; i++) if (c() !== d()) differs = true;
assert(differs, 'makeRandom: разные зёрна — разные последовательности');

let sum = 0;
const e = makeRandom(7);
for (let i = 0; i < 10000; i++) {
  const v = e();
  assert(v >= 0 && v < 1, 'makeRandom: значения в [0, 1)');
  sum += v;
}
assert(Math.abs(sum / 10000 - 0.5) < 0.02, 'makeRandom: среднее около 0.5');

seedRun(123);
const first = [runRandom(), runRandom(), runRandom()];
seedRun(123);
const second = [runRandom(), runRandom(), runRandom()];
assert(
  first.every((v, i) => v === second[i]),
  'seedRun: заезд повторяется по зерну'
);
assert(currentRunSeed() === 123, 'currentRunSeed: зерно сохраняется');

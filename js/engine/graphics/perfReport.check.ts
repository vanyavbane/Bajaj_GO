import { assert, assertNear } from '../check.ts';
/** Проверки замера на устройстве: сводка кадров и вывод. */
import { diagnose, type Gain, type PartId, pairedGain, steadyAverage, summarize } from './perfReport.ts';

const s = summarize([16, 16, 16, 16, 60]);
assertNear(s.fps, 1000 / 24.8, 'кадры в секунду — по среднему интервалу', 1e-6);
assert(s.p50 === 16 && s.worst === 60 && s.over34 === 1 && s.over50 === 1, 'долгий кадр посчитан');
assert(summarize([]).fps === 0, 'пустой замер не делит на ноль');
assertNear(steadyAverage([10, 10, 10, 10, 10, 10, 10, 10, 10, 500]), 10, 'один фриз не меняет среднее');

// Дорога стала тяжелее по пути, но отключение ничего не дало: экономии нет.
assert(
  !pairedGain('shadows', [
    [10, 10.1],
    [14, 13.9],
    [18, 18.1],
    [22, 21.9],
  ]).sure,
  'разная дорога — не экономия'
);
const real = pairedGain('pixels', [
  [20, 10],
  [24, 13],
  [22, 12],
  [26, 15],
]);
assert(real.sure && real.part > 0.4 && real.part < 0.5, 'настоящая экономия видна');
assert(!pairedGain('traffic', [[20, 10]]).sure, 'одной пары мало');

const gain = (id: PartId, part: number): Gain => ({ id, ms: part * 40, part, sure: part >= 0.05 });
const text = (full: number, gains: Gain[], cpu = 5, interval = full) => {
  const summary = summarize(Array.from({ length: 50 }, () => interval));
  const v = diagnose({ base: { ...summary, cpu, full, calls: 400 }, gains });
  return [v.title, ...v.lines].join(' ');
};

assert(text(40, [gain('pixels', 0.55), gain('traffic', 0.1)]).includes('много пикселей'), 'пиксели — видеочип');
assert(
  text(40, [gain('traffic', 0.1), gain('pixels', 0.55)]).includes('разрешение картинки, 55%'),
  'назван главный расход'
);
assert(text(40, [gain('pixels', 0.02), gain('traffic', 0.3)]).includes('не её разрешение'), 'дело не в пикселях');
assert(text(40, [gain('traffic', 0.5)], 35).includes('процессор'), 'дорогой процессор назван');
assert(text(10, [], 5, 16.7).includes('плавно'), 'плавная игра не ругается');
assert(text(9, [], 5, 33.3).includes('энергосбережения'), 'потолок 30 кадров отличим от тормозов');
assert(text(30, [gain('shadows', 0.02)]).includes('Ни одно'), 'разброс не выдаётся за причину');

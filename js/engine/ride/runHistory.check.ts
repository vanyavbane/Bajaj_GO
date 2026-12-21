import { assert } from '../check.ts';
import { createHistory, finishHistory, recordHistory } from './runHistory.ts';

const history = createHistory();
const now = { distanceKm: 0, jumps: 0, combos: 0, chirks: 0 };
for (let i = 0; i < 60 * 600; i++) {
  now.distanceKm += 0.001;
  if (i % 3000 === 0) now.jumps++;
  recordHistory(history, 1 / 60, now);
}
assert(Math.abs(history.time - 600) < 0.01, 'время заезда — сумма шагов');
assert(history.points.length <= 64 && history.points.length > 30, `точек в меру: ${history.points.length}`);
assert(
  Math.abs((history.points.length - 1) * history.stepS - 600) <= history.stepS,
  'точки после прореживания покрывают весь заезд'
);
const done = finishHistory(history, now);
assert(
  done.every((p, i) => i === 0 || p.distanceKm >= done[i - 1].distanceKm),
  'накопление не убывает'
);
assert(done[0].distanceKm === 0 && done.at(-1)?.jumps === 12, 'от нуля до итога заезда');
const half = done[Math.floor((history.points.length - 1) / 2)];
assert(Math.abs(half.distanceKm - now.distanceKm / 2) < 1, 'середина графика — середина заезда');

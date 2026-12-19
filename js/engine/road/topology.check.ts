/**
 * Проверки декларативного графа дорог RoadTopology + ForkNode:
 * - цепочка из нескольких разнотипных развилок (Y-развилка → левый 45° и правый 90°);
 * - непрерывность мировой позиции при проезде через стыки segment → fork → segment;
 * - корректный выбор ветки по поперечной координате lat.
 */

import { assert } from '../check.ts';
import { BRANCH_PRESETS } from './branch.ts';
import { straight } from './path.ts';
import { RoadTopology } from './topology.ts';

const topo = new RoadTopology();
const startSeg = topo.addSegment({
  start: { x: 0, z: 0, heading: 0 },
  pieces: [straight(200)],
  lanes: 4,
  biome: 0,
});

// Первая развилка — симметричная Y-развилка.
const y1 = topo.attachFork(startSeg.id, BRANCH_PRESETS.yFork, {
  leftBiome: 1,
  rightBiome: 2,
});

// На левой ветке Y-развилки вешаем левый 45° съезд, на правой — правый 90° съезд.
const leftExit = topo.attachFork(y1.left.id, BRANCH_PRESETS.leftExit45, {
  leftBiome: 3,
  rightBiome: 1,
});
const rightExit = topo.attachFork(y1.right.id, BRANCH_PRESETS.rightExit90, {
  leftBiome: 2,
  rightBiome: 4,
});

assert(topo.forks().length === 3, `ожидалось 3 развилки, получено ${topo.forks().length}`);
assert(topo.segments().length === 7, `ожидалось 7 сегментов, получено ${topo.segments().length}`);
assert(leftExit.left.biome === 3, 'биом левой ветки должен сохраниться');
assert(rightExit.right.biome === 4, 'биом правой ветки должен сохраниться');

// Проверка сварной непрерывности мировой позиции на стыке segment → fork и fork → branch.
for (const side of ['left', 'right'] as const) {
  const targetLat = side === 'left' ? -5.0 : 5.0;
  const ride = { nodeId: startSeg.id, s: 0, lat: targetLat };

  // Подъезжаем вплотную к концу стартового сегмента.
  const preFork = topo.advance(ride, 199.999);
  const pBeforeFork = topo.poseOf(preFork.ride);
  const atFork = topo.advance(preFork.ride, 0.002);
  const pAfterFork = topo.poseOf(atFork.ride);
  assert(atFork.transitions.length === 1, 'должен произойти переход в ForkNode');
  assert(atFork.ride.nodeId === y1.forkNode.id, 'должны оказаться в y1.forkNode');
  const d1 = Math.hypot(pAfterFork.x - pBeforeFork.x, pAfterFork.z - pBeforeFork.z);
  assert(d1 < 0.01, `разрыв позиции на входе в ForkNode: ${d1}`);

  // Проезжаем ForkNode до самого конца и переходим на ветку.
  const splitLen = y1.forkNode.fork.spec.splitLengthM;
  const preExit = topo.advance(atFork.ride, splitLen - atFork.ride.s - 0.001);
  const pBeforeExit = topo.poseOf(preExit.ride);
  const afterExit = topo.advance(preExit.ride, 0.002);
  const pAfterExit = topo.poseOf(afterExit.ride);

  assert(afterExit.transitions.length === 1, 'должен произойти переход из ForkNode в ветку');
  assert(afterExit.transitions[0]?.branch === side, `ожидалась ветка ${side}`);
  const expectedSegId = side === 'left' ? y1.left.id : y1.right.id;
  assert(afterExit.ride.nodeId === expectedSegId, `неверный сегмент после развилки: ${afterExit.ride.nodeId}`);

  const d2 = Math.hypot(pAfterExit.x - pBeforeExit.x, pAfterExit.z - pBeforeExit.z);
  assert(d2 < 0.05, `разрыв позиции на выходе из ForkNode (${side}): ${d2}`);
}

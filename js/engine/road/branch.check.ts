import { assert } from '../check.ts';
import { BRANCH_PRESETS, ForkNode } from './branch.ts';

const origin = { x: 0, z: 0, heading: 0 };

for (const [name, spec] of Object.entries(BRANCH_PRESETS)) {
  const node = new ForkNode(origin, spec);

  // 1. В начале узла ветки слиты (goreGapM === 0).
  const start = node.slice(0);
  assert(start.goreGapM === 0 && start.merged, `${name}: на входе зазора нет`);

  // 2. Зазор растёт монотонно от 0 до goreWidthM.
  let prevGap = 0;
  for (let u = 0; u <= spec.splitLengthM; u += 5) {
    const sl = node.slice(u);
    assert(sl.goreGapM >= prevGap - 1e-6, `${name}: зазор не убывает при u=${u}`);
    assert(sl.leftLatR >= sl.leftLatL - 1e-6, `${name}: левая ветка не вывернута`);
    assert(sl.rightLatR >= sl.rightLatL - 1e-6, `${name}: правая ветка не вывернута`);
    prevGap = sl.goreGapM;
  }
  const end = node.slice(spec.splitLengthM);
  assert(Math.abs(end.goreGapM - spec.goreWidthM) < 1e-6, `${name}: конечный зазор равен goreWidthM`);

  // 3. Сварной стык: центры выходных веток совпадают с последним срезом узла до микрона.
  const lMidX = (end.leftL.x + end.leftR.x) * 0.5;
  const lMidZ = (end.leftL.z + end.leftR.z) * 0.5;
  const lPose0 = node.leftBranch.path.pose(0);
  assert(Math.hypot(lMidX - lPose0.x, lMidZ - lPose0.z) < 1e-6, `${name}: левая ветка сварена без щели`);

  const rMidX = (end.rightL.x + end.rightR.x) * 0.5;
  const rMidZ = (end.rightL.z + end.rightR.z) * 0.5;
  const rPose0 = node.rightBranch.path.pose(0);
  assert(Math.hypot(rMidX - rPose0.x, rMidZ - rPose0.z) < 1e-6, `${name}: правая ветка сварена без щели`);

  // 4. Выходные ветки расходятся и не пересекаются через 120 м.
  const lp = node.branchPose('left', 120);
  const rp = node.branchPose('right', 120);
  const sep = Math.hypot(lp.x - rp.x, lp.z - rp.z);
  assert(sep > spec.goreWidthM + 10, `${name}: ветки разошлись через 120 м (sep=${sep.toFixed(1)} м)`);

  // 5. Выбор ветки по lat согласован с серединой островка.
  assert(node.chooseBranch(end.leftLatL + 1) === 'left', `${name}: левый край → left`);
  assert(node.chooseBranch(end.rightLatR - 1) === 'right', `${name}: правый край → right`);
}

// 6. Симметричная Y-развилка действительно симметрична по X.
const yNode = new ForkNode(origin, BRANCH_PRESETS.yFork);
const yEnd = yNode.slice(BRANCH_PRESETS.yFork.splitLengthM);
assert(Math.abs(yEnd.goreMidLat) < 1e-6, 'Y-развилка: островок строго по центру');
assert(Math.abs(yEnd.leftLatL + yEnd.rightLatR) < 1e-6, 'Y-развилка: внешние кромки симметричны');

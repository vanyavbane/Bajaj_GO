import { assert } from '../check.ts';
import { Path, bend, headingDelta, sidestep, straight } from './path.ts';
import { INTERCHANGE, divergeGap, hump, layInterchange, rampBlend, rampLaneOpen } from './interchange.ts';

/* ---------- Path ---------- */

const line = Path.build({ x: 0, z: 0, heading: 0 }, [straight(100)]);
assert(Math.abs(line.length - 100) < 1e-9, 'длина прямой — сумма кусков');
const end = line.pose(100);
assert(Math.abs(end.x) < 1e-9 && Math.abs(end.z + 100) < 1e-9, 'курс 0 идёт вдоль −Z');
const right = line.embed(50, 3);
assert(Math.abs(right.x - 3) < 1e-9, 'смещение вправо на курсе 0 — это +X');

const arc = Path.build({ x: 0, z: 0, heading: 0 }, [bend(Math.PI / 2, 230)]);
const arcEnd = arc.pose(arc.length);
assert(Math.abs(headingDelta(0, arcEnd.heading) - Math.PI / 2) < 1e-3, 'поворот на 90° кончается курсом +X');
assert(arcEnd.fx > 0.999, 'после поворота направо путь идёт по +X');
assert(
  Math.abs(arc.pose(0).curvature) < 0.002 && Math.abs(arcEnd.curvature) < 0.002,
  'поворот начинается и кончается без рывка руля'
);
const peak = arc.pose(arc.length / 2).curvature;
assert(peak > 0.009 && peak < 0.012, 'пик кривизны 1.5 · (π/2) / длина');

for (let s = 5; s < arc.length; s += 17) {
  for (const lat of [-6, 0, 4.2]) {
    const p = arc.embed(s, lat);
    const hit = arc.project(p.x, p.z);
    assert(
      Math.abs(hit.s - s) < 0.05 && Math.abs(hit.lat - lat) < 0.05,
      `project(embed(${s}, ${lat})) возвращает ту же точку`
    );
  }
}

for (let s = 3; s < arc.length; s += 23) {
  for (const lat of [-12, 0, 7.5]) {
    const p = arc.embed(s, lat);
    const full = arc.project(p.x, p.z);
    const fast = arc.nearest(p.x, p.z, 20);
    assert(
      fast != null && Math.abs(fast.s - full.s) < 1e-6 && Math.abs(fast.lat - full.lat) < 1e-6,
      `nearest по сетке совпадает с project на s=${s}, lat=${lat}`
    );
  }
}
assert(arc.nearest(5000, 5000, 30) == null, 'дальняя точка: nearest пуст');

const step = Path.build({ x: 0, z: 0, heading: 0 }, [sidestep(6, 90)]);
const stepEnd = step.pose(step.length);
assert(Math.abs(stepEnd.x - 6) < 0.05, 'перестроение сдвигает ось на заданные метры');
assert(Math.abs(stepEnd.heading) < 1e-6, 'после перестроения курс прежний');

assert(
  hump(0, 100, 7) === 7 && hump(100, 100, 7) === 0 && hump(-150, 100, 7) === 0,
  'горб: вершина в центре, ноль на краях'
);

/* ---------- Развязка ---------- */

// A — МКАД: 8 полос по 4.3. B — город: 4 полосы по 4.75, две встречные слева.
const aRightEdge = 4 * 4.3;
const bRightEdge = 2 * 4.75;
const bRightLane = 1.5 * 4.75;

for (const heading of [0, 0.4, -0.7, 2.1]) {
  const ix = layInterchange({
    origin: { x: 120, z: -3000, heading },
    aRightEdge,
    bRightEdge,
    bRightLane,
    rampWidth: 4.75,
  });
  const tag = `курс ${heading}`;

  const rampEnd = ix.ramp.pose(ix.ramp.length);
  const turned = headingDelta(heading, rampEnd.heading);
  assert(Math.abs(turned - Math.PI / 2) < (3 * Math.PI) / 180, `${tag}: съезд поворачивает направо на 90° ± 3°`);

  // Конец R лежит на крайней правой попутной полосе B, курс совпадает.
  const onB = ix.b.project(rampEnd.x, rampEnd.z);
  assert(Math.abs(onB.lat - bRightLane) < 0.05, `${tag}: R приходит в правую попутную B (${onB.lat.toFixed(3)})`);
  const bPose = ix.b.pose(onB.s);
  assert(
    Math.abs(headingDelta(bPose.heading, rampEnd.heading)) < (0.5 * Math.PI) / 180,
    `${tag}: курс R совпадает с B`
  );
  assert(Math.abs(onB.s - ix.bMergeS) < 0.5, `${tag}: слияние на bMergeS`);

  // Разгонная полоса идёт вдоль правой кромки B, не заезжая на неё.
  const accelS = ix.rampMergeS - ix.shape.accel;
  for (let s = accelS; s <= ix.rampMergeS; s += 10) {
    const p = ix.ramp.pose(s);
    const hit = ix.b.project(p.x, p.z);
    assert(Math.abs(hit.lat - (bRightEdge + 4.75 / 2)) < 0.05, `${tag}: разгонная у кромки B на s=${s}`);
  }

  // R не трогает встречку B и не залезает на A после клина.
  for (let s = 0; s <= ix.ramp.length; s += 4) {
    const p = ix.ramp.pose(s);
    const onA = ix.a.project(p.x, p.z);
    if (onA.s > 0 && onA.s < ix.a.length - 1 && onA.dist < 200) {
      assert(onA.lat >= aRightEdge + 4.75 / 2 - 0.05, `${tag}: R справа от A на s=${s}`);
    }
    const nearB = ix.b.project(p.x, p.z);
    if (nearB.dist < bRightEdge + 30) {
      assert(nearB.lat > 0, `${tag}: R подходит к B со стороны попутных на s=${s}`);
    }
  }

  // Отход зеркален въезду: полоса торможения прилегает к A, потом плавный отвод.
  for (let s = 0; s <= ix.rampPeelS; s += 5) {
    const p = ix.ramp.pose(s);
    const onA = ix.a.project(p.x, p.z);
    assert(Math.abs(onA.lat - (aRightEdge + 4.75 / 2)) < 0.05, `${tag}: полоса торможения вдоль кромки A на s=${s}`);
    assert(Math.abs(onA.s - s) < 0.05, `${tag}: до отвода s на A и на R совпадают`);
  }
  assert(
    rampLaneOpen(ix, 0) === 0 && rampLaneOpen(ix, ix.shape.taper) === 1,
    `${tag}: полоса торможения растёт из нуля за клин`
  );
  assert(divergeGap(ix, ix.rampPeelS) === 0, `${tag}: до отвода зазора нет`);
  assert(
    Math.abs(divergeGap(ix, ix.rampGoreS) - ix.shape.goreGap) < 1e-3,
    `${tag}: асфальт клина кончается на goreGap`
  );
  {
    const p = ix.ramp.pose(ix.rampGoreS);
    const onA = ix.a.project(p.x, p.z);
    const gap = onA.lat - 4.75 / 2 - aRightEdge;
    assert(Math.abs(gap - ix.shape.goreGap) < 0.1, `${tag}: зазор в мире совпадает с divergeGap (${gap.toFixed(3)})`);
  }

  // Пересечение: оси A и B сходятся в одной точке, A там на горбе.
  const ac = ix.a.pose(ix.aCrossS);
  const bc = ix.b.pose(ix.bCrossS);
  assert(Math.hypot(ac.x - bc.x, ac.z - bc.z) < 0.05, `${tag}: aCrossS и bCrossS — одна точка`);
  assert(ac.y - bc.y >= 5.5, `${tag}: под мостом A есть 5.5 м`);
  assert(ix.a.y(ix.aGoreS) < 0.05, `${tag}: у клина A ещё на земле, R не отрывается ступенькой`);
  assert(ix.aCrossS > ix.aGoreS + 100, `${tag}: мост дальше клина`);

  // Уклон горба не круче 8%.
  let grade = 0;
  for (let s = 0; s < ix.a.length; s += 2) grade = Math.max(grade, Math.abs(ix.a.y(s + 1) - ix.a.y(s)));
  assert(grade < 0.08, `${tag}: уклон горба ${grade.toFixed(3)}`);

  // B видно слева от моста.
  assert(ix.bCrossS >= INTERCHANGE.bLead - 1e-6, `${tag}: у B есть подход слева`);

  assert(rampBlend(ix, 0) === 0 && rampBlend(ix, ix.rampMergeS) === 1, `${tag}: смесь биомов 0 у клина, 1 у слияния`);
}

(globalThis as { console?: { log: (message: string) => void } }).console?.log('interchange ok');

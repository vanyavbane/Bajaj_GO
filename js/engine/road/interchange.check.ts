import { assert, log } from '../check.ts';
import { makeRandom } from '../random.ts';
import { Path, bend, headingDelta, sidestep, straight } from './path.ts';
import { RAMP_LANE_WIDTH } from './auxLanes.ts';
import { EXITS, exitForZone, hump, layInterchange, rampBlend } from './interchange.ts';

/* ---------- Path ---------- */

const line = Path.build({ x: 0, z: 0, heading: 0 }, [straight(100)]);
assert(Math.abs(line.to - 100) < 1e-9, 'длина прямой — сумма кусков');
const end = line.pose(100);
assert(Math.abs(end.x) < 1e-9 && Math.abs(end.z + 100) < 1e-9, 'курс 0 идёт вдоль −Z');
const right = line.embed(50, 3);
assert(Math.abs(right.x - 3) < 1e-9, 'смещение вправо на курсе 0 — это +X');

const arc = Path.build({ x: 0, z: 0, heading: 0 }, [bend(Math.PI / 2, 230)]);
const arcEnd = arc.pose(arc.to);
assert(Math.abs(headingDelta(0, arcEnd.heading) - Math.PI / 2) < 1e-3, 'поворот на 90° кончается курсом +X');
assert(arcEnd.fx > 0.999, 'после поворота направо путь идёт по +X');
assert(
  Math.abs(arc.pose(0).curvature) < 0.002 && Math.abs(arcEnd.curvature) < 0.002,
  'поворот начинается и кончается без рывка руля'
);
const peak = arc.pose(arc.to / 2).curvature;
assert(peak > 0.009 && peak < 0.012, 'пик кривизны 1.5 · (π/2) / длина');

for (let s = 5; s < arc.to; s += 17) {
  for (const lat of [-6, 0, 4.2]) {
    const p = arc.embed(s, lat);
    const hit = arc.project(p.x, p.z);
    assert(
      Math.abs(hit.s - s) < 0.05 && Math.abs(hit.lat - lat) < 0.05,
      `project(embed(${s}, ${lat})) возвращает ту же точку`
    );
  }
}

for (let s = 3; s < arc.to; s += 23) {
  for (const lat of [-12, 0, 7.5]) {
    const p = arc.embed(s, lat);
    const full = arc.project(p.x, p.z);
    const fast = arc.nearest(p.x, p.z, 20);
    assert(
      fast != null && Math.abs(fast.s - full.s) < 1e-6 && Math.abs(fast.lat - full.lat) < 1e-6,
      `nearest совпадает с project на s=${s}, lat=${lat}`
    );
  }
}
assert(arc.nearest(5000, 5000, 30) == null, 'дальняя точка: nearest пуст');

// nearest перешагивает далёкие отрезки, project смотрит все: ответ обязан быть один.
// Путь с петлёй: у точки внутри неё ближайших мест несколько, с разными s.
const loop = Path.build({ x: 40, z: -10, heading: 1 }, [
  straight(700),
  bend(Math.PI * 1.9, 640),
  sidestep(9, 120),
  straight(300),
]);
const random = makeRandom(7);
for (let n = 0; n < 3000; n++) {
  const base = loop.embed(random() * loop.to, (random() - 0.5) * 300);
  const full = loop.project(base.x, base.z);
  const reach = 5 + random() * 90;
  const fast = loop.nearest(base.x, base.z, reach);
  assert((fast != null) === full.dist <= reach, `nearest находит дорогу ровно в пределах ${reach} м`);
  assert(!fast || Math.abs(fast.dist - full.dist) < 1e-9, 'nearest не пропускает место ближе');
}

const step = Path.build({ x: 0, z: 0, heading: 0 }, [sidestep(6, 90)]);
const stepEnd = step.pose(step.to);
assert(Math.abs(stepEnd.x - 6) < 0.05, 'перестроение сдвигает ось на заданные метры');
assert(Math.abs(stepEnd.heading) < 1e-6, 'после перестроения курс прежний');

assert(
  hump(0, 100, 50) === 7.5 && hump(-100, 100, 50) === 0 && hump(50, 100, 50) === 0 && hump(-60, 100, 50) > 0,
  'горб: вершина в центре, ноль на краях, подъём и спуск своей длины'
);

/* ---------- Развязка: один свод правил на все типы и ширины дорог ---------- */

assert(
  [0, 1, 2, 3, 4].map((z) => exitForZone(z).kind).join() === 'right-90,y-fork,right-45,left-45,right-90',
  'тип развязки идёт по циклу зон'
);

// Ширины дорог: МКАД (8 полос по 4.3), горы (2 по 4.6).
const WIDE = { edge: 4 * 4.3, lane: 3.5 * 4.3 };
const NARROW = { edge: 4.6, lane: 2.3 };
const DEG = Math.PI / 180;

for (const spec of Object.values(EXITS)) {
  for (const [a, b] of [
    [WIDE, WIDE],
    [WIDE, NARROW],
    [NARROW, WIDE],
    [NARROW, NARROW],
  ] as const) {
    for (const heading of [0, 2.1]) {
      const tag = `${spec.kind}, A ${a.edge} м, B ${b.edge} м, курс ${heading}`;
      const origin = { x: 120, z: -3000, heading };
      const ix = layInterchange({ spec, origin, aRight: a.edge, bRight: b.edge, bRightLane: b.lane });
      const half = (spec.lanes * RAMP_LANE_WIDTH) / 2;
      const hostPath = Path.build(origin, [straight(Math.ceil(ix.clearS))], (s) => ix.hostY(s));
      const bPath = Path.build(ix.bStart, [...spec.lead, straight(600)]);
      const { ramp } = ix;

      // Съезд поворачивает на угол типа и кончается в правой попутной B, по её курсу.
      const end = ramp.pose(ramp.to);
      assert(Math.abs(headingDelta(heading, end.heading) - spec.turn) < 0.5 * DEG, `${tag}: поворот съезда`);
      const onB = bPath.project(end.x, end.z);
      assert(Math.abs(onB.lat - b.lane) < 0.1, `${tag}: R приходит в правую попутную B (${onB.lat.toFixed(3)})`);
      assert(Math.abs(headingDelta(bPath.pose(onB.s).heading, end.heading)) < 0.5 * DEG, `${tag}: курс R и B`);
      assert(Math.abs(onB.s - ix.bMergeS) < 0.5, `${tag}: слияние на bMergeS`);

      for (let s = 0; s <= ramp.to; s += 4) {
        const p = ramp.pose(s);
        const onA = hostPath.project(p.x, p.z);
        const nearB = bPath.project(p.x, p.z);
        if (s <= spec.taper + spec.decel) {
          assert(Math.abs(onA.lat - a.edge - half) < 0.05, `${tag}: полоса торможения вдоль A @${s}`);
          assert(Math.abs(onA.s - s) < 0.05, `${tag}: до отвода s на A и на R совпадают @${s}`);
        }
        if (s >= ix.accelS && s <= ix.mergeS)
          assert(Math.abs(nearB.lat - b.edge - half) < 0.05, `${tag}: разгонная у кромки B @${s}`);
        // До разгонной полосы R не наезжает на B, после клина — на A. Кроме моста.
        if (s < ix.accelS) assert(nearB.dist > b.edge + half - 0.05, `${tag}: R на асфальте B @${s}`);
        if (s > ix.goreS && Math.abs(p.y - hostPath.y(onA.s)) < 5)
          assert(onA.dist > a.edge + half, `${tag}: R на асфальте A @${s}`);
      }
      const atGore = ramp.pose(ix.goreS);
      const gap = hostPath.project(atGore.x, atGore.z).lat - half - a.edge;
      assert(Math.abs(gap - spec.goreGap) < 0.1, `${tag}: асфальт клина кончается на goreGap (${gap.toFixed(3)})`);

      // Мост: одна точка на обеих дорогах, просвет, клин и въезд на земле, уклон до 7%.
      const { over, hostS, otherS } = ix.bridge;
      const other = over === 'host' ? bPath : ramp;
      const ap = hostPath.pose(hostS);
      const op = other.pose(otherS);
      assert(Math.hypot(ap.x - op.x, ap.z - op.z) < 0.1, `${tag}: мост — одна точка`);
      assert(Math.abs(ap.y - op.y) >= 7, `${tag}: просвет моста ${Math.abs(ap.y - op.y).toFixed(1)} м`);
      assert((over === 'ramp') === spec.turn < 0, `${tag}: влево — эстакада, вправо — A над B`);
      for (const y of [ix.hostY(ix.goreS), ix.hostY(ix.clearS), ramp.y(ix.goreS), ramp.y(ix.accelS)])
        assert(y < 0.05, `${tag}: на концах развязки дороги на земле (${y.toFixed(3)})`);
      let grade = 0;
      for (const path of [hostPath, ramp])
        for (let s = 0; s < path.to; s++) grade = Math.max(grade, Math.abs(path.y(s + 1) - path.y(s)));
      assert(grade < 0.07, `${tag}: уклон ${grade.toFixed(3)}`);
      assert(ix.clearS > ix.goreS + 100 && ix.clearS > hostS, `${tag}: развязка кончается за мостом`);

      // B — настоящее шоссе: до развязки видна дорога, а не обрубок у разгонной полосы.
      const from = hostPath.project(ix.bStart.x, ix.bStart.z);
      assert(from.dist > 250, `${tag}: B начинается в ${from.dist.toFixed(0)} м от A`);
      assert(rampBlend(ix, 0) === 0 && rampBlend(ix, ix.mergeS) === 1, `${tag}: смесь биомов 0 у клина, 1 у слияния`);
    }
  }
}

log('interchange ok');

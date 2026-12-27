import { assert, log } from '../check.ts';
/**
 * Разметка (marking.ts) и полосы на смене биома.
 *
 * Договор: линии разметки и полосы движутся вдоль дороги плавно. На смене
 * биома 4 → 8 → 2 полос ничего не прыгает поперёк, новая полоса раскрывается
 * от кромки, лишняя сходит на нет. У развязки штрих перед полосой торможения
 * сменяется сплошными по краям клина.
 */
import { BIOMES, biomeIndexOf } from '../world/biomes.ts';
import {
  AUX_DIVIDER_MIN_M,
  DASH_LEN_M,
  DASH_PERIOD_M,
  DIVIDER_MIN_M,
  dashCenters,
  dashOn,
  markingsOf,
} from './marking.ts';
import { RoadNetwork } from './network.ts';
import { Path, straight } from './path.ts';
import { Highway, LANE_MIN_M, type Section } from './road.ts';

const CITY = biomeIndexOf('city');
const MKAD = biomeIndexOf('mkad');
const MOUNTAIN = biomeIndexOf('mountain');

/* ---------- Рисунок штриха ---------- */
assert(dashOn(0) && dashOn(3.9) && !dashOn(4.1) && !dashOn(11.9) && dashOn(12), 'штрих 4 м через 12 м');
assert(dashOn(-12) && !dashOn(-1), 'рисунок штриха и до нуля тот же');
assert(dashCenters(0, 30).join(',') === '2,14,26', `середины штрихов: ${dashCenters(0, 30).join(',')}`);
assert(dashCenters(2, 2).length === 1 && dashCenters(2.1, 13.9).length === 0, 'границы отрезка штрихов');
for (const c of dashCenters(-50, 50))
  assert(dashOn(c - DASH_LEN_M / 2 + 0.01) && dashOn(c + DASH_LEN_M / 2 - 0.01), 'середина — посреди штриха');
assert(DASH_PERIOD_M > DASH_LEN_M, 'промежуток у штриха есть');

/* ---------- Город: устоявшееся сечение ---------- */
const road = new Highway('h', {
  path: Path.build({ x: 0, z: 0, heading: 0 }, [straight(2600)]),
  stretches: [
    { from: 0, biome: CITY },
    { from: 800, biome: MKAD },
    { from: 1700, biome: MOUNTAIN },
  ],
  bridge: null,
});
{
  const sec = road.section(100);
  const m = markingsOf(sec);
  const lat = (key: string) => m.lines.find((line) => line.key === key)?.lat;
  assert(sec.lanes.length === 4 && sec.strips.length === 4, 'в городе 4 полосы');
  assert(
    Math.abs(lat('edgeL')! + 9.2) < 1e-6 && Math.abs(lat('edgeR')! - 9.2) < 1e-6,
    'краевые линии в 0.3 м от кромки'
  );
  assert(
    m.axis === 0 && Math.abs(lat('axisL')! + 0.2) < 1e-6 && Math.abs(lat('axisR')! - 0.2) < 1e-6,
    'двойная сплошная на оси'
  );
  assert(Math.abs(lat('with1')! - 4.75) < 1e-6 && Math.abs(lat('against1')! + 4.75) < 1e-6, 'штрихи между полосами');
  assert(m.lines.filter((line) => line.dash).length === 2 && !m.gore, 'больше штрихов нет');
  // Полосы те же, что у биома: смещения и скорости.
  const layout = BIOMES[CITY]!;
  assert(
    sec.lanes.map((lane) => lane.offset.toFixed(3)).join(' ') === '-7.125 -2.375 2.375 7.125',
    'смещения полос города'
  );
  assert(
    sec.lanes.every((lane, i) => lane.speed === layout.speeds[i]),
    'скорости полос города'
  );
}

/* ---------- Однородное сечение — общее и только для чтения ---------- */
{
  const a = road.section(100);
  const b = road.section(500);
  assert(a === b, 'на однородном участке сечение одно и то же, без сборки');
  assert(Object.isFrozen(a) && Object.isFrozen(a.lanes) && Object.isFrozen(a.lanes[0]), 'общее сечение заморожено');
  let threw = false;
  try {
    Reflect.apply(Array.prototype.push, a.lanes, [{}]);
  } catch {
    threw = true;
  }
  assert(threw, 'правка общего сечения бросает, а не портит полосы всем дорогам');
  const mid = road.section(800 + 175);
  assert(mid !== road.section(800 + 176) && !Object.isFrozen(mid), 'на смене биома сечение считается в каждой точке');
}

/* ---------- Смена биома: ничего не прыгает ---------- */
{
  const STEP = 0.5;
  let prev = markingsOf(road.section(0));
  let prevLanes = road.section(0).lanes;
  let maxLineJump = 0;
  let maxLaneJump = 0;
  const counts = new Set<number>();
  for (let s = STEP; s <= 2600; s += STEP) {
    const sec = road.section(s);
    const m = markingsOf(sec);
    for (const line of m.lines) {
      const before = prev.lines.find((item) => item.key === line.key);
      if (before) maxLineJump = Math.max(maxLineJump, Math.abs(line.lat - before.lat));
      else if (line.dash) {
        // Новый штрих появляется у кромки, внутри раскрывающейся полосы, а не посреди хода.
        const edge = line.lat > 0 ? sec.coreRight : sec.coreLeft;
        assert(Math.abs(edge - line.lat) < DIVIDER_MIN_M + 0.1, `штрих ${line.key} возник посреди дороги на s=${s}`);
      }
    }
    // Полоса, что была и осталась, едет плавно; каждая — внутри асфальта.
    for (const lane of sec.lanes) {
      assert(lane.offset > sec.left && lane.offset < sec.right, `полоса за кромкой на s=${s}`);
      let best = Infinity;
      for (const before of prevLanes)
        if (before.direction === lane.direction) best = Math.min(best, Math.abs(before.offset - lane.offset));
      if (prevLanes.length === sec.lanes.length) maxLaneJump = Math.max(maxLaneJump, best);
    }
    for (const strip of sec.strips) assert(strip.right > strip.left, `пустая полоса на s=${s}`);
    for (let i = 1; i < sec.strips.length; i++) {
      assert(Math.abs(sec.strips[i]!.left - sec.strips[i - 1]!.right) < 1e-9, `полосы не стык в стык на s=${s}`);
    }
    assert(
      sec.lanes.every((lane) => {
        const strip = sec.strips.find((item) => item.left < lane.offset && item.right > lane.offset);
        return strip != null && strip.right - strip.left >= LANE_MIN_M;
      }),
      `полоса уже ${LANE_MIN_M} м на s=${s}`
    );
    counts.add(sec.lanes.length);
    prev = m;
    prevLanes = sec.lanes;
  }
  // 0.5 м пути: ширина меняется на 15 м за 350 м, крайние линии сдвигаются не больше пары сантиметров.
  assert(maxLineJump < 0.05, `линия разметки прыгнула на ${maxLineJump.toFixed(3)} м`);
  assert(maxLaneJump < 0.05, `полоса прыгнула на ${maxLaneJump.toFixed(3)} м`);
  assert(counts.has(4) && counts.has(8) && counts.has(2), `числа полос по пути: ${[...counts].join(',')}`);
  const mkad = road.section(1300);
  assert(mkad.lanes.length === 8 && Math.abs(mkad.right - 17.2) < 1e-6, 'МКАД: 8 полос, 34.4 м');
  assert(markingsOf(mkad).lines.filter((line) => line.dash).length === 6, 'МКАД: по три штриха в каждую сторону');
  const mountain = road.section(2500);
  assert(
    mountain.lanes.length === 2 && markingsOf(mountain).lines.filter((line) => line.dash).length === 0,
    'горы: 2 полосы, без штрихов'
  );
}

/* ---------- Развязка: штрих перед полосой торможения, потом края клина ---------- */
{
  const net = new RoadNetwork({
    start: { x: 0, z: 0, heading: 0 },
    biome: CITY,
    visits: BIOMES.map(() => 0),
    firstDiverge: 900,
  });
  const host = net.firstRoad();
  net.layInterchange(host.id);
  const diverge = net.zonesOf(host.id)[0]!.laid!.diverge;
  let sawAux = false;
  let sawGore = false;
  let afterGore = false;
  for (let s = diverge.goreS - 400; s <= diverge.goreS; s += 1) {
    const sec = host.section(s);
    const m = markingsOf(sec);
    const keys = m.lines.map((line) => line.key);
    const hasAux = sec.lanes.some((lane) => lane.aux === 'decel');
    if (!hasAux) continue;
    if (m.gore) {
      sawGore = true;
      afterGore = true;
      assert(
        keys.includes('goreA') && keys.includes('goreB') && !keys.includes('aux'),
        `клин открыт, а штрих остался на s=${s.toFixed(0)}`
      );
      const edgeR = m.lines.find((line) => line.key === 'edgeR')!;
      assert(edgeR.lat > m.gore.to, 'краевая линия снаружи полосы торможения');
    } else {
      assert(!afterGore, `клин снова закрылся на s=${s.toFixed(0)}`);
      sawAux = true;
      const aux = m.lines.find((line) => line.key === 'aux');
      const wide = sec.right - sec.coreRight >= AUX_DIVIDER_MIN_M;
      assert(
        wide ? aux != null && Math.abs(aux.lat - sec.coreRight) < 1e-9 : aux == null,
        `штрих перед полосой торможения на кромке хода, s=${s.toFixed(0)}`
      );
    }
  }
  // За носом клина линии продолжаются краевыми шоссе и съезда без сдвига вбок.
  const line = (road: { section(s: number): Section }, s: number, key: string) =>
    markingsOf(road.section(s)).lines.find((l) => l.key === key)!.lat;
  const at = diverge.goreS;
  const highwayStep = Math.abs(line(host, at, 'goreA') - line(host, at + 0.01, 'edgeR'));
  assert(highwayStep < 0.02, `линия шоссе на носу клина сдвинулась на ${highwayStep.toFixed(2)} м`);
  const painted = host.embed(at, line(host, at, 'goreB'));
  const hit = diverge.ramp.path.project(painted.x, painted.z, diverge.rampFrom, 20);
  const rampStep = Math.abs(hit.lat - line(diverge.ramp, hit.s, 'edgeL'));
  assert(rampStep < 0.02, `линия съезда на носу клина сдвинулась на ${rampStep.toFixed(2)} м`);
  assert(sawAux && sawGore, `у развязки есть и штрих (${sawAux}), и клин (${sawGore})`);
  // Перед слиянием краевые съезда и шоссе сходятся в одну линию — ту же, что продолжает штрих к разгонной.
  const { merge } = net.zonesOf(host.id)[0]!.laid!;
  for (const back of [0.5, 15, 30]) {
    const [hs, rs] = [merge.hostFrom - back, merge.rampEnd - back];
    const own = markingsOf(merge.host.section(hs), merge.host.seamAt(hs)).lines.find((l) => l.key === 'edgeR')!;
    const theirs = markingsOf(merge.ramp.section(rs), merge.ramp.seamAt(rs)).lines.find((l) => l.key === 'edgeL')!;
    const [a, b] = [merge.host.embed(hs, own.lat), merge.ramp.embed(rs, theirs.lat)];
    const apart = Math.hypot(a.x - b.x, a.z - b.z);
    assert(apart < 0.05, `у слияния две сплошные вместо одной: ${apart.toFixed(2)} м между ними`);
  }
  // Съезд: одна полоса, только края.
  const ramp = net.get(diverge.ramp.id);
  const rm = markingsOf(ramp.section(ramp.drivable().from + 50));
  assert(rm.lines.map((line) => line.key).join(',') === 'edgeL,edgeR' && rm.axis == null, 'на съезде только края');
}

log('marking: ok');

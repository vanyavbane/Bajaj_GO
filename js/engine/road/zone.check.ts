import { assert, log } from '../check.ts';
/**
 * Каждый тип развязки в каждом биоме: зона (zone.ts), узлы и проезд через них.
 *
 * Каждый биом строит развязку из своих полос, ширины и волн, поэтому
 * развязка, верная на МКАД, может сломаться в городе или у моста.
 * Здесь все биомы маршрута:
 *   - вопросы зоны совпадают с положенными узлами;
 *   - из полосы торможения — съезд и шоссе B в биоме съезда,
 *     из своей полосы — то же шоссе в биоме прямого хода;
 *   - на клине и на въезде мировая точка не прыгает;
 *   - съезд поворачивает на угол своего типа, мост выше нижней дороги.
 * Машины трафика ходят через тот же RoadNetwork.advance, что и байк.
 */
import { BIOMES } from '../world/biomes.ts';
import { goreOf } from './auxLanes.ts';
import { EXITS } from './interchange.ts';
import { markingsOf } from './marking.ts';
import { RoadNetwork } from './network.ts';
import { overlapS } from './overlap.ts';
import type { HandoffEvent, Ride } from './network.ts';
import { headingDelta } from './path.ts';

const zeros = (): number[] => BIOMES.map(() => 0);
/** Порог скачка за шаг: выше руля, ниже прошлого бага на клине. */
const JUMP_M = 0.1;

/** Руль: в полосу торможения/разгонную, если просим съезд, иначе в левую попутную. */
function goal(net: RoadNetwork, ride: Ride, exit: boolean): number {
  const road = net.get(ride.roadId);
  if (road.kind === 'ramp') return 0;
  const sec = road.section(ride.s);
  const aux = sec.lanes.find((lane) => lane.aux != null);
  if (aux && (exit || aux.aux === 'accel')) return aux.offset;
  const lanes = sec.lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
  return (exit ? lanes[lanes.length - 1] : lanes[0])?.offset ?? 0;
}

interface Pass {
  events: HandoffEvent[];
  ride: Ride;
  turned: number;
  /**
   * Самый большой скачок мировой точки за шаг сверх пройденного. Руль даёт до
   * hypot(1, 0.3) − 1 ≈ 4.4 см; настоящий скачок на клине был 17–30 см.
   */
  jump: number;
}

/** Проезд от `startS` шоссе A на `meters` метров, руль догоняет цель за пару метров. */
function drive(net: RoadNetwork, hostId: string, startS: number, meters: number, exit: boolean): Pass {
  let ride: Ride = { roadId: hostId, s: startS, lat: 0 };
  ride.lat = goal(net, ride, exit);
  const startHeading = net.poseOf(ride).heading;
  let prev = net.poseOf(ride);
  const events: HandoffEvent[] = [];
  let jump = 0;
  const step = 1;
  for (let d = 0; d < meters; d += step) {
    const want = goal(net, ride, exit);
    ride = { ...ride, lat: ride.lat + Math.max(-0.3, Math.min(0.3, want - ride.lat)) };
    const moved = net.travel(ride, step);
    events.push(...moved.events);
    ride = moved.ride;
    const pose = net.poseOf(ride);
    jump = Math.max(jump, Math.abs(Math.hypot(pose.x - prev.x, pose.z - prev.z) - step));
    prev = pose;
  }
  return { events, ride, turned: headingDelta(startHeading, prev.heading), jump };
}

let checked = 0;
for (let biome = 0; biome < BIOMES.length; biome++) {
  const def = BIOMES[biome]!;
  if (def.route) for (let zone = 0; zone < Object.keys(EXITS).length; zone++) checkZone(biome, zone);
}

function checkZone(biome: number, number: number): void {
  const start = { x: 0, z: 0, heading: 0 };
  const net = new RoadNetwork({ start, biome, visits: zeros(), zone: number, firstDiverge: 900 });
  const host = net.firstRoad();
  const zone = net.zonesOf(host.id)[0]!;
  const spec = zone.ix.spec;
  const tag = `${BIOMES[biome]!.id}, ${spec.kind}`;
  assert(zone != null && zone.laid == null, `${tag}: у шоссе есть зона, развязка ещё не положена`);
  net.layInterchange(host.id);
  const laid = zone.laid!;
  assert(laid != null, `${tag}: развязка положена`);

  /* ---------- Вопросы зоны совпадают с узлами ---------- */
  assert(Math.abs(zone.goreS - laid.diverge.goreS) < 1e-9, `${tag}: нос клина зоны = нос клина узла`);
  assert(
    zone.divergeS < zone.goreS && zone.goreS < zone.clearS && zone.clearS < zone.endS,
    `${tag}: порядок точек зоны: отход < клин < развязка кончилась < конец зоны`
  );
  assert(host.crossings().length === 1 && host.crossings()[0] === laid.crossing, `${tag}: у шоссе ровно один мост`);
  const bridgeS = laid.crossing.over === host ? laid.crossing.overS : laid.crossing.underS;
  assert(bridgeS > zone.goreS && bridgeS < zone.clearS, `${tag}: мост между клином и концом развязки`);
  assert(laid.ramp.lanes === spec.lanes, `${tag}: число полос съезда`);
  if (spec.lanes > 1)
    assert(
      markingsOf(laid.ramp.section(laid.ramp.drivable().from + 20)).lines.some((l) => l.dash),
      `${tag}: между полосами съезда штрих`
    );
  // Слева от попутных — встречка: съезд отходит только справа.
  for (let s = zone.divergeS; s < zone.goreS; s += 5) {
    const sec = host.section(s);
    assert(sec.left === sec.coreLeft, `${tag}: слева от хода асфальта съезда нет @${s.toFixed(0)}`);
  }
  for (const a of net.all())
    for (const b of net.all()) assert(overlapS(a, b) == null, `${tag}: ${a.id} лежит на ${b.id}`);
  const [, beyond] = net.zonesOf(host.id);
  assert(beyond != null && beyond.divergeS > zone.endS && host.to === beyond.endS, `${tag}: шоссе выросло на зону`);
  // Указатель на носу: между кромкой хода и полосой торможения, не на асфальте хода.
  const nose = zone.nose();
  const noseSec = host.section(zone.goreS - 1);
  const gore = goreOf(noseSec);
  assert(nose.s > zone.goreS, `${tag}: указатель за концом асфальта клина`);
  assert(
    gore != null && nose.lat > gore.from && nose.lat < gore.to,
    `${tag}: указатель в зазоре клина (lat ${nose.lat.toFixed(2)})`
  );
  assert(zone.describe().includes('клин @'), `${tag}: describe() зоны`);

  /* ---------- Мост и съезд ---------- */
  assert(
    laid.crossing.clearance() >= 5.5,
    `${tag}: мост выше нижнего шоссе на ${laid.crossing.clearance().toFixed(2)} м`
  );

  /* ---------- Съезд ---------- */
  const startS = zone.divergeS - 60;
  const exit = drive(net, host.id, startS, 1600, true);
  const exitKinds = exit.events.map((e) => e.kind);
  assert(
    exitKinds[0] === 'diverge' && exitKinds[1] === 'merge',
    `${tag}: съезд — сначала клин, потом въезд (${exitKinds.join(',')})`
  );
  const merge = exit.events[1]!;
  assert(merge.to === laid.b.id, `${tag}: съезд выводит на шоссе B`);
  assert(merge.biome === zone.choice.exit, `${tag}: после съезда биом съезда (${merge.biome} ≠ ${zone.choice.exit})`);
  // Курс шоссе — на ровном месте отхода: за 60 м до него волны гор ещё не погасли.
  const turn = headingDelta(host.pose(zone.divergeS).heading, laid.b.pose(merge.toS).heading);
  assert(Math.abs(turn - spec.turn) < 0.03, `${tag}: поворот съезда ${turn.toFixed(3)}, ждали ${spec.turn.toFixed(3)}`);
  // На съезде байк в правой попутной B, не на встречке.
  const bLanes = laid.b.section(merge.toS + 200).lanes;
  const nearest = bLanes.reduce((a, b) =>
    Math.abs(b.offset - exit.ride.lat) < Math.abs(a.offset - exit.ride.lat) ? b : a
  );
  assert(
    exit.ride.roadId === laid.b.id && nearest.direction === 'with',
    `${tag}: после въезда байк в попутной полосе B`
  );
  assert(exit.jump < JUMP_M, `${tag}: на съезде мировая точка прыгает на ${exit.jump.toFixed(3)} м`);

  /* ---------- Прямо ---------- */
  // Своя сеть: на той же съезд уже увёл байк, и дороги, мимо которых он проехал, могли уйти.
  const other = new RoadNetwork({ start, biome, visits: zeros(), zone: number, firstDiverge: 900 });
  other.layInterchange(other.firstRoad().id);
  const straight = drive(other, other.firstRoad().id, startS, zone.endS - startS + 200, false);
  assert(straight.events.length === 0, `${tag}: из своей полосы байк остаётся на шоссе`);
  assert(other.firstRoad().biome(straight.ride.s).to === zone.choice.straight, `${tag}: прямо — биом прямого хода`);
  assert(straight.jump < JUMP_M, `${tag}: прямо мировая точка прыгает на ${straight.jump.toFixed(3)} м`);
  // В зоне развязки шоссе ровное и прямое: курс от отхода до конца развязки тот же.
  const calmTurn = headingDelta(host.pose(zone.divergeS).heading, host.pose(zone.clearS).heading);
  assert(Math.abs(calmTurn) < 0.01, `${tag}: в зоне развязки шоссе прямое (курс сменился на ${calmTurn.toFixed(3)})`);
  checked++;
}

/* ---------- Черновик заранее ---------- */
// Развязка, которую считали по шагам на подъезде, та же, что посчитанная сразу.
{
  const make = () =>
    new RoadNetwork({ start: { x: 0, z: 0, heading: 0.3 }, biome: 0, visits: zeros(), zone: 0, firstDiverge: 1500 });
  const eased = make();
  const sudden = make();
  const id = eased.firstRoad().id;
  const [zone] = eased.zonesOf(id);
  if (!zone) throw new Error('нет зоны');
  // Ещё не кладём: до отхода больше 900 м.
  let ride: Ride = { roadId: id, s: zone.divergeS - 990, lat: 0 };
  while (ride.s < zone.divergeS - 910) ride = eased.travel(ride, 1).ride;
  assert(eased.all().length === 1, 'подготовка развязки не меняет сеть');
  assert(!zone.prepare(), 'к укладке развязка уже посчитана');
  eased.layInterchange(id);
  sudden.layInterchange(id);
  assert(eased.all().length === sudden.all().length, 'дорог поровну');
  for (const road of eased.all()) {
    const twin = sudden.get(road.id);
    assert(road.from === twin.from && road.to === twin.to, `${road.id}: та же длина`);
    for (let s = road.from; s <= road.to; s += 10) {
      const [p, q] = [road.pose(s), twin.pose(s)];
      const [a, b] = [road.section(s), twin.section(s)];
      assert(p.x === q.x && p.y === q.y && p.z === q.z, `${road.id}@${s}: та же точка`);
      assert(a.left === b.left && a.right === b.right, `${road.id}@${s}: те же кромки`);
    }
  }
}

assert(checked >= 20, `проверено развязок: ${checked}`);
log(`zone ok (${checked} развязок: биом × тип)`);

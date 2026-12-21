import { assert } from '../check.ts';
/**
 * Развязка в каждом биоме: зона (zone.ts), узлы и проезд через них.
 *
 * Каждый биом строит развязку из своих полос, ширины и волн, поэтому
 * развязка, верная на МКАД, может сломаться в городе или у моста.
 * Здесь все биомы маршрута:
 *   - вопросы зоны совпадают с положенными узлами;
 *   - из полосы торможения — съезд и шоссе B в биоме съезда,
 *     из своей полосы — продолжение прямо в биоме прямого хода;
 *   - на клине и на въезде мировая точка не прыгает;
 *   - съезд поворачивает примерно на 90°, мост выше нижнего шоссе.
 * Машины трафика ходят через тот же RoadNetwork.advance, что и байк.
 */
import { BIOMES } from '../world/biomes.ts';
import { RoadNetwork } from './network.ts';
import type { HandoffEvent, Ride } from './network.ts';
import { headingDelta } from './path.ts';

const log = (globalThis as { console?: { log: (message: string) => void } }).console?.log;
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
    const moved = net.advance(ride, step);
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
  if (!def.route) continue;
  const tag = def.id;
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome, visits: zeros(), firstDiverge: 900 });
  const host = net.firstRoad();
  const zone = net.zoneOf(host.id)!;
  assert(zone != null && zone.laid == null, `${tag}: у шоссе есть зона, развязка ещё не положена`);
  net.layInterchange(host.id);
  const laid = zone.laid!;
  assert(laid != null, `${tag}: развязка положена`);

  /* ---------- Вопросы зоны совпадают с узлами ---------- */
  assert(Math.abs(zone.goreS - laid.diverge.goreS) < 1e-9, `${tag}: нос клина зоны = нос клина узла`);
  assert(laid.crossing != null, `${tag}: у стартовой 90°-развязки есть мост`);
  assert(Math.abs(zone.crossS - laid.crossing!.overS) < 1e-9, `${tag}: мост зоны = пересечение`);
  assert(
    zone.divergeS < zone.goreS && zone.goreS < zone.crossS && zone.crossS < zone.humpEndS && zone.humpEndS < zone.endS,
    `${tag}: порядок точек зоны: отход < клин < мост < конец горба < конец шоссе`
  );
  const span = zone.span(0);
  assert(
    span.from === zone.divergeS && span.to === zone.humpEndS,
    `${tag}: отрезок развязки — от отхода до конца горба`
  );
  assert(laid.onward.endS === zone.endS && laid.onward.to === laid.next, `${tag}: продолжение прямо — с конца шоссе`);
  // Указатель на носу: между кромкой хода и полосой торможения, не на асфальте хода.
  const nose = zone.nose();
  const noseSec = host.section(zone.goreS - 1);
  const decel = noseSec.lanes.find((lane) => lane.aux === 'decel');
  assert(nose.s > zone.goreS, `${tag}: указатель за концом асфальта клина`);
  assert(
    nose.lat > noseSec.coreRight && (!decel || nose.lat < decel.offset),
    `${tag}: указатель в зазоре клина (lat ${nose.lat.toFixed(2)})`
  );
  assert(zone.describe().includes('клин @'), `${tag}: describe() зоны`);

  /* ---------- Мост и съезд ---------- */
  assert(
    laid.crossing!.clearance() >= 5.5,
    `${tag}: мост выше нижнего шоссе на ${laid.crossing!.clearance().toFixed(2)} м`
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
  const turn = Math.abs(headingDelta(host.pose(zone.divergeS).heading, laid.b.pose(merge.toS).heading));
  assert(
    Math.abs(turn - Math.PI / 2) < (5 * Math.PI) / 180,
    `${tag}: съезд поворачивает на 90° (${((turn * 180) / Math.PI).toFixed(1)}°)`
  );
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
  const straight = drive(net, host.id, startS, zone.endS - startS + 200, false);
  const straightKinds = straight.events.map((e) => e.kind);
  assert(!straightKinds.includes('diverge'), `${tag}: из своей полосы байк не уходит на съезд`);
  assert(
    straightKinds[0] === 'continue' && straight.events[0]!.to === laid.next.id,
    `${tag}: прямо — на продолжение A'`
  );
  assert(straight.events[0]!.biome === zone.choice.straight, `${tag}: прямо — биом прямого хода`);
  assert(straight.jump < JUMP_M, `${tag}: прямо мировая точка прыгает на ${straight.jump.toFixed(3)} м`);
  // В зоне развязки шоссе ровное и прямое: курс от отхода до конца горба тот же.
  const calmTurn = headingDelta(host.pose(zone.divergeS).heading, host.pose(zone.humpEndS).heading);
  assert(Math.abs(calmTurn) < 0.01, `${tag}: в зоне развязки шоссе прямое (курс сменился на ${calmTurn.toFixed(3)})`);
  checked++;
}

assert(checked >= 5, `проверено биомов: ${checked}`);
log?.(`zone ok (${checked} биомов)`);

/**
 * Проверки всех 4 базовых типов развилок (right-90, y-fork, right-45, left-45)
 * в живой сети RoadNetwork:
 *   - детерминированный цикл по номеру зоны;
 *   - раскрытие полосы торможения и островка слева и справа;
 *   - 2-полосная ветка Y-развилки с внутренней штриховой разметкой;
 *   - плавный проезд без скачков позиции через Diverge → Ramp → Merge на Highway B
 *     и прямо на A' с точным углом поворота.
 */

import { assert } from '../check.ts';
import { BIOMES } from '../world/biomes.ts';
import { goreOf } from './auxLanes.ts';
import { branchForZone } from './branch.ts';
import { markingsOf } from './marking.ts';
import { RoadNetwork } from './network.ts';
import type { HandoffEvent, Ride } from './network.ts';

function assertEqual<T>(actual: T, expected: T, msg: string): void {
  assert(actual === expected, `${msg} (получено ${String(actual)}, ожидалось ${String(expected)})`);
}

function embedRide(net: RoadNetwork, ride: Ride) {
  return net.get(ride.roadId).embed(ride.s, ride.lat);
}

function headingDelta(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function driveThrough(
  net: RoadNetwork,
  roadId: string,
  fromS: number,
  distance: number,
  takeExit: boolean
): { ride: Ride; events: HandoffEvent[]; maxJump: number } {
  const host = net.get(roadId);
  const sec0 = host.section(fromS);
  const withLanes = sec0.lanes.filter((l) => l.direction === 'with' && !l.aux);
  const initLat = withLanes[0]?.offset ?? 2;
  let ride: Ride = { roadId, s: fromS, lat: initLat };
  const events: HandoffEvent[] = [];
  let maxJump = 0;
  let prev = embedRide(net, ride);
  const step = 1.5;

  for (let done = 0; done < distance; done += step) {
    const road = net.get(ride.roadId);
    const sec = road.section(ride.s);
    const decel = sec.lanes.find((l) => l.aux === 'decel');
    const accel = sec.lanes.find((l) => l.aux === 'accel');
    const coreWith = sec.lanes.filter((l) => l.direction === 'with' && !l.aux);

    let want = ride.lat;
    if (road.kind === 'ramp') {
      want = 0;
    } else if (accel && coreWith.length > 0) {
      want = coreWith[coreWith.length - 1]!.offset;
    } else if (takeExit && decel) {
      want = decel.offset;
    } else if (takeExit) {
      const zone = net.zoneOf(road.id);
      if (zone && ride.s >= zone.divergeS - 80 && ride.s < zone.goreS) {
        want = zone.branch.side === -1 ? sec.coreLeft + 1.5 : sec.coreRight - 1.5;
      }
    } else if (coreWith.length > 0) {
      want = coreWith[0]!.offset;
    }

    const maxLatStep = 0.65;
    const lat = ride.lat + Math.max(-maxLatStep, Math.min(maxLatStep, want - ride.lat));
    const moved = net.advance({ ...ride, lat }, step);
    const nextPt = embedRide(net, moved.ride);
    const movedM = Math.hypot(nextPt.x - prev.x, nextPt.z - prev.z);
    const expectedM = Math.hypot(step, lat - ride.lat);
    maxJump = Math.max(maxJump, Math.max(0, movedM - expectedM - 0.15));
    prev = nextPt;
    ride = moved.ride;
    events.push(...moved.events);
  }
  return { ride, events, maxJump };
}

// 1. Детерминированный цикл по зонам 0..3 покрывает все 4 типа развилок.
assertEqual(branchForZone(0).kind, 'right-90', 'зона 0 — правый 90°');
assertEqual(branchForZone(1).kind, 'y-fork', 'зона 1 — Y-развилка');
assertEqual(branchForZone(2).kind, 'right-45', 'зона 2 — правый 45°');
assertEqual(branchForZone(3).kind, 'left-45', 'зона 3 — левый 45°');
assertEqual(branchForZone(4).kind, 'right-90', 'зона 4 — цикл повторяется');

// 2. Прогон всех 4 типов развилок в живой сети RoadNetwork.
const zeros = () => BIOMES.map(() => 0);

for (let z = 0; z < 4; z++) {
  const expected = branchForZone(z);
  const net = new RoadNetwork({
    start: { x: 0, z: 0, heading: 0 },
    biome: 0,
    visits: zeros(),
    zone: z,
    firstDiverge: 900,
  });
  const host = net.firstRoad();
  const zone = net.zoneOf(host.id)!;
  assertEqual(zone.branch.kind, expected.kind, `зона ${z}: тип развилки`);

  net.layInterchange(host.id);
  const laid = zone.laid!;
  assert(laid != null, `${expected.kind}: развязка положена`);
  assertEqual(laid.ramp.lanes, expected.rampLanes, `${expected.kind}: число полос ветки`);

  if (expected.hasOverpass) {
    assert(laid.crossing != null, `${expected.kind}: есть мост`);
    assert(laid.crossing!.clearance() >= 5.5, `${expected.kind}: клиренс моста >= 5.5 м`);
  } else {
    assert(laid.crossing == null, `${expected.kind}: без моста и пересечения`);
    assert(Math.abs(host.pose(zone.crossS).y) < 1e-6, `${expected.kind}: шоссе прямое и ровное (y = 0)`);
  }

  // Проверяем островок и нос клина (справа или слева).
  const preNoseSec = host.section(zone.goreS - 1);
  const gore = goreOf(preNoseSec);
  assert(gore != null, `${expected.kind}: зазор клина открыт перед nose`);
  const nose = zone.nose();
  assert(nose.lat > gore!.from && nose.lat < gore!.to, `${expected.kind}: нос клина строго внутри зазора`);
  if (expected.side === -1) {
    assert(nose.lat < preNoseSec.coreLeft, `${expected.kind}: левый клин левее coreLeft`);
  } else {
    assert(nose.lat > preNoseSec.coreRight, `${expected.kind}: правый клин правее coreRight`);
  }

  // Для 2-полосной Y-развилки на съезде есть внутренняя прерывистая разметка между полосами.
  if (expected.rampLanes === 2) {
    const rampMarks = markingsOf(laid.ramp.section(laid.ramp.drivable().from + 20));
    assert(
      rampMarks.lines.some((l) => l.dash),
      'y-fork: 2-полосная ветка имеет прерывистую разметку'
    );
  }

  // Проезд по съезду: Diverge → Ramp → Merge → Highway B.
  const startS = zone.divergeS - 100;
  const exitRun = driveThrough(net, host.id, startS, 1600, true);
  const exitKinds = exitRun.events.map((e) => e.kind);
  assertEqual(exitKinds[0], 'diverge', `${expected.kind}: сначала diverge`);
  assertEqual(exitKinds[1], 'merge', `${expected.kind}: затем merge на B`);
  const mergeEv = exitRun.events[1]!;
  assertEqual(mergeEv.to, laid.b.id, `${expected.kind}: выезд на шоссе B`);
  assert(exitRun.maxJump < 0.25, `${expected.kind}: без скачков на съезде (${exitRun.maxJump.toFixed(3)} м)`);

  const actualTurn = headingDelta(host.pose(zone.divergeS).heading, laid.b.pose(mergeEv.toS).heading);
  const targetTurn = expected.side * expected.angleRad;
  assert(
    Math.abs(actualTurn - targetTurn) < (6 * Math.PI) / 180,
    `${expected.kind}: поворот ${((actualTurn * 180) / Math.PI).toFixed(1)}° ≈ ${((targetTurn * 180) / Math.PI).toFixed(1)}°`
  );

  // Проезд прямо: без diverge, переход по Continue на A'.
  const straightRun = driveThrough(net, host.id, startS, zone.endS - startS + 150, false);
  assert(!straightRun.events.some((e) => e.kind === 'diverge'), `${expected.kind}: прямо без ухода на съезд`);
  assertEqual(straightRun.events[0]?.kind, 'continue', `${expected.kind}: прямо через continue`);
  assert(straightRun.maxJump < 0.25, `${expected.kind}: без скачков прямо (${straightRun.maxJump.toFixed(3)} м)`);
}

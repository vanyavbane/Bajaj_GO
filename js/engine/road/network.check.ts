import { assert, log } from '../check.ts';
import { BIOMES, biomeIndexOf } from '../world/biomes.ts';
import { RoadNetwork, ZONE_M } from './network.ts';
import type { Ride } from './network.ts';
import { headingDelta } from './path.ts';
import { freeSpan, overlapS } from './overlap.ts';
import { RouteView } from './route.ts';
import { Trip } from './trip.ts';
import { biomeChoices, readPlan, storePlan, visitAfter } from './plan.ts';

const zeros = (): number[] => BIOMES.map(() => 0);
const MKAD = biomeIndexOf('mkad');

/** Куда руль ведёт байка: в полосу торможения/разгонную, если она есть, иначе в правую попутную. */
function targetLat(net: RoadNetwork, ride: Ride, wantExit: boolean): number {
  const sec = net.get(ride.roadId).section(ride.s);
  const aux = sec.lanes.find((lane) => lane.aux != null);
  if (aux && (wantExit || aux.aux === 'accel')) return aux.offset;
  const withLanes = sec.lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
  return wantExit ? (withLanes[withLanes.length - 1]?.offset ?? 0) : (withLanes[0]?.offset ?? 0);
}

interface Drive {
  roads: string[];
  kinds: string[];
  biomes: (number | null)[];
  maxJump: number;
  turned: number;
  ride: Ride;
  trip: Trip;
}

/** Ведёт байка `meters` метров шагом 2 м. Руль догоняет цель за пару метров, как lane assist. */
function drive(net: RoadNetwork, meters: number, wantExit: boolean): Drive {
  const first = net.firstRoad();
  let ride: Ride = { roadId: first.id, s: 10, lat: targetLat(net, { roadId: first.id, s: 10, lat: 0 }, wantExit) };
  const trip = new Trip(ride);
  const startHeading = net.poseOf(ride).heading;
  const roads = [ride.roadId];
  const kinds: string[] = [];
  const biomes: (number | null)[] = [];
  let maxJump = 0;
  let prev = net.poseOf(ride);
  const step = 2;
  for (let d = 0; d < meters; d += step) {
    const goal = targetLat(net, ride, wantExit);
    ride = { ...ride, lat: ride.lat + Math.max(-0.35, Math.min(0.35, goal - ride.lat)) };
    const moved = net.travel(ride, step);
    for (const event of moved.events) {
      trip.record(event);
      roads.push(event.to);
      kinds.push(event.kind);
      biomes.push(event.biome);
    }
    ride = moved.ride;
    const pose = net.poseOf(ride);
    // Шаг по дороге 2 м плюс руль 0.35 м: всё больше — скачок на стыке.
    const jump = Math.hypot(pose.x - prev.x, pose.z - prev.z);
    maxJump = Math.max(maxJump, Math.abs(jump - step));
    prev = pose;
  }
  return { roads, kinds, biomes, maxJump, turned: headingDelta(startHeading, prev.heading), ride, trip };
}

/* ---------- Прямо через несколько развязок ---------- */
{
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: MKAD, visits: zeros() });
  const plan0 = net.zonesOf(net.firstRoad().id)[0];
  assert(plan0 != null, 'у первого шоссе есть план развязки');
  const run = drive(net, ZONE_M * 3.2, false);
  const road = net.firstRoad();
  assert(run.kinds.length === 0 && run.ride.roadId === road.id, `прямо — одно и то же шоссе (${run.kinds.join(',')})`);
  assert(run.maxJump < 0.4, `прямо: байк не прыгает (${run.maxJump.toFixed(3)})`);
  const zones = net.zonesOf(road.id);
  assert(zones.length >= 4 && road.to === zones.at(-1)!.endS, `шоссе выросло зонами (${zones.length})`);
  for (let i = 1; i < zones.length; i++) {
    const [prev, next] = [zones[i - 1]!, zones[i]!];
    // Волны гаснут к развязке, поэтому каждый кусок начинается тем же курсом.
    assert(Math.abs(headingDelta(0, road.pose(prev.endS).heading)) < 1e-3, 'волны не копят поворот от зоны к зоне');
    assert(next.biome === prev.choice.straight, 'биом следующей зоны — левый слот развилки');
    assert(road.biome(next.divergeS).to === next.biome, 'шоссе в зоне — её биома');
    // Не меньше зоны; длиннее — когда волнам биома или вантовому мосту нужно место.
    const apart = next.divergeS - prev.divergeS;
    assert(apart > ZONE_M - 40 && apart < ZONE_M * 1.6, `развязки через ${apart.toFixed(0)} м`);
  }
  // Стыка нет: ось, курс, высота и кромки там, где куски сошлись, гладкие, как везде.
  for (let s = road.from + 1; s < road.to; s++) {
    const a = road.pose(s - 1);
    const b = road.pose(s);
    const bent = Math.abs(headingDelta(a.heading, b.heading));
    const joint = zones.some((z) => Math.abs(z.endS - s) < 5);
    assert(Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - 1) < 0.01 && bent < (joint ? 1e-3 : 0.06), `излом оси @${s}`);
    assert(Math.abs(b.y - a.y) < (joint ? 1e-3 : 0.4), `ступенька @${s}`);
    const [left, right] = [road.section(s - 1).coreRight, road.section(s).coreRight];
    assert(Math.abs(left - right) < 0.2, `ступенька кромки @${s}`);
  }
}

/* ---------- По съезду ---------- */
{
  const net = new RoadNetwork({ start: { x: 40, z: -200, heading: 0.3 }, biome: MKAD, visits: zeros() });
  const host = net.firstRoad();
  const plan0 = net.zonesOf(host.id)[0]!;
  // Только до въезда в B и ещё немного по нему.
  const run = drive(net, plan0.divergeS + plan0.ix.ramp.to + 200, true);
  assert(
    run.kinds[0] === 'diverge' && run.kinds[1] === 'merge',
    `съезд: сначала отход, потом въезд (${run.kinds.join(',')})`
  );
  assert(run.maxJump < 0.4, `съезд: байк не прыгает на клине и на въезде (${run.maxJump.toFixed(3)})`);
  assert(Math.abs(run.turned - Math.PI / 2) < 0.06, `съезд: курс повернул направо на 90° (${run.turned.toFixed(3)})`);
  assert(run.biomes[1] === plan0.choice.exit, 'съезд: B в биоме правого слота');
  const b = net.get(run.ride.roadId);
  assert(b.kind === 'highway' && b.biome(run.ride.s).to === plan0.choice.exit, 'съезд: байк на шоссе B');
  const lanes = b.section(run.ride.s).lanes;
  const right = lanes.filter((lane) => lane.direction === 'with' && lane.aux == null).pop();
  assert(
    right != null && Math.abs(run.ride.lat - right.offset) < 0.5,
    'съезд: после разгонной байк в правой попутной B'
  );

  // Камера позади видит шоссе A, пока байк в начале съезда.
  const net2 = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: MKAD, visits: zeros() });
  const plan2 = net2.zonesOf(net2.firstRoad().id)[0]!;
  const partial = drive(net2, plan2.goreS + 20, true);
  assert(net2.get(partial.ride.roadId).kind === 'ramp', 'байк уже на съезде');
  const route = new RouteView();
  route.build(net2, partial.trip, partial.ride, partial.ride.s, 480);
  /** Точка маршрута на `d` метров впереди байка (минус — позади), с тем же боковым местом. */
  const along = (d: number) => {
    const { s, lat } = partial.ride;
    return route.embed(s + d, route.carry(lat, s, s + d));
  };
  const back = along(-45);
  const onHost = net2.get(net2.firstRoad().id).path.project(back.x, back.z);
  const sec = net2.get(net2.firstRoad().id).section(onHost.s);
  assert(
    onHost.dist < sec.right + 1 && onHost.s < plan2.goreS,
    `позади байка — полоса торможения шоссе A (s=${onHost.s.toFixed(1)}, lat=${onHost.lat.toFixed(2)}, кромка ${sec.right.toFixed(2)}, ride ${partial.ride.roadId}@${partial.ride.s.toFixed(1)})`
  );
  const ahead = along(60);
  const onRamp = net2.get(partial.ride.roadId).path.project(ahead.x, ahead.z);
  assert(onRamp.dist < 1, 'впереди — сам съезд');
}

/* ---------- Сечение у развязки ---------- */
{
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: MKAD, visits: zeros() });
  const host = net.firstRoad();
  net.layInterchange(host.id);
  const plan = net.zonesOf(host.id)[0]!;
  const before = host.section(plan.divergeS - 5);
  assert(
    before.lanes.every((lane) => lane.aux == null) && before.right === before.coreRight,
    'до отхода полосы торможения нет'
  );
  const decel = host.section(plan.divergeS + plan.ix.spec.taper + 20);
  const aux = decel.lanes.find((lane) => lane.aux === 'decel');
  assert(
    aux != null && Math.abs(decel.right - (decel.coreRight + 4.75)) < 0.05,
    'полоса торможения на всю ширину вдоль A'
  );
  const after = host.section(plan.goreS + 5);
  assert(
    after.lanes.every((lane) => lane.aux == null),
    'после клина полосы торможения нет'
  );
  const opening = host.section(plan.divergeS + 15);
  const openingLane = opening.lanes.find((lane) => lane.aux === 'decel');
  assert(
    openingLane != null && openingLane.offset > opening.coreRight && openingLane.offset < opening.right - 0.4,
    'на клине ось полосы торможения внутри уже открытого асфальта'
  );
  // Полоса на отводе уходит вбок. Кто в ней стоит и не рулит — остаётся в ней и берёт съезд.
  const attached = plan.divergeS + plan.ix.spec.taper + 20;
  const heldLane = host.section(attached).lanes.find((lane) => lane.aux === 'decel');
  const through = host
    .section(attached)
    .lanes.filter((lane) => lane.direction === 'with' && lane.aux == null)
    .pop();
  assert(heldLane != null && through != null, 'перед отводом есть и ход, и полоса торможения');
  const gore = plan.goreS;
  const held = net.travel({ roadId: host.id, s: attached, lat: heldLane!.offset }, gore - attached + 8);
  assert(
    held.events.some((event) => event.kind === 'diverge'),
    'без руля полоса торможения сама вывозит на съезд'
  );
  assert(net.get(held.ride.roadId).kind === 'ramp', 'после отвода байк на съезде');
  const stayed = net.travel({ roadId: host.id, s: attached, lat: through!.offset }, gore - attached + 8);
  assert(!stayed.events.some((event) => event.kind === 'diverge'), 'попутная полоса на съезд не уезжает');
  assert(stayed.ride.lat <= host.section(gore + 1).coreRight + 0.05, 'попутная не остаётся в зазоре клина');
  // Зазор только что открылся. Ближняя к полосе сторона входит в неё, ближняя к ходу остаётся на шоссе.
  let gapS = gore;
  for (let s = attached; s < gore; s += 2) {
    const here = host.section(s);
    const lane = here.lanes.find((item) => item.aux === 'decel');
    if (!lane) continue;
    const gap = lane.offset - 2.375 - here.coreRight;
    if (gap > 0.8 && gap < 1.4) {
      gapS = s;
      break;
    }
  }
  const gapSec = host.section(gapS);
  const gapLane = gapSec.lanes.find((lane) => lane.aux === 'decel');
  assert(gapLane != null && gapS < gore, 'в отводе есть короткий зазор клина');
  const gapInner = gapLane!.offset - 2.375;
  const gapEdge = gapSec.coreRight;
  const gapMid = (gapEdge + gapInner) * 0.5;
  const intoLane = net.travel({ roadId: host.id, s: gapS, lat: (gapMid + gapInner) * 0.5 }, gore - gapS + 8);
  const ontoRoad = net.travel({ roadId: host.id, s: gapS, lat: (gapEdge + gapMid) * 0.5 }, gore - gapS + 8);
  assert(
    intoLane.events.some((event) => event.kind === 'diverge'),
    'правая половина зазора входит в полосу торможения'
  );
  assert(!ontoRoad.events.some((event) => event.kind === 'diverge'), 'левая половина зазора остаётся на шоссе');
  assert(ontoRoad.ride.lat <= host.section(gore + 1).coreRight + 0.05, 'левая половина зазора доходит до кромки хода');
  let prevRight = host.section(plan.divergeS).right;
  for (let s = plan.divergeS; s < plan.goreS; s += 1) {
    const r = host.section(s).right;
    assert(Math.abs(r - prevRight) < 0.3, `кромка A с полосой торможения непрерывна на s=${s}`);
    prevRight = r;
  }
}

/* ---------- Выброс дальних дорог ---------- */
{
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: MKAD, visits: zeros() });
  const run = drive(net, ZONE_M * 2.5, false);
  const keep = run.trip.roadIds();
  const road = net.firstRoad();
  const mark = road.pose(run.ride.s - 300);
  const { to } = road;
  const before = net.all().length;
  const dropped = net.prune(keep, run.ride, 700);
  assert(dropped.length > 0 && net.all().length === before - dropped.length, 'дальние дороги выбрасываются');
  for (const id of keep) assert(net.has(id), 'дорога маршрута остаётся');
  // Хвост шоссе позади отрезан, а метры s и точки у оставшегося куска прежние.
  assert(road.from > 500 && road.from <= run.ride.s - 700, `хвост отрезан не там (${road.from})`);
  const same = road.pose(run.ride.s - 300);
  assert(road.to === to && Math.hypot(same.x - mark.x, same.z - mark.z) < 1e-9, 'обрезка сдвинула дорогу');
  const hit = road.path.nearest(mark.x, mark.z, 5);
  assert(hit != null && Math.abs(hit.s - (run.ride.s - 300)) < 0.01, 'nearest() после обрезки — в тех же метрах');
  assert(
    net.zonesOf(road.id).every((z) => z.endS >= road.from),
    'зоны позади обрезки забыты'
  );
  assert(
    net.junctions.every((j) => j.roads().every((road) => net.has(road.id))),
    'узлы без дорог уходят'
  );
  // Оставшиеся дороги не держат отцепленных узлов.
  for (const road of net.all()) {
    assert(
      road.junctions.every((j) => net.junctions.includes(j)),
      `${road.id} держит выброшенный узел`
    );
  }
}

/* ---------- Чистка не теряет дорогу впереди ---------- */
{
  // Развязка кладётся заранее: её шоссе B может лежать дальше радиуса чистки.
  // Четыре съезда подряд с чисткой каждые 50 м: дорога байка и дороги впереди не пропадают.
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: MKAD, visits: zeros(), firstDiverge: 900 });
  let ride: Ride = { roadId: net.firstRoad().id, s: 0, lat: 0 };
  ride.lat = targetLat(net, ride, true);
  const trip = new Trip(ride);
  let exits = 0;
  for (let i = 0; i < 4000 && exits < 4; i++) {
    const goal = net.get(ride.roadId).kind === 'ramp' ? 0 : targetLat(net, ride, true);
    ride = { ...ride, lat: ride.lat + Math.max(-0.4, Math.min(0.4, goal - ride.lat)) };
    const moved = net.travel(ride, 2);
    for (const event of moved.events) {
      trip.record(event);
      if (event.kind === 'merge') exits++;
    }
    ride = moved.ride;
    if (i % 25 === 0) {
      net.prune(trip.roadIds(), ride, 1400);
      assert(net.has(ride.roadId), `чистка выбросила дорогу байка ${ride.roadId}`);
      for (const j of net.junctions) {
        assert(
          j.roads().every((road) => net.has(road.id)),
          'узел ссылается на выброшенную дорогу'
        );
      }
    }
  }
  assert(exits === 4, `четыре съезда подряд пройдены (${exits})`);
  assert(net.all().length <= 10, `сеть не копит дороги (${net.all().length})`);
}

/* ---------- Дороги не ложатся друг на друга ---------- */
{
  // Маршрут петляет: новая развязка попадает туда, где лежит ветка, мимо которой проехали.
  // Каждая сеть за заезд: любые две дороги делят место только через узел.
  const rides = ['exit', 'even', 'last-two'] as const;
  for (const mode of rides) {
    const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: MKAD, visits: zeros(), firstDiverge: 900 });
    let ride: Ride = { roadId: net.firstRoad().id, s: 0, lat: 0 };
    const trip = new Trip(ride);
    let known = '';
    for (let d = 0; d < ZONE_M * 12; d += 10) {
      const zone = net.zonesOf(ride.roadId).find((z) => z.endS > ride.s);
      const wantExit = !zone || mode === 'exit' || (mode === 'even' ? zone.zone % 2 === 0 : zone.zone % 4 > 1);
      const moved = net.travel({ ...ride, lat: targetLat(net, ride, wantExit) }, 10);
      for (const event of moved.events) trip.record(event);
      ride = moved.ride;
      if (d % 100 === 0) net.prune(trip.roadIds(), ride, 1400);
      const ids = net
        .all()
        .map((road) => road.id)
        .join();
      if (ids === known) continue;
      known = ids;
      for (const a of net.all())
        for (const b of net.all()) assert(overlapS(a, b) == null, `${mode}: ${a.describe()} лежит на ${b.describe()}`);
    }
  }
}

/* ---------- Сеть строит только байк ---------- */
{
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: MKAD, visits: zeros(), firstDiverge: 900 });
  const host = net.firstRoad();
  const before = net.describe();
  net.advance({ roadId: host.id, s: 0, lat: 0 }, host.to + 500);
  assert(net.describe() === before, 'advance машины или прогноза не кладёт развязок');
  net.travel({ roadId: host.id, s: 0, lat: 0 }, 5);
  assert(net.describe() !== before, 'байк подъехал — развязка положена');
}

/* ---------- Чистка смотрит вперёд сквозь дороги, которые уже оставлены ---------- */
{
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: MKAD, visits: zeros(), firstDiverge: 900 });
  const host = net.firstRoad();
  net.layInterchange(host.id);
  const ramp = net.all().find((road) => road.kind === 'ramp')!;
  const b = ramp.junctions.find((j) => j.kind === 'merge')?.roads()[0] ?? host;
  // Развязку шоссе B положили заранее, байк ещё на первом съезде.
  const known = new Set(net.all().map((road) => road.id));
  net.layInterchange(b.id);
  const laidAhead = net
    .all()
    .map((road) => road.id)
    .filter((id) => !known.has(id));
  assert(laidAhead.length === 2, 'развязка B: съезд и шоссе');
  // B уже в списке «оставить» — обход всё равно должен пройти сквозь него к его развязке.
  const dropped = net.prune(new Set([host.id, ramp.id, b.id]), { roadId: ramp.id, s: 300, lat: 0 }, 1400);
  assert(
    laidAhead.every((id) => net.has(id)),
    `развязка впереди не выброшена (выброшено ${dropped.join(',')})`
  );
}

/* ---------- Вантовый мост ---------- */
{
  const BRIDGE = biomeIndexOf('cable_bridge');
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: BRIDGE, visits: zeros() });
  const road = net.firstRoad();
  const plan = net.zonesOf(road.id)[0]!;
  const bridge = road.bridges[0]!;
  assert(road.bridges.length === 1 && bridge.to - bridge.from === 600, 'у шоссе моста пролёт 600 м');
  assert(plan.divergeS > bridge.to + 200, 'развязка стоит после моста');
  assert(
    road.bridgeWeight(bridge.from + 100) === 1 && road.bridgeWeight(bridge.from - 60) === 0,
    'на пролёте вес 1, на берегу 0'
  );
  assert(Math.abs(road.bridgeWeight(bridge.from - 25) - 0.5) < 1e-9, 'въезд на мост плавный');
  const city = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: biomeIndexOf('city'), visits: zeros() });
  assert(city.firstRoad().bridges.length === 0, 'у обычного шоссе моста нет');
}

/* ---------- План ---------- */
{
  const pair = biomeChoices(MKAD, zeros());
  assert(
    pair.straight !== pair.exit && pair.straight !== MKAD && pair.exit !== MKAD,
    'пара развилки — два других биома'
  );
  const tired = visitAfter(visitAfter(zeros(), pair.straight), pair.straight);
  const other = biomeChoices(MKAD, tired);
  assert(other.straight !== pair.straight, 'биом с двумя визитами уходит из левого слота');
  const stored = storePlan({ biome: MKAD, visits: visitAfter(zeros(), MKAD), odometer: 4200 });
  const back = readPlan({ roadPlan: JSON.parse(JSON.stringify(stored)) });
  assert(back.biome === MKAD && back.odometer === 4200 && back.visits[MKAD] === 1, 'новый план читается обратно');
  const legacy = readPlan({ currentBiome: 'forest', visitCounts: { forest: 2 }, biomeKm: 3.5 });
  assert(
    legacy.biome === biomeIndexOf('forest') && legacy.odometer === 3500 && legacy.visits[biomeIndexOf('forest')] === 2,
    'старое сохранение даёт биом, визиты и километраж'
  );
}

log('network ok');

/* ---------- Узлы живут в своих дорогах ---------- */
{
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: MKAD, visits: zeros(), firstDiverge: 900 });
  const host = net.firstRoad();
  net.layInterchange(host.id);
  const { diverge, merge, ramp, crossing } = net.zonesOf(host.id)[0]!.laid!;
  assert(host.junctions.includes(diverge) && host.junctions.includes(crossing), 'шоссе знает свой отход и мост');
  assert(ramp.junctions.includes(merge) && merge.host.junctions.includes(merge), 'съезд и шоссе B знают свой въезд');
  // Съезд — отдельное полотно только между клином и разгонной полосой.
  const span = ramp.drivable();
  assert(
    Math.abs(span.from - diverge.rampFrom) < 1e-9 && Math.abs(span.to - merge.rampEnd) < 1e-9,
    'полотно съезда: от клина до разгонной'
  );
  assert(host.drivable().from === 0 && host.drivable().to === host.to, 'шоссе — полотно целиком');
  // Пролёт: верхняя дорога видит его над точкой пересечения, нижняя — под ним.
  assert(host.overpassAt(crossing.overS) === crossing, 'пролёт над нижним шоссе');
  assert(host.overpassAt(crossing.overS + 300) == null, 'вдали от моста пролёта нет');
  assert(
    crossing.under.crossingAt(crossing.underS) === crossing && crossing.under.overpassAt(crossing.underS) == null,
    'нижнее шоссе под мостом, а не на пролёте'
  );
  // Большой шаг по соседней полосе проезжает мимо первого клина и не пропускает второй.
  const plan = net.zonesOf(host.id)[0]!;
  net.layInterchange(host.id);
  const next = net.zonesOf(host.id)[1]!;
  const from: Ride = { roadId: host.id, s: plan.goreS + 1, lat: 40 };
  const jumped = net.travel(from, next.goreS + 20 - from.s);
  assert(
    jumped.events.length === 1 && jumped.events[0]!.kind === 'diverge' && jumped.ride.roadId === next.laid!.ramp.id,
    `большой шаг не пропускает клин следующей развязки (${jumped.events.map((event) => event.kind).join(',')})`
  );
  // Снимок для отладки перечисляет все дороги и узлы.
  const dump = net.describe();
  assert(
    net.all().every((road) => dump.includes(road.id)) && dump.includes('diverge') && dump.includes('crossing'),
    'describe() видит всю сеть'
  );
}

/* ---------- Земля развязки не накрывает дороги, ушедшие вниз ---------- */
// Раньше квадрат был 1800 м: на краях шоссе снова шли волнами и проваливались под траву
// на 10–48 м, и байк ехал под землёй.
for (let biome = 0; biome < BIOMES.length; biome++) {
  if (!BIOMES[biome]!.route) continue;
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome, visits: zeros(), firstDiverge: 900 });
  const host = net.firstRoad();
  net.layInterchange(host.id);
  // Следующие развязки тоже кладутся: их дороги могут зайти в квадрат первой.
  for (const road of net.all()) if (road.kind === 'highway') net.layInterchange(road.id);
  const c = net.crossings().find((x) => x.over === host)!;
  const g = net.groundAround(c);
  const p = c.over.pose(c.overS);
  const inside = (q: { x: number; z: number }) => {
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    return Math.max(Math.abs(dx * p.fx + dz * p.fz), Math.abs(dx * p.rx + dz * p.rz)) < g.half;
  };
  for (const road of net.all()) {
    for (let s = road.from; s <= road.to; s += 2) {
      const q = road.pose(s);
      if (inside(q))
        assert(q.y >= g.y, `${BIOMES[biome]!.id}: ${road.id}@${s} на ${q.y.toFixed(2)} м — под землёй развязки`);
    }
  }
  const ramp = net.zonesOf(host.id)[0]!.laid!.ramp;
  for (let s = ramp.drivable().from; s <= ramp.drivable().to; s += 5) {
    assert(
      inside(ramp.pose(s)),
      `${BIOMES[biome]!.id}: земля развязки не накрывает съезд @${s.toFixed(0)} (полуширина ${g.half.toFixed(0)})`
    );
  }
}

/* ---------- Трафик видит вперёд через узлы ---------- */
{
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: 0, visits: zeros(), firstDiverge: 900 });
  const host = net.firstRoad();
  net.layInterchange(host.id);
  const zone = net.zonesOf(host.id)[0]!;
  const { ramp, merge } = zone.laid!;
  // Точка впереди: метры хода по кускам совпадают с тем, куда приедет машина.
  const reach = (from: Ride, look: number): void => {
    const path = net.lookAhead(from, look);
    const goal = net.advance(from, look).ride;
    const last = path[path.length - 1]!;
    assert(path.length === 2 && last.roadId === goal.roadId, `кусков ${path.length}, последний ${last.roadId}`);
    const metres = last.at + goal.s - last.s;
    // На клине съезд повёрнут к шоссе: у точек с разным lat метры расходятся сантиметров на тридцать.
    assert(Math.abs(metres - look) < 0.5, `до цели ${metres.toFixed(2)} м вместо ${look}`);
  };
  const onExit: Ride = { roadId: host.id, s: zone.goreS - 20, lat: 0 };
  reach({ ...onExit, lat: targetLat(net, onExit, true) }, 45);
  reach({ roadId: ramp.id, s: merge.rampEnd - 20, lat: 0 }, 45);
}

/* ---------- Старая ветка уступает место, но не исчезает рядом с байком ---------- */
{
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: MKAD, visits: zeros(), firstDiverge: 900 });
  const road = net.firstRoad();
  const { x, z, heading } = road.pose(700);
  const across = new RoadNetwork({
    start: { x: x - 700, z, heading: heading + Math.PI / 2 },
    biome: MKAD,
    visits: zeros(),
  }).firstRoad();
  const at = overlapS(road, across);
  assert(at != null && at > 600 && at < 800, `поперечное шоссе найдено (${at})`);
  const free = freeSpan(road, 200, [across]);
  assert(
    free != null && free.from === road.from && free.to < at! && free.to > at! - 20,
    'свободный кусок — до пересечения'
  );
  assert(freeSpan(road, at! + 6, [across]) == null, 'занятая точка свободного куска не даёт');
}

/* ---------- Развязка как место: одно правило для игры и полотна ---------- */
{
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: 0, visits: zeros(), firstDiverge: 900 });
  const host = net.firstRoad();
  net.layInterchange(host.id);
  const zone = net.zonesOf(host.id)[0]!;
  const ramp = net.zonesOf(host.id)[0]!.laid!.ramp;
  const merge = zone.laid!.merge;
  const b = merge.host;
  assert(!net.inJunction(host, 100), 'начало шоссе — не развязка');
  assert(
    net.inJunction(host, zone.goreS) && net.inJunction(host, host.crossings()[0]!.overS),
    'клин и мост — развязка'
  );
  assert(net.inJunction(ramp, 10) && net.inJunction(ramp, ramp.to - 10), 'весь съезд — развязка');
  assert(!net.inJunction(host, host.to + 50), 'за концом дороги — не развязка');
  const hostTo = merge.hostTo;
  assert(
    net.inJunction(b, hostTo - 5) && !net.inJunction(b, hostTo + 50),
    'на B развязка кончается с разгонной полосой'
  );
  assert(net.inJunction(b, hostTo + 50, 100), 'запас margin расширяет развязку');
  log('развязка как место: ok');
}

/* ---------- Горы (длинный серпантин) и плавный конец разгонной полосы ---------- */
{
  // В горах серпантин удлиняет путь > 240 м: divergeS и мост обязаны лежать точно на ровном участке.
  const MOUNTAIN = biomeIndexOf('mountain');
  const mnet = new RoadNetwork({
    start: { x: 0, z: 0, heading: 0 },
    biome: MOUNTAIN,
    visits: zeros(),
    firstDiverge: 1200,
  });
  const mh = mnet.firstRoad();
  mnet.layInterchange(mh.id);
  const mz = mnet.zonesOf(mh.id)[0]!;
  const { diverge, ramp, crossing } = mz.laid!;
  const pH = mh.embed(diverge.goreS, diverge.center(diverge.goreS));
  const pR = ramp.embed(diverge.rampFrom, 0);
  const gap = Math.hypot(pH.x - pR.x, pH.y - pR.y, pH.z - pR.z);
  assert(gap < 0.05, `горы: зазор между ходом и съездом на клине ${gap.toFixed(3)} м`);
  assert(Math.abs(mh.pose(mz.divergeS).heading) < 0.01, 'горы: отход развязки на прямом участке');
  assert(crossing.clearance() >= 7.4, `горы: просвет моста ${crossing.clearance().toFixed(2)} м`);

  // На конце разгонной полосы (bMergeS) правая кромка B сходится без ступеньки на всех 4 типах развязок.
  for (let zone = 0; zone < 4; zone++) {
    const net = new RoadNetwork({
      start: { x: 0, z: 0, heading: 0 },
      biome: 0,
      visits: zeros(),
      zone,
      firstDiverge: 500,
    });
    const host = net.firstRoad();
    net.layInterchange(host.id);
    const { b, merge } = net.zonesOf(host.id)[0]!.laid!;
    const step = Math.abs(b.section(merge.hostTo - 0.05).right - b.section(merge.hostTo + 0.05).right);
    assert(step < 0.01, `зона ${zone}: ступенька в конце разгонной полосы ${step.toFixed(4)} м`);
    const slope = (b.section(merge.hostTo - 3).right - b.section(merge.hostTo).right) / 3;
    assert(slope < 0.05, `зона ${zone}: разгонная полоса сходит углом, ${slope.toFixed(2)} м на метр`);
  }
  log('горы и конец разгонной: ok');
}

/* ---------- Журнал: реплей собирает ту же сеть и тот же маршрут ---------- */
{
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: 0, visits: zeros(), firstDiverge: 900 });
  let ride: Ride = { roadId: net.firstRoad().id, s: 0, lat: 0 };
  const trip = new Trip(ride);
  const track: { odo: number; x: number; z: number }[] = [];
  const LENGTH = 16000;
  let whole = 0;
  let dropped = 0;
  for (let odo = 0; odo < LENGTH; odo += 5) {
    // Съезд, съезд, прямо: путь длиннее памяти живой поездки, старые дороги чистятся по дороге.
    const goal = targetLat(net, ride, Math.floor(odo / 2000) % 3 !== 2);
    const moved = net.travel({ ...ride, lat: ride.lat + Math.max(-0.8, Math.min(0.8, goal - ride.lat)) }, 5);
    for (const event of moved.events) trip.record(event);
    ride = moved.ride;
    if (odo % 100 === 0) dropped += net.prune(trip.roadIds(), ride, 1400).length;
    if (odo === LENGTH / 2) whole = net.log.length;
    if (odo >= LENGTH / 2) track.push({ odo: odo + 5, ...net.poseOf({ ...ride, lat: 0 }) });
  }
  assert(dropped > 0 && trip.trace().length > 5, `в заезде есть чистка (${dropped}) и длинный путь`);
  const again = RoadNetwork.rebuild(net.start, net.log, whole, new Set(trip.trace().map((leg) => leg.roadId)));
  const route = new RouteView();
  route.build(again, Trip.retrace(trip.trace()), ride, LENGTH, 480);
  let off = 0;
  for (const { odo, x, z } of track) {
    const p = route.embed(odo, 0);
    off = Math.max(off, Math.hypot(p.x - x, p.z - z));
  }
  // На клине точка маршрута — проекция на съезд: доли метра на самом стыке.
  assert(off < 0.3, `маршрут по журналу ушёл от заезда на ${off.toFixed(2)} м`);
  log('журнал сети: ok');
}

import { assert, log } from '../check.ts';
/**
 * Маршрут по одометру (RouteView) и пройденный путь (Trip).
 *
 * Главный договор: на стыке двух дорог маршрута мировая точка не прыгает.
 * Вся игра (полотно, трафик, камера, декор) ставит объекты через
 * одометр + lat и переносит lat между участками через carry(). Если здесь
 * ошибка — на стыке съезда всё разъезжается, хотя сеть сама по себе верна.
 */
import { BIOMES, biomeIndexOf } from '../world/biomes.ts';
import { RAMP_LANE_WIDTH } from './auxLanes.ts';
import { RoadNetwork } from './network.ts';
import type { Ride } from './network.ts';
import { RouteView } from './route.ts';
import { Trip } from './trip.ts';

const zeros = (): number[] => BIOMES.map(() => 0);
const MKAD = biomeIndexOf('mkad');
const AHEAD = 480;

/** Сеть и байк перед отходом развязки; lat — в полосе торможения или в своей полосе. */
function beforeGore(wantExit: boolean): { net: RoadNetwork; trip: Trip; ride: Ride; odo: number } {
  const net = new RoadNetwork({ start: { x: 0, z: 0, heading: 0 }, biome: MKAD, visits: zeros(), firstDiverge: 900 });
  const host = net.firstRoad();
  net.layInterchange(host.id);
  const diverge = net.zonesOf(host.id)[0]!.laid!.diverge;
  const s = diverge.goreS - 40;
  const sec = host.section(s);
  // Прогноз «если руль не трогать»: lat берётся у носа клина, где полоса уже ушла вбок.
  const aux = host.section(diverge.goreS - 0.5).lanes.find((lane) => lane.aux === 'decel')!;
  const core = sec.lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
  const lat = wantExit ? aux.offset : (core[0]?.offset ?? 0);
  const ride: Ride = { roadId: host.id, s, lat };
  const trip = new Trip({ roadId: host.id, s: 0, lat });
  return { net, trip, ride, odo: s };
}

/** Участки маршрута стыкуются без зазоров и нахлёстов. */
function assertContiguous(route: RouteView, tag: string): void {
  const legs = route.all();
  for (let i = 1; i < legs.length; i++) {
    const a = legs[i - 1]!;
    const b = legs[i]!;
    assert(
      Math.abs(a.odoTo - b.odoFrom) < 1e-6,
      `${tag}: участки ${a.road.id}→${b.road.id} не стыкуются (${a.odoTo} / ${b.odoFrom})`
    );
  }
  assert(legs[legs.length - 1]!.odoTo === Infinity, `${tag}: последний участок открыт вперёд`);
}

/** На каждом стыке точка с lat до стыка и перенесённым lat после совпадает в мире. */
function assertSeamsHold(route: RouteView, lat: number, tag: string): number {
  let worst = 0;
  for (const leg of route.all().slice(1)) {
    const at = leg.odoFrom;
    const before = route.embed(at - 1e-3, lat);
    const after = route.embed(at + 1e-3, route.carry(lat, at - 1e-3, at + 1e-3));
    worst = Math.max(worst, Math.hypot(after.x - before.x, after.z - before.z));
  }
  assert(worst < 0.05, `${tag}: мировая точка прыгает на стыке на ${worst.toFixed(3)} м`);
  return worst;
}

/* ---------- Прогноз впереди зависит от того, где байк стоит ---------- */
{
  const exit = beforeGore(true);
  const route = new RouteView();
  route.build(exit.net, exit.trip, exit.ride, exit.odo, AHEAD);
  assertContiguous(route, 'на съезд');
  assert(
    route.all().some((leg) => leg.road.kind === 'ramp'),
    'в полосе торможения впереди на маршруте съезд'
  );
  const worstExit = assertSeamsHold(route, exit.ride.lat, 'на съезд');

  const straight = beforeGore(false);
  const route2 = new RouteView();
  route2.build(straight.net, straight.trip, straight.ride, straight.odo, AHEAD);
  assertContiguous(route2, 'прямо');
  assert(!route2.all().some((leg) => leg.road.kind === 'ramp'), 'в своей полосе съезда на маршруте нет');

  log(`route: стыки держатся (худший ${worstExit.toFixed(4)} м)`);
}

/* ---------- carry: перенос lat туда и обратно — тождество ---------- */
{
  const { net, trip, ride, odo } = beforeGore(true);
  const route = new RouteView();
  route.build(net, trip, ride, odo, AHEAD);
  const seam = route.all()[1]!.odoFrom;
  for (const lat of [-3, 0, 2.5, 7.1]) {
    const there = route.carry(lat, seam - 10, seam + 10);
    const back = route.carry(there, seam + 10, seam - 10);
    assert(Math.abs(back - lat) < 1e-9, `carry туда-обратно возвращает lat (${lat} → ${back})`);
  }
  assert(route.carry(4, seam - 20, seam - 10) === 4, 'на одном участке carry ничего не меняет');
  // section и biome в точке берутся у дороги этого участка.
  const hit = route.at(seam + 5);
  assert(
    hit.road === route.all()[1]!.road && Math.abs(hit.s - (route.all()[1]!.sFrom + 5)) < 1e-9,
    'at(): дорога и s участка'
  );
}

/* ---------- Проезд через съезд: позади на маршруте пройденные дороги ---------- */
{
  const { net, trip, ride: start } = beforeGore(true);
  let ride = { ...start };
  let odo = start.s;
  const route = new RouteView();
  const kinds = new Set<string>();
  let worst = 0;
  for (let i = 0; i < 600; i++) {
    const sec = net.get(ride.roadId).section(ride.s);
    const aux = sec.lanes.find((lane) => lane.aux != null);
    const goal = net.get(ride.roadId).kind === 'ramp' ? 0 : aux ? aux.offset : ride.lat;
    ride = { ...ride, lat: ride.lat + Math.max(-0.3, Math.min(0.3, goal - ride.lat)) };
    const moved = net.advance(ride, 2);
    for (const event of moved.events) {
      trip.record(event);
      kinds.add(event.kind);
    }
    ride = moved.ride;
    odo += 2;
    route.build(net, trip, ride, odo, AHEAD);
    assertContiguous(route, `шаг ${i}`);
    // Байк на маршруте там же, где на сети.
    const onRoute = route.embed(odo, ride.lat);
    const onNet = net.poseOf(ride);
    worst = Math.max(worst, Math.hypot(onRoute.x - onNet.x, onRoute.z - onNet.z));
  }
  assert(kinds.has('diverge') && kinds.has('merge'), `съезд пройден целиком (${[...kinds].join(',')})`);
  assert(worst < 1e-6, `точка байка на маршруте и на сети совпадает (расхождение ${worst})`);
  const kindsBehind = route.all().map((leg) => leg.road.kind);
  assert(
    kindsBehind.includes('ramp') && kindsBehind.filter((k) => k === 'highway').length >= 2,
    'позади на маршруте A, съезд и B'
  );
}

/* ---------- Нос клина: переход не двигает точку ни при каком lat ---------- */
{
  // Съезд у клина уже повёрнут к шоссе: постоянная поправка s и lat давала скачок 17–30 см.
  const { net } = beforeGore(true);
  const host = net.firstRoad();
  const diverge = net.zonesOf(host.id)[0]!.laid!.diverge;
  const center = diverge.center(diverge.goreS);
  let worst = 0;
  for (const lat of [center - 2, center - 1, center, center + 1, center + 2]) {
    const h = diverge.handoffAt(lat);
    const a = host.embed(h.fromS, lat);
    const b = diverge.ramp.embed(h.toS, lat + h.shift);
    worst = Math.max(worst, Math.hypot(b.x - a.x, b.z - a.z));
  }
  assert(worst < 0.01, `переход на клине сдвигает точку на ${worst.toFixed(3)} м`);
  // Кромки полосы торможения на носу клина лежат на кромках съезда: разметка и отбойник без уступа.
  for (const [lat, side] of [
    [diverge.lane.inner(diverge.goreS), -1],
    [diverge.lane.outer(diverge.goreS), 1],
  ] as const) {
    const off = lat + diverge.handoffAt(lat).shift - side * RAMP_LANE_WIDTH * 0.5;
    assert(Math.abs(off) < 0.005, `кромка съезда на клине сдвинута на ${off.toFixed(3)} м`);
  }
  // Вход на съезд по оси полосы и «отрезок полотна» съезда согласованы.
  assert(
    Math.abs(diverge.ramp.drivable().from - diverge.handoff.toS) < 1e-9,
    'полотно съезда начинается там, куда ведёт переход'
  );

  // embedCarried переносит точку на повёрнутом стыке без скачка даже для далёких lat камеры/взгляда.
  const route = new RouteView();
  const { trip, ride, odo } = beforeGore(true);
  route.build(net, trip, ride, odo, AHEAD);
  const seam = route.all()[1]!.odoFrom;
  for (const offset of [-9, -5, -2, 0, 2]) {
    const camLat = ride.lat + offset;
    const before = route.embedCarried(odo, camLat, seam - 1e-3);
    const after = route.embedCarried(odo, camLat, seam + 1e-3);
    const jump = Math.hypot(after.x - before.x, after.z - before.z);
    assert(jump < 0.02, `embedCarried прыгает на стыке при offset=${offset}: ${jump.toFixed(4)} м`);
  }
}

log('route ok');

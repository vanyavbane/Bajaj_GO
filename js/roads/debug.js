/* =========================================================================
 * ДОРОГИ: ОТЛАДКА
 * -------------------------------------------------------------------------
 * Снимок всего, что нужно, чтобы понять «где байк и почему»: поездка,
 * маршрут по участкам, сечение под байком, ближайшая развязка, сеть
 * с узлами и последние чистки. В консоли: __bajaj.roads() или
 * console.log(__bajaj.roads().text).
 * ========================================================================= */
import { G } from '../state.js';
import { interchange } from './junctions.js';
import { world } from './world.js';

const round = (v, k = 1) => Math.round(v * 10 ** k) / 10 ** k;

/** Последние чистки сети: что выброшено и откуда. */
export const pruneLog = [];

export function logPrune(entry) {
  pruneLog.push(entry);
  if (pruneLog.length > 10) pruneLog.shift();
}

export function snapshot() {
  const { net, route, ride } = world;
  if (!net || !ride) return { text: 'сеть ещё не построена' };
  const road = net.get(ride.roadId);
  const sec = road.section(ride.s);
  const ix = interchange();
  const legs = route.all().map((leg) => ({
    road: leg.road.id,
    kind: leg.road.kind,
    odo: [round(leg.odoFrom, 0), round(leg.odoTo, 0)],
    s: round(leg.sFrom, 0),
  }));
  const data = {
    odo: round(G.playerS ?? 0),
    ride: { road: ride.roadId, kind: road.kind, s: round(ride.s), lat: round(ride.lat, 2) },
    section: {
      left: round(sec.left, 2),
      right: round(sec.right, 2),
      coreRight: round(sec.coreRight, 2),
      lanes: sec.lanes.map((lane) => `${lane.direction}${lane.aux ? ':' + lane.aux : ''}@${round(lane.offset, 2)}`),
    },
    limits: { min: round(G.roadEdgeMin ?? 0, 2), max: round(G.roadEdgeMax ?? 0, 2) },
    interchange: ix && {
      straight: ix.straight,
      exit: ix.exit,
      divergeIn: round(ix.divergeIn, 0),
      goreIn: round(ix.goreIn, 0),
      exiting: ix.exiting,
      laid: !!ix.ramp,
    },
    legs,
    version: world.version,
    pruneLog: pruneLog.slice(-3),
  };
  const text = [
    `одометр ${data.odo} · ${road.describe()} · s ${data.ride.s} lat ${data.ride.lat}`,
    `сечение ${data.section.left}..${data.section.right} · полосы ${data.section.lanes.join(' ')}`,
    `руль ${data.limits.min}..${data.limits.max}`,
    ix ? `развязка: до отхода ${data.interchange.divergeIn} м, до клина ${data.interchange.goreIn} м, ${ix.exiting ? 'на съезд' : 'прямо'}${ix.ramp ? '' : ' (не положена)'}` : 'развязок впереди нет',
    'маршрут: ' + legs.map((l) => `${l.road}[${l.odo[0]}..${l.odo[1]}]`).join(' → '),
    'сеть:',
    net.describe(),
  ].join('\n');
  return { ...data, text };
}

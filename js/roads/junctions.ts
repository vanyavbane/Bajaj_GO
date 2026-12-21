/* =========================================================================
 * ДОРОГИ: РАЗВЯЗКИ НА МАРШРУТЕ
 * -------------------------------------------------------------------------
 * Ближайшая развязка впереди (для баннера и указателя), зоны развязок,
 * куда не ставят трамплины, ремонт и остановки, и вантовый мост.
 * Вопросы задаются дороге под точкой: она знает свои узлы.
 * ========================================================================= */
import type { RoadNetwork } from '../engine/road/network.js';
import type { Road } from '../engine/road/road.js';
import { G } from '../state.js';
import { world } from './world.js';

type NetworkZone = ReturnType<RoadNetwork['zonesOf']>[number];

export interface UpcomingInterchange {
  zone: NetworkZone;
  straight: number;
  exit: number;
  divergeIn: number;
  goreIn: number;
  /** Байк сейчас идёт на съезд: впереди на маршруте лежит съезд этой развязки. */
  exiting: boolean;
  /** Шоссе развязки и s клина на нём: указатель на носу клина ставится по ним. */
  host: Road;
  goreS: number;
  /** Съезд и s клина на нём, если развязка уже положена. */
  ramp: Road | null;
  rampGoreS: number;
}

/** Ближайшая развязка впереди на маршруте: пара биомов и сколько до отхода. */
export function interchange(): UpcomingInterchange | null {
  const { net, route } = world;
  if (!net) return null;
  const zones = route.all().flatMap((leg) => net.zonesOf(leg.road.id).map((zone) => ({ leg, zone })));
  for (const { leg, zone } of zones) {
    // Одометр точки шоссе на этом участке маршрута.
    const odoAt = (s: number) => leg.odoFrom + (s - leg.sFrom);
    const gore = odoAt(zone.goreS);
    // За концом участка шоссе маршрута нет: байк уходит с него на съезд раньше.
    if (gore < G.playerS || gore > leg.odoTo + 1) continue;
    const onRamp = route.all().some((l) => l.road.kind === 'ramp' && l.odoFrom <= gore + 1 && l.odoTo > gore);
    return {
      zone,
      straight: zone.choice.straight,
      exit: zone.choice.exit,
      divergeIn: odoAt(zone.divergeS) - G.playerS,
      goreIn: gore - G.playerS,
      exiting: onRamp,
      host: leg.road,
      goreS: zone.goreS,
      ramp: zone.laid?.ramp ?? null,
      rampGoreS: zone.ix.goreS,
    };
  }
  return null;
}

/**
 * Точка маршрута внутри развязки: полоса торможения, съезд, разгонная полоса,
 * мост и его горб. Трамплины, эстакады, ремонт и остановки сюда не ставятся.
 */
export function nearJunction(s: number, margin = 0): boolean {
  if (!world.net) return false;
  const hit = world.route.at(s);
  // Правило в движке (RoadNetwork.inJunction): за концом дороги — не развязка, иначе,
  // когда прогноз кончается съездом, всё, что ищет место вне развязки, уходит вперёд без конца.
  return world.net.inJunction(hit.road, hit.s, margin);
}

/**
 * Точка маршрута у моста над другой дорогой: в пределах её ширины плюс margin.
 * Здесь не ставят дома и щиты, чтобы с моста было видно нижнее шоссе.
 */
export function nearCrossing(s: number, margin = 0): boolean {
  const hit = world.route.at(s);
  return hit.road.crossingAt(hit.s, margin) != null;
}

/** Вес вантового моста под маршрутом в точке s: 0 на берегу, 1 на пролёте. */
export function bridgeWeight(s: number): number {
  const hit = world.route.at(s);
  return hit.road.bridgeWeight(hit.s);
}

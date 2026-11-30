/* =========================================================================
 * ДОРОГИ: РАЗВЯЗКИ НА МАРШРУТЕ
 * -------------------------------------------------------------------------
 * Ближайшая развязка впереди (для баннера и указателя), зоны развязок,
 * куда не ставят трамплины, ремонт и остановки, и вантовый мост.
 * Вопросы задаются дороге под точкой: она знает свои узлы.
 * ========================================================================= */
import { G } from '../state.js';
import { world } from './world.js';

/** Ближайшая развязка впереди на маршруте: пара биомов и сколько до отхода. */
export function interchange() {
  const { net, route } = world;
  for (const leg of route.all()) {
    const zone = net.zoneOf(leg.road.id);
    if (!zone) continue;
    // Одометр точки шоссе на этом участке маршрута.
    const odoAt = (s) => leg.odoFrom + (s - leg.sFrom);
    const gore = odoAt(zone.goreS);
    if (gore < G.playerS) continue;
    const onRamp = route.all().some((l) => l.road.kind === 'ramp' && l.odoFrom <= gore + 1 && l.odoTo > gore);
    return {
      zone,
      straight: zone.choice.straight,
      exit: zone.choice.exit,
      divergeIn: odoAt(zone.divergeS) - G.playerS,
      goreIn: gore - G.playerS,
      /** Байк сейчас идёт на съезд: впереди на маршруте лежит съезд этой развязки. */
      exiting: onRamp,
      /** Шоссе развязки и s клина на нём: указатель на носу клина ставится по ним. */
      host: leg.road,
      goreS: zone.goreS,
      /** Съезд и s клина на нём, если развязка уже положена. */
      ramp: leg.road.divergeHere()?.ramp ?? null,
      rampGoreS: zone.ix.rampGoreS,
    };
  }
  return null;
}

/**
 * Точка маршрута внутри развязки: полоса торможения, съезд, разгонная полоса,
 * мост и его горб. Трамплины, эстакады, ремонт и остановки сюда не ставятся.
 */
export function nearJunction(s, margin = 0) {
  const hit = world.route.at(s);
  // За концом последней известной дороги маршрута ничего не известно — это не
  // развязка. Иначе, когда прогноз кончается съездом, «развязкой» была бы вся даль,
  // и всё, что ищет место вне развязки, уходило бы вперёд без конца.
  if (hit.s > hit.road.length) return false;
  if (hit.road.kind === 'ramp') return true;
  const zone = world.net.zoneOf(hit.road.id);
  if (zone) {
    const span = zone.span(margin);
    if (hit.s >= span.from && hit.s <= span.to) return true;
  }
  // На B развязка — от моста до конца разгонной полосы.
  const merge = hit.road.mergeHere();
  if (merge && hit.s <= merge.hostTo + margin) return true;
  for (const c of hit.road.crossings()) {
    const at = c.over === hit.road ? c.overS : c.underS;
    if (Math.abs(hit.s - at) < 60 + margin) return true;
  }
  return false;
}

/**
 * Точка маршрута у моста над другой дорогой: в пределах её ширины плюс margin.
 * Здесь не ставят дома и щиты, чтобы с моста было видно нижнее шоссе.
 */
export function nearCrossing(s, margin = 0) {
  const hit = world.route.at(s);
  return hit.road.crossingAt(hit.s, margin) != null;
}

/** Вес вантового моста под маршрутом в точке s: 0 на берегу, 1 на пролёте. */
export function bridgeWeight(s) {
  const hit = world.route.at(s);
  return hit.road.bridgeWeight(hit.s);
}

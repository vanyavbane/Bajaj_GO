/**
 * Маршрут игрока как одна линия: одометр → (дорога, s на ней).
 *
 * Вся игра меряет путь одометром G.playerS: трафик, декор, трамплины, заказы.
 * Маршрут склеивает участки дорог: позади — то, что байк проехал (Trip),
 * впереди — куда приведёт сеть, если руль не трогать (RoadNetwork.advance).
 * Пока байк в полосе торможения, впереди уже съезд; ушёл обратно — снова прямо.
 *
 * Смещение lat на каждом участке — в кадре его дороги. Метр дороги — метр одометра.
 * Решать «на ленте байк или нет» больше не нужно: на каждом участке ровно одна дорога.
 */

import type { Ride, RoadNetwork } from './network.ts';
import type { PathPoint, PathPose } from './path.ts';
import type { BiomeMix, Road, Section } from './road.ts';
import type { Trip } from './trip.ts';

export interface RouteLeg {
  road: Road;
  /** Одометр начала участка. */
  odoFrom: number;
  /** Одометр конца участка. Infinity у последнего. */
  odoTo: number;
  /** s на дороге в начале участка. */
  sFrom: number;
  /** На стыке с прошлым участком: lat здесь = lat там + shiftIn. У первого 0. */
  shiftIn: number;
}

export interface RouteHit {
  road: Road;
  s: number;
  leg: RouteLeg;
}

export class RouteView {
  private legs: RouteLeg[] = [];

  /**
   * Пересобирает участки вокруг байка. `odo` — одометр байка, `ride` — где он на сети.
   * Впереди предсказание на `ahead` метров, позади — пройденные дороги.
   */
  build(net: RoadNetwork, trip: Trip, ride: Ride, odo: number, ahead: number): void {
    const legs: RouteLeg[] = [];
    // Позади: пройденные дороги, от текущей назад.
    const history = trip.history();
    const cur = history[history.length - 1];
    if (!cur || cur.roadId !== ride.roadId) throw new Error('Маршрут: Trip не совпадает с ride');
    let odoFrom = odo - (ride.s - cur.entryS);
    legs.push({ road: net.get(ride.roadId), odoFrom, odoTo: Infinity, sFrom: cur.entryS, shiftIn: 0 });
    for (let i = history.length - 2; i >= 0; i--) {
      const leg = history[i];
      if (!leg || !net.has(leg.roadId)) break;
      const length = leg.exitS - leg.entryS;
      (legs[0] as RouteLeg).shiftIn = leg.shiftOut;
      legs.unshift({
        road: net.get(leg.roadId),
        odoFrom: odoFrom - length,
        odoTo: odoFrom,
        sFrom: leg.entryS,
        shiftIn: 0,
      });
      odoFrom -= length;
    }
    // Впереди — куда ведёт сеть. hold — стык для lat до увода полосы.
    const next = net.advance(ride, ahead);
    let last = legs[legs.length - 1] as RouteLeg;
    for (const event of next.events) {
      const odoAt = last.odoFrom + (event.fromS - last.sFrom);
      last.odoTo = odoAt;
      last = {
        road: net.get(event.to),
        odoFrom: odoAt,
        odoTo: Infinity,
        sFrom: event.hold.toS,
        shiftIn: event.hold.shift,
      };
      legs.push(last);
    }
    this.legs = legs;
  }

  /** Участки маршрута, от старых к новым. */
  all(): readonly RouteLeg[] {
    return this.legs;
  }

  private indexAt(odo: number): number {
    for (let i = this.legs.length - 1; i >= 0; i--) {
      if (odo >= (this.legs[i] as RouteLeg).odoFrom) return i;
    }
    return 0;
  }

  /**
   * Переводит смещение из кадра дороги в точке `fromOdo` в кадр дороги в точке `toOdo`.
   * Камера позади байка после съезда ещё на шоссе: lat байка надо сдвинуть в кадр шоссе.
   */
  carry(lat: number, fromOdo: number, toOdo: number): number {
    const a = this.indexAt(fromOdo);
    const b = this.indexAt(toOdo);
    let out = lat;
    if (b > a) for (let i = a + 1; i <= b; i++) out += (this.legs[i] as RouteLeg).shiftIn;
    else for (let i = a; i > b; i--) out -= (this.legs[i] as RouteLeg).shiftIn;
    return out;
  }

  at(odo: number): RouteHit {
    const legs = this.legs;
    let leg = legs[0];
    if (!leg) throw new Error('Маршрут пуст: сначала build()');
    for (let i = legs.length - 1; i >= 0; i--) {
      const item = legs[i] as RouteLeg;
      if (odo >= item.odoFrom) {
        leg = item;
        break;
      }
    }
    return { road: leg.road, s: leg.sFrom + (odo - leg.odoFrom), leg };
  }

  pose(odo: number): PathPose {
    const hit = this.at(odo);
    return hit.road.pose(hit.s);
  }

  embed(odo: number, lat: number): PathPoint {
    const hit = this.at(odo);
    return hit.road.embed(hit.s, lat);
  }

  section(odo: number): Section {
    const hit = this.at(odo);
    return hit.road.section(hit.s);
  }

  biome(odo: number): BiomeMix {
    const hit = this.at(odo);
    return hit.road.biome(hit.s);
  }

  /** Одометр, где дорога маршрута меняется после `odo`. Infinity, если впереди та же дорога. */
  nextSeam(odo: number): number {
    for (const leg of this.legs) if (leg.odoTo > odo) return leg.odoTo;
    return Infinity;
  }
}

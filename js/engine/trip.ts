/**
 * Маршрут игрока: по каким дорогам он уже проехал.
 * Камере и всему, что смотрит «на N метров назад», нужна точка на прошлой
 * дороге: после съезда камера ещё стоит на шоссе A, а байк уже на R.
 * Вперёд смотрит сама сеть: RoadNetwork.advance на копии ride.
 *
 * Одометр — пройденные метры. Он не прыгает на переходах:
 * на шоссе и на съезде метр дороги — это метр пути.
 */

import type { HandoffEvent, Ride, RoadNetwork } from './network.ts';
import type { PathPoint } from './path.ts';

export interface TripLeg {
  roadId: string;
  /** s на этой дороге, где на неё въехали. */
  entryS: number;
  /** s, где с неё ушли. Infinity, пока это текущая дорога. */
  exitS: number;
  /** lat на следующей дороге = lat на этой + shift. */
  shiftOut: number;
}

/** Сколько прошлых дорог помнить. Камере хватает одной, отладке — нескольких. */
const KEEP_LEGS = 4;

export class Trip {
  private readonly net: RoadNetwork;
  private readonly legs: TripLeg[];

  constructor(net: RoadNetwork, ride: Ride) {
    this.net = net;
    this.legs = [{ roadId: ride.roadId, entryS: ride.s, exitS: Infinity, shiftOut: 0 }];
  }

  /** Отмечает переход, который вернул RoadNetwork.advance. */
  record(event: HandoffEvent): void {
    const cur = this.legs[this.legs.length - 1];
    if (!cur || cur.roadId !== event.from) return;
    cur.exitS = event.fromS;
    cur.shiftOut = event.shift;
    this.legs.push({ roadId: event.to, entryS: event.toS, exitS: Infinity, shiftOut: 0 });
    while (this.legs.length > KEEP_LEGS) this.legs.shift();
  }

  /** Пройденные дороги, от старых к текущей. Последняя — та, где байк сейчас. */
  history(): readonly Readonly<TripLeg>[] {
    return this.legs;
  }

  /** Дороги маршрута, от старых к текущей. Их нельзя выбрасывать из сети. */
  roadIds(): Set<string> {
    return new Set(this.legs.map((leg) => leg.roadId));
  }

  /**
   * Точка на `back` метров позади ride по пройденному маршруту, с тем же
   * боковым местом байка. Если прошлой дороги уже нет, берётся начало текущей.
   */
  behind(ride: Ride, back: number): PathPoint {
    let remaining = back;
    let lat = ride.lat;
    let s = ride.s;
    for (let i = this.legs.length - 1; i >= 0; i--) {
      const leg = this.legs[i] as TripLeg;
      const road = this.net.has(leg.roadId) ? this.net.get(leg.roadId) : null;
      if (!road) break;
      if (s - remaining >= leg.entryS || i === 0) return road.embed(s - remaining, lat);
      remaining -= s - leg.entryS;
      const prev = this.legs[i - 1];
      if (!prev || !this.net.has(prev.roadId)) return road.embed(leg.entryS, lat);
      lat -= prev.shiftOut;
      s = prev.exitS;
    }
    return this.net.get(ride.roadId).embed(ride.s - back, ride.lat);
  }

  /** Точка на `ahead` метров впереди: куда приведёт дорога, если руль не трогать. */
  ahead(ride: Ride, ahead: number): PathPoint {
    const next = this.net.advance(ride, ahead).ride;
    return this.net.get(next.roadId).embed(next.s, next.lat);
  }
}

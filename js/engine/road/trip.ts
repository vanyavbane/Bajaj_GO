/**
 * Маршрут игрока: по каким дорогам он уже проехал.
 * Камере и всему, что смотрит «на N метров назад», нужна точка на прошлой
 * дороге: после съезда камера ещё стоит на шоссе A, а байк уже на R.
 * Сам Trip только помнит: точки позади и впереди отдаёт маршрут (RouteView).
 *
 * Одометр — пройденные метры. Он не прыгает на переходах:
 * на шоссе и на съезде метр дороги — это метр пути.
 */

import type { HandoffEvent, Ride } from './network.ts';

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
  private legs: TripLeg[];
  /** Весь путь с начала заезда: по нему реплей повторяет маршрут. */
  private path: TripLeg[];

  constructor(ride: Ride) {
    this.legs = [{ roadId: ride.roadId, entryS: ride.s, exitS: Infinity, shiftOut: 0 }];
    this.path = [...this.legs];
  }

  /** Поездка, которая помнит весь записанный путь. */
  static retrace(path: readonly TripLeg[]): Trip {
    const first = path[0];
    if (!first) throw new Error('Trip: пустой путь');
    const trip = new Trip({ roadId: first.roadId, s: first.entryS, lat: 0 });
    trip.legs = path.map((leg) => ({ ...leg }));
    trip.path = trip.legs;
    return trip;
  }

  /** Копия всего пути. */
  trace(): TripLeg[] {
    return this.path.map((leg) => ({ ...leg }));
  }

  /** Отмечает переход, который вернул RoadNetwork.advance. */
  record(event: HandoffEvent): void {
    const cur = this.legs[this.legs.length - 1];
    if (!cur || cur.roadId !== event.from) return;
    cur.exitS = event.fromS;
    cur.shiftOut = event.shift;
    const next: TripLeg = { roadId: event.to, entryS: event.toS, exitS: Infinity, shiftOut: 0 };
    this.legs.push(next);
    this.path.push(next);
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
}

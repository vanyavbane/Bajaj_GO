/**
 * Маршрут игрока как одна линия: одометр → (дорога, s на ней).
 *
 * Вся игра меряет путь одометром G.playerS: трафик, декор, трамплины, заказы.
 * Маршрут склеивает участки дорог: позади — то, что байк проехал (Trip),
 * впереди — куда приведёт сеть, если руль не трогать (RoadNetwork.lookAhead).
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
    // Впереди — куда ведёт сеть. Те же участки видит машина, когда ищет, кто перед ней.
    let last = legs[legs.length - 1] as RouteLeg;
    let lat = ride.lat;
    for (const next of net.lookAhead(ride, ahead).slice(1)) {
      last.odoTo = odo + next.at;
      last = {
        road: net.get(next.roadId),
        odoFrom: last.odoTo,
        odoTo: Infinity,
        sFrom: next.s,
        shiftIn: next.lat - lat,
      };
      lat = next.lat;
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

  /**
   * Мировая точка на маршруте в `toOdo` с боковым смещением `lat`, заданным в кадре `fromOdo`.
   * В отличие от `embed(toOdo, carry(lat, fromOdo, toOdo))`, на каждом стыке выполняет точный
   * жёсткий перенос координат между повёрнутыми осями дорог, поэтому ни камера позади,
   * ни точка взгляда впереди не прыгают при пересечении повёрнутого носа клина.
   */
  embedCarried(fromOdo: number, lat: number, toOdo: number): PathPoint {
    const a = this.indexAt(fromOdo);
    const b = this.indexAt(toOdo);
    const targetLeg = this.legs[b] as RouteLeg;
    if (a === b) return targetLeg.road.embed(targetLeg.sFrom + (toOdo - targetLeg.odoFrom), lat);

    let curLat = lat;
    let sOffset = 0;
    if (b > a) {
      for (let i = a + 1; i <= b; i++) {
        const prev = this.legs[i - 1] as RouteLeg;
        const next = this.legs[i] as RouteLeg;
        const seamOdo = next.odoFrom;
        const prevS = prev.sFrom + (seamOdo - prev.odoFrom) + sOffset;
        const pt = prev.road.embed(prevS, curLat);
        const np = next.road.pose(next.sFrom);
        const dx = pt.x - np.x;
        const dz = pt.z - np.z;
        sOffset = dx * np.fx + dz * np.fz;
        curLat = dx * np.rx + dz * np.rz;
      }
    } else {
      for (let i = a; i > b; i--) {
        const cur = this.legs[i] as RouteLeg;
        const prev = this.legs[i - 1] as RouteLeg;
        const seamOdo = cur.odoFrom;
        const pt = cur.road.embed(cur.sFrom + sOffset, curLat);
        const prevS = prev.sFrom + (seamOdo - prev.odoFrom);
        const pp = prev.road.pose(prevS);
        const dx = pt.x - pp.x;
        const dz = pt.z - pp.z;
        sOffset = dx * pp.fx + dz * pp.fz;
        curLat = dx * pp.rx + dz * pp.rz;
      }
    }
    return targetLeg.road.embed(targetLeg.sFrom + (toOdo - targetLeg.odoFrom) + sOffset, curLat);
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
}

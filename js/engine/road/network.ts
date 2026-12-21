/**
 * Сеть дорог: шоссе, съезды и узлы между ними — граф и его жизнь вокруг байка.
 *
 * Постройку зон (шоссе с будущей развязкой, укладку развязки) делает zone.ts;
 * сеть хранит построенное, выдаёт номера, отвечает на вопросы, двигает поездку
 * и выбрасывает дороги, которых не видно.
 *
 * Игрок — запись Ride {roadId, s, lat}. advance() двигает её, а переводит
 * на другую дорогу узел текущей дороги (junction.ts): Continue — на конце шоссе
 * в A', Diverge — на клине в съезд, Merge — в конце съезда в B.
 *
 * Отладка: describe() — текстовый снимок сети, дорог и узлов.
 */

import type { AnyJunction, Crossing, Handoff, JunctionKind } from './junction.ts';
import { overlapS } from './overlap.ts';
import { PATH_STEP } from './path.ts';
import type { PathPose, PathStart } from './path.ts';
import { Highway } from './road.ts';
import type { Road } from './road.ts';
import { ZONE_M, layZone, planHighway } from './zone.ts';
import type { HighwaySpec, Zone } from './zone.ts';

export { ZONE_M } from './zone.ts';

/** За сколько метров пути до отхода съезда кладётся развязка. Дальше прогноза маршрута (AHEAD_M). */
const LAY_AHEAD_M = 900;
/** Пересечение — развязка на столько метров в обе стороны от моста. */
const CROSSING_HALF_M = 60;
/** Земля развязки: высота и наибольшая полуширина квадрата вокруг пересечения. */
const GROUND_Y = -0.12;
const GROUND_MAX_HALF_M = 900;
/** Зазор от точки, где дорога уходит ниже земли, до края квадрата. */
const GROUND_MARGIN_M = 15;

export interface Ride {
  roadId: string;
  s: number;
  lat: number;
}

/** Кусок пути впереди: дорога, точка входа на ней и метры хода до этой точки. */
export interface Stretch extends Ride {
  at: number;
}

export interface HandoffEvent extends Handoff {
  kind: Exclude<JunctionKind, 'crossing'>;
  from: string;
  to: string;
  /** Биом новой дороги, если она шоссе. */
  biome: number | null;
  /**
   * Стык для lat до увода полосы на этом отрезке.
   * `shift` — для lat, который уже доехал до носа. Маршрут переносит сегодняшнее смещение через `hold`.
   */
  hold: Handoff;
}

export interface NetworkStart {
  start: PathStart;
  biome: number;
  visits: number[];
  zone?: number;
  /** Метры от начала первого шоссе до первого отхода. */
  firstDiverge?: number;
}

export class RoadNetwork {
  private readonly roads = new Map<string, Road>();
  private readonly plans = new Map<string, Zone>();
  /** Старт заезда и его развязка: меню может уехать далеко, а новый заезд начинается здесь. */
  private readonly pinned = new Set<string>();
  readonly junctions: AnyJunction[] = [];
  private serial = 0;

  constructor(opts: NetworkStart) {
    this.addHighway({
      start: opts.start,
      biome: opts.biome,
      visits: opts.visits,
      zone: opts.zone ?? 0,
      calmUntil: 0,
      divergeS: opts.firstDiverge ?? ZONE_M - 600,
    });
  }

  /* ---------- Чтение ---------- */

  get(id: string): Road {
    const road = this.roads.get(id);
    if (!road) throw new Error(`Нет дороги ${id}`);
    return road;
  }

  has(id: string): boolean {
    return this.roads.has(id);
  }

  all(): Road[] {
    return [...this.roads.values()];
  }

  /** Зона шоссе: его развязка, пара биомов и где что на нём. Null у съезда. */
  zoneOf(id: string): Zone | null {
    return this.plans.get(id) ?? null;
  }

  /**
   * Точка дороги внутри развязки, с запасом `margin` метров: полоса торможения,
   * съезд, разгонная полоса, мост и его горб. Туда не ставят трамплины, ремонт,
   * остановки и мегаструктуры, а откос у дороги спускается к ровной земле.
   * За концом дороги — не развязка: там ничего не известно.
   */
  inJunction(road: Road, s: number, margin = 0): boolean {
    if (s > road.length) return false;
    if (road.kind === 'ramp') return true;
    const zone = this.zoneOf(road.id);
    if (zone && s >= zone.divergeS - margin && s <= zone.clearS + margin) return true;
    // На B развязка — от моста до конца разгонной полосы.
    const merge = road.mergeHere();
    if (merge && s <= merge.hostTo + margin) return true;
    for (const c of road.crossings()) {
      const at = c.over === road ? c.overS : c.underS;
      if (Math.abs(s - at) < CROSSING_HALF_M + margin) return true;
    }
    return false;
  }

  /** Все пересечения сети: мосты одной дороги над другой. */
  crossings(): Crossing[] {
    const out: Crossing[] = [];
    for (const j of this.junctions) if (j.kind === 'crossing') out.push(j);
    return out;
  }

  /**
   * Ровная земля развязки: квадрат по курсу верхней дороги вокруг пересечения,
   * на высоте `GROUND_Y`. Все дороги в зоне развязки лежат на нуле, но дальше
   * шоссе снова идут волнами биома и уходят ниже. Квадрат обрезается по ближайшей
   * такой точке любой дороги сети, иначе байк на ней проваливается под траву.
   */
  groundAround(
    c: Crossing,
    maxHalf = GROUND_MAX_HALF_M
  ): { x: number; z: number; heading: number; half: number; y: number } {
    const p = c.over.pose(c.overS);
    let half = maxHalf;
    for (const road of this.roads.values()) {
      for (let s = 0; s <= road.length; s += 4) {
        const q = road.pose(s);
        if (q.y >= GROUND_Y + 0.07) continue;
        const dx = q.x - p.x;
        const dz = q.z - p.z;
        const reach = Math.max(Math.abs(dx * p.fx + dz * p.fz), Math.abs(dx * p.rx + dz * p.rz));
        half = Math.min(half, reach - GROUND_MARGIN_M);
      }
    }
    return { x: p.x, z: p.z, heading: p.heading, half: Math.max(0, half), y: GROUND_Y };
  }

  /** Текстовый снимок сети для отладки: дороги, их узлы и планы развязок. */
  describe(): string {
    const lines: string[] = [];
    for (const road of this.roads.values()) {
      const zone = this.plans.get(road.id);
      lines.push(road.describe() + (zone ? ' · ' + zone.describe() : ''));
    }
    for (const j of this.junctions) lines.push('  ' + j.describe());
    return lines.join('\n');
  }

  /** Первое шоссе, с которого начинается заезд. */
  firstRoad(): Highway {
    const first = this.roads.values().next().value;
    if (!(first instanceof Highway)) throw new Error('Сеть пуста');
    return first;
  }

  /* ---------- Постройка ---------- */

  private nextId(prefix: string): string {
    this.serial += 1;
    return `${prefix}${this.serial}`;
  }

  /** Шоссе с планом развязки: строит zone.ts, сеть регистрирует. */
  private addHighway(spec: HighwaySpec): Zone {
    const plan = planHighway(this.nextId('H'), spec);
    this.roads.set(plan.road.id, plan.road);
    this.plans.set(plan.road.id, plan);
    return plan;
  }

  /** Кладёт развязку шоссе: съезд, шоссе B и продолжение прямо. Повторный вызов ничего не делает. */
  layInterchange(id: string): void {
    const plan = this.plans.get(id);
    if (!plan || plan.laid) return;
    const laid = layZone(
      plan,
      (prefix) => this.nextId(prefix),
      (spec) => this.addHighway(spec)
    );
    this.roads.set(laid.ramp.id, laid.ramp);
    this.junctions.push(laid.diverge, laid.merge, laid.onward, laid.crossing);
    plan.laid = laid;
  }

  /**
   * Оставляет шоссе и уже положенную развязку при чистке.
   * Снимается, когда заезд начался и эти дороги снова можно выбросить позади.
   */
  pinStart(id: string): void {
    this.pinned.add(id);
    const laid = this.plans.get(id)?.laid;
    if (!laid) return;
    this.pinned.add(laid.ramp.id);
    this.pinned.add(laid.b.id);
    this.pinned.add(laid.next.id);
  }

  unpinAll(): void {
    this.pinned.clear();
  }

  /**
   * Кладёт все развязки, до отхода которых от ride не больше `reach` метров пути, по
   * любой ветке. Состав сети зависит только от места байка: машины и прогноз маршрута
   * ходят по ней через advance() и дорог не добавляют.
   */
  layAhead(ride: Ride, reach = LAY_AHEAD_M): void {
    const road = this.roads.get(ride.roadId);
    if (!road) return;
    const plan = this.plans.get(road.id);
    if (plan && ride.s <= plan.endS && ride.s > plan.divergeS - reach) this.layInterchange(road.id);
    for (const j of road.junctions) {
      const exit = j.exitFrom(road);
      if (!exit || ride.s > exit.fromS) continue;
      const left = reach - (exit.fromS - ride.s);
      if (left > 0) this.layAhead({ roadId: exit.to.id, s: exit.toS, lat: 0 }, left);
    }
  }

  /** Шаг байка: сначала сеть достраивается впереди, потом ride едет. */
  travel(ride: Ride, ds: number): { ride: Ride; events: HandoffEvent[] } {
    const known = this.serial;
    this.layAhead(ride, LAY_AHEAD_M + Math.max(0, ds));
    if (this.serial !== known) this.yieldGround(ride.roadId);
    return this.advance(ride, ds);
  }

  /**
   * Дорога, на которую уже не приехать, уступает место новой: маршрут петляет, и
   * свежая развязка может лечь поперёк ветки, мимо которой байк проехал. Без узла
   * это перекрёсток двух шоссе на одной высоте, поэтому старая ветка уходит.
   */
  private yieldGround(current: string): void {
    const ahead = this.reachable(current);
    const live = [...ahead].map((id) => this.get(id));
    this.drop(
      this.all().filter(
        (old) => !ahead.has(old.id) && !this.pinned.has(old.id) && live.some((r) => overlapS(old, r) != null)
      )
    );
  }

  /** Дорога `from` и все, куда с неё можно доехать вперёд. */
  private reachable(from: string): Set<string> {
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length) {
      const road = this.roads.get(queue.pop() as string);
      for (const next of road ? this.exitsOf(road) : []) {
        if (seen.has(next.id)) continue;
        seen.add(next.id);
        queue.push(next.id);
      }
    }
    return seen;
  }

  /** Убирает дороги вместе с их планами и узлами. */
  private drop(roads: readonly Road[]): void {
    if (roads.length === 0) return;
    for (const { id } of roads) {
      this.roads.delete(id);
      this.plans.delete(id);
    }
    for (let i = this.junctions.length - 1; i >= 0; i--) {
      const j = this.junctions[i] as AnyJunction;
      if (j.roads().every((road) => this.roads.has(road.id))) continue;
      j.detach();
      this.junctions.splice(i, 1);
    }
  }

  /**
   * Выбрасывает дороги, которых не видно: всё, что дальше `radius` от точки,
   * не в `keep` и не впереди от дороги игрока `current`. Узлы с ними уходят тоже.
   */
  prune(keep: ReadonlySet<string>, current: string, x: number, z: number, radius: number): string[] {
    // Всё, куда можно доехать вперёд от дороги игрока, остаётся: развязка кладётся
    // заранее, и её шоссе B может лежать дальше радиуса, но байк туда ещё приедет.
    // Обход только от текущей дороги: развязки позади достижимы от пройденных дорог,
    // но туда уже не вернуться.
    const ahead = this.reachable(current);
    const dropped = this.all().filter((road) => {
      if (ahead.has(road.id) || keep.has(road.id) || this.pinned.has(road.id)) return false;
      for (let s = 0; s <= road.length; s += 25) {
        const p = road.pose(s);
        if (Math.hypot(p.x - x, p.z - z) < radius) return false;
      }
      return true;
    });
    this.drop(dropped);
    return dropped.map((road) => road.id);
  }

  /* ---------- Движение ---------- */

  /**
   * Сдвигает ride на ds метров вдоль дороги и переводит на другую дорогу,
   * если она кончилась или байк ушёл на съезд. lat пересчитывается в кадр новой дороги.
   * Сеть не меняет: так ездят машины и смотрит вперёд маршрут.
   */
  advance(ride: Ride, ds: number): { ride: Ride; events: HandoffEvent[] } {
    const events: HandoffEvent[] = [];
    let cur: Ride = { ...ride, s: ride.s + ds };
    // До первого перехода это s до шага. После перехода — точка входа на новую
    // дорогу, ещё без хвоста шага: иначе клин, который хвост уже пересёк, пропущен.
    let prevS = ride.s;
    // Lat маршрута: увод полосы его не двигает, только сам стык.
    let holdLat = ride.lat;
    for (let guard = 0; guard < 4; guard++) {
      const road = this.roads.get(cur.roadId);
      if (!road) break;
      cur = { ...cur, lat: road.followLane(prevS, cur.s, cur.lat) };
      let moved = false;
      for (const j of road.junctions) {
        if (j.kind === 'crossing') continue;
        const pass = j.pass(road, prevS, cur.s, cur.lat);
        if (!pass) continue;
        const biome = pass.to.kind === 'highway' ? (this.plans.get(pass.to.id)?.biome ?? null) : null;
        const crossed: Handoff = { fromS: pass.fromS, toS: pass.toS, shift: pass.shift };
        const diverge = j.kind === 'diverge' ? road.divergeHere() : null;
        const hold = diverge ? diverge.handoffAt(holdLat) : crossed;
        events.push({ ...crossed, kind: j.kind, from: road.id, to: pass.to.id, biome, hold });
        holdLat += hold.shift;
        prevS = pass.toS;
        cur = this.hand(cur, pass, pass.to.id);
        moved = true;
        break;
      }
      if (!moved) break;
    }
    return { ride: cur, events };
  }

  /**
   * Ход против дороги: так едут встречные. Стык «прямо» возвращает на прошлое шоссе.
   * Назад ехать некуда — s уходит ниже нуля.
   */
  retreat(ride: Ride, ds: number): Ride {
    let cur: Ride = { ...ride, s: ride.s - ds };
    while (cur.s < 0) {
      const seam = this.get(cur.roadId).entry();
      if (!seam) break;
      cur = { ...cur, roadId: seam.from.id, s: seam.endS + cur.s };
    }
    return cur;
  }

  /**
   * Дороги, по которым пройдут ближайшие `look` метров хода: по дороге или против неё.
   * У каждой — точка входа в её кадре и метры хода до неё.
   */
  lookAlong(ride: Ride, dir: 1 | -1, look: number): Stretch[] {
    const out: Stretch[] = [{ ...ride, at: 0 }];
    if (dir < 0) {
      // retreat возвращает на дорогу за стыком: точка входа — её конец у стыка.
      let cur = out[0] as Stretch;
      while (cur.at + cur.s < look) {
        const seam = this.get(cur.roadId).entry();
        if (!seam) break;
        cur = { roadId: seam.from.id, s: seam.endS, lat: cur.lat, at: cur.at + cur.s };
        out.push(cur);
      }
      return out;
    }
    for (const event of this.advance(ride, look).events) {
      const from = out[out.length - 1] as Stretch;
      out.push({
        roadId: event.to,
        s: event.hold.toS,
        lat: from.lat + event.hold.shift,
        at: from.at + event.hold.fromS - from.s,
      });
    }
    return out;
  }

  /** Куда можно уехать с дороги вперёд: съезд, шоссе после въезда, продолжение прямо. */
  private exitsOf(road: Road): Road[] {
    return road.junctions.flatMap((j) => j.exitFrom(road)?.to ?? []);
  }

  private hand(ride: Ride, h: Handoff, to: string): Ride {
    return { roadId: to, s: h.toS + (ride.s - h.fromS), lat: ride.lat + h.shift };
  }

  /** Поза точки игрока в мире. */
  poseOf(ride: Ride): PathPose & { lat: number } {
    const road = this.get(ride.roadId);
    const p = road.pose(ride.s);
    return { ...p, x: p.x + p.rx * ride.lat, z: p.z + p.rz * ride.lat, lat: ride.lat };
  }

  /** Шаг выборки сети. Нужен отрисовке, чтобы ряды не дрожали. */
  static readonly STEP = PATH_STEP;
}

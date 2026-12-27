/**
 * Сеть дорог: шоссе, съезды и узлы между ними — граф и его жизнь вокруг байка.
 *
 * Постройку зон (шоссе с будущей развязкой, укладку развязки) делает zone.ts;
 * сеть хранит построенное, выдаёт номера, отвечает на вопросы, двигает поездку
 * и выбрасывает дороги, которых не видно.
 *
 * Игрок — запись Ride {roadId, s, lat}. advance() двигает её, а переводит
 * на другую дорогу узел текущей дороги (junction.ts): Diverge — на клине в съезд,
 * Merge — в конце съезда в B. Прямо шоссе не кончается: сеть достраивает его впереди
 * и отрезает далеко позади, метры s при этом не меняются.
 *
 * Отладка: describe() — текстовый снимок сети, дорог и узлов.
 */

import type { AnyJunction, Crossing, Handoff, JunctionKind } from './junction.ts';
import { freeSpan, overlapS } from './overlap.ts';
import { PATH_STEP } from './path.ts';
import type { PathPose, PathStart } from './path.ts';
import { Highway } from './road.ts';
import type { Road, Span } from './road.ts';
import { ZONE_M, Zone, layZone, planZone } from './zone.ts';
import type { ZonePiece } from './zone.ts';
import { finish } from '../steps.ts';

export { ZONE_M } from './zone.ts';

/** За сколько метров пути до отхода съезда кладётся развязка. Дальше прогноза маршрута (AHEAD_M). */
const LAY_AHEAD_M = 900;
/** За столько метров до укладки развязку начинают считать, по шагу за кадр. */
const PREPARE_M = 100;
/** Пересечение — развязка на столько метров в обе стороны от моста. */
const CROSSING_HALF_M = 60;
/** Земля развязки: высота и наибольшая полуширина квадрата вокруг пересечения. */
const GROUND_Y = -0.12;
const GROUND_MAX_HALF_M = 900;
/** Зазор от точки, где дорога уходит ниже земли, до края квадрата. */
const GROUND_MARGIN_M = 15;
/** Обрезок старого шоссе короче этого не оставляем. */
const MIN_REST_M = 100;
/** Хвост позади отрезается кусками не короче этого: каждый раз — перекладка точек пути. */
const TRIM_STEP_M = 500;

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

/**
 * Изменение состава сети. По журналу изменений та же сеть собирается заново (RoadNetwork.rebuild).
 * `far` — убрано потому, что далеко: места другим дорогам это не освобождает.
 */
export type RoadOp =
  | { kind: 'lay'; id: string }
  | { kind: 'cut'; id: string; span: Span; far?: true }
  | { kind: 'drop'; ids: string[]; far?: true };

export class RoadNetwork {
  /** С чего сеть началась и что с ней было дальше, по порядку. */
  readonly start: Readonly<NetworkStart>;
  readonly log: RoadOp[] = [];
  private readonly roads = new Map<string, Road>();
  /** Зоны каждого шоссе по порядку. Последняя ещё не положена: за ней шоссе вырастет. */
  private readonly zones = new Map<string, Zone[]>();
  /** Старт заезда и его развязка: меню может уехать далеко, а новый заезд начинается здесь. */
  private readonly pinned = new Set<string>();
  readonly junctions: AnyJunction[] = [];
  private serial = 0;
  private readonly origin: Highway;

  constructor(opts: NetworkStart) {
    this.start = { ...opts, visits: opts.visits.slice() };
    const first = planZone({
      start: opts.start,
      biome: opts.biome,
      visits: opts.visits,
      zone: opts.zone ?? 0,
      calmUntil: 0,
      divergeS: opts.firstDiverge ?? ZONE_M - 600,
    });
    this.origin = this.addHighway(finish(first));
  }

  /**
   * Та же сеть по журналу: те же дороги, номера и метры. После `whole` записей дороги `keep`
   * и убранные за дальностью остаются: реплей видит и то, что заезд к концу успел выбросить.
   */
  static rebuild(start: NetworkStart, log: readonly RoadOp[], whole: number, keep: ReadonlySet<string>): RoadNetwork {
    const net = new RoadNetwork(start);
    log.forEach((op, i) => {
      if (op.kind === 'lay') net.layInterchange(op.id);
      else if (i < whole) net.apply(op);
      else if (op.far) return;
      else if (op.kind === 'drop') net.apply({ kind: 'drop', ids: op.ids.filter((id) => !keep.has(id)) });
      else if (!keep.has(op.id)) net.apply(op);
    });
    return net;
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

  /** Зоны шоссе по порядку: их развязки, пары биомов и где что на нём. У съезда зон нет. */
  zonesOf(id: string): readonly Zone[] {
    return this.zones.get(id) ?? [];
  }

  /**
   * Точка дороги внутри развязки, с запасом `margin` метров: полоса торможения,
   * съезд, разгонная полоса, мост и его горб. Туда не ставят трамплины, ремонт,
   * остановки и мегаструктуры, а откос у дороги спускается к ровной земле.
   * За концом дороги — не развязка: там ничего не известно.
   */
  inJunction(road: Road, s: number, margin = 0): boolean {
    if (s > road.to) return false;
    if (road.kind === 'ramp') return true;
    if (this.zonesOf(road.id).some((z) => s >= z.divergeS - margin && s <= z.clearS + margin)) return true;
    return road.junctions.some((j) => {
      // На B развязка — от моста до конца разгонной полосы.
      if (j.kind === 'merge') return s <= j.hostTo + margin;
      return j.kind === 'crossing' && Math.abs(s - (j.over === road ? j.overS : j.underS)) < CROSSING_HALF_M + margin;
    });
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
      for (let s = road.from; s <= road.to; s += 4) {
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
      lines.push(road.describe());
      for (const zone of this.zonesOf(road.id)) lines.push('  ' + zone.describe());
    }
    for (const j of this.junctions) lines.push('  ' + j.describe());
    return lines.join('\n');
  }

  /** Первое шоссе, с которого начинается заезд. */
  firstRoad(): Highway {
    return this.origin;
  }

  /* ---------- Постройка ---------- */

  private nextId(prefix: string): string {
    this.serial += 1;
    return `${prefix}${this.serial}`;
  }

  /** Новое шоссе с первой зоной. */
  private addHighway({ piece, plan }: ZonePiece): Highway {
    const road = new Highway(this.nextId('H'), piece);
    this.roads.set(road.id, road);
    this.zones.set(road.id, [new Zone(road, 0, plan)]);
    return road;
  }

  /**
   * Кладёт следующую развязку шоссе: съезд и шоссе B. Само шоссе вырастает на зону
   * вперёд, поэтому неположенная развязка на нём есть всегда — и она последняя.
   */
  layInterchange(id: string): void {
    const zones = this.zones.get(id);
    const zone = zones?.at(-1);
    if (!zones || !zone || zone.laid) return;
    this.log.push({ kind: 'lay', id });
    const laid = layZone(
      zone,
      (prefix) => this.nextId(prefix),
      (piece) => this.addHighway(piece)
    );
    this.roads.set(laid.ramp.id, laid.ramp);
    this.junctions.push(laid.diverge, laid.merge, laid.crossing);
    zone.laid = laid;

    const { road } = zone;
    const { piece, plan } = zone.draft().onward;
    const at = road.to;
    road.grow(piece);
    zones.push(new Zone(road, at, plan));
  }

  /**
   * Оставляет шоссе целиком и уже положенные развязки при чистке.
   * Снимается, когда заезд начался и эти дороги снова можно выбросить позади.
   */
  pinStart(id: string): void {
    this.pinned.add(id);
    for (const { laid } of this.zonesOf(id)) {
      if (!laid) continue;
      this.pinned.add(laid.ramp.id);
      this.pinned.add(laid.b.id);
    }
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
    for (;;) {
      const next = this.zonesOf(road.id).at(-1);
      if (!next || next.laid || ride.s <= next.divergeS - reach) break;
      this.layInterchange(road.id);
    }
    for (const { at, left } of this.exitsAhead(road, ride, reach)) this.layAhead(at, left);
  }

  /** Куда с дороги можно съехать в ближайшие `reach` метров и сколько метров останется после съезда. */
  private exitsAhead(road: Road, ride: Ride, reach: number): { at: Ride; left: number }[] {
    const out: { at: Ride; left: number }[] = [];
    for (const j of road.junctions) {
      const exit = j.exitFrom(road);
      if (!exit || ride.s > exit.fromS) continue;
      const left = reach - (exit.fromS - ride.s);
      if (left > 0) out.push({ at: { roadId: exit.to.id, s: exit.toS, lat: 0 }, left });
    }
    return out;
  }

  /**
   * Один шаг расчёта ближайшей развязки, которую скоро класть. Сеть от этого не меняется:
   * когда и какие дороги лягут, решает только layAhead(). true — шаг сделан.
   */
  private prepareAhead(ride: Ride, reach: number): boolean {
    const road = this.roads.get(ride.roadId);
    if (!road) return false;
    const next = this.zonesOf(road.id).at(-1);
    if (next && !next.laid && ride.s > next.divergeS - reach && next.prepare()) return true;
    return this.exitsAhead(road, ride, reach).some(({ at, left }) => this.prepareAhead(at, left));
  }

  /** Шаг байка: сначала сеть достраивается впереди, потом ride едет. */
  travel(ride: Ride, ds: number): { ride: Ride; events: HandoffEvent[] } {
    const known = this.serial;
    this.layAhead(ride, LAY_AHEAD_M + Math.max(0, ds));
    if (this.serial !== known) this.yieldGround(ride);
    else this.prepareAhead(ride, LAY_AHEAD_M + PREPARE_M);
    return this.advance(ride, ds);
  }

  /**
   * Дорога, на которую уже не приехать, уступает место новой: маршрут петляет, и
   * свежая развязка может лечь поперёк ветки, мимо которой байк проехал. Мимо узла
   * это перекрёсток двух дорог на одной высоте. У старого шоссе остаётся свободный
   * кусок рядом с байком, старый съезд уходит целиком.
   */
  private yieldGround(ride: Ride): void {
    const ahead = this.reachable(ride);
    const live = [...ahead].map((id) => this.get(id));
    const p = this.poseOf(ride);
    const gone: Road[] = [];
    for (const old of this.all()) {
      if (ahead.has(old.id) || this.pinned.has(old.id)) continue;
      if (live.every((road) => overlapS(old, road) == null)) continue;
      const free = old.kind === 'highway' ? freeSpan(old, old.path.project(p.x, p.z).s, live) : null;
      if (free && free.to - free.from > MIN_REST_M) this.apply({ kind: 'cut', id: old.id, span: free });
      else gone.push(old);
    }
    this.apply({ kind: 'drop', ids: gone.map((road) => road.id) });
  }

  /** Убирает лишнее и записывает это в журнал. */
  private apply(op: Exclude<RoadOp, { kind: 'lay' }>): void {
    if (op.kind === 'cut') this.cut(this.get(op.id), op.span);
    else if (op.ids.length) this.drop(op.ids.map((id) => this.get(id)));
    else return;
    this.log.push(op);
  }

  /** Укорачивает шоссе до `span`: зоны и узлы вне его уходят, съезды этих узлов — тоже. */
  private cut(road: Road, span: Span): void {
    const outside = (at: Span) => at.to < span.from || at.from > span.to;
    const ramps: Road[] = [];
    for (const j of [...road.junctions]) {
      if (!outside(j.spanOn(road))) continue;
      if (j.kind === 'crossing') this.unlink(j);
      else ramps.push(j.ramp);
    }
    this.drop(ramps);
    road.trim(span.from, span.to);
    const zones = this.zones.get(road.id);
    if (zones) {
      const kept = zones.filter((z) => !outside({ from: z.divergeS, to: z.endS }));
      this.zones.set(road.id, kept);
    }
  }

  private unlink(j: AnyJunction): void {
    j.detach();
    this.junctions.splice(this.junctions.indexOf(j), 1);
  }

  /** Дорога ride и все, куда с неё ещё можно доехать: съезды позади не в счёт. */
  private reachable(ride: Ride): Set<string> {
    const seen = new Set([ride.roadId]);
    const queue = [{ road: this.get(ride.roadId), s: ride.s }];
    for (let at = queue.pop(); at; at = queue.pop()) {
      for (const j of at.road.junctions) {
        const exit = j.exitFrom(at.road);
        if (!exit || exit.fromS < at.s || seen.has(exit.to.id)) continue;
        seen.add(exit.to.id);
        queue.push({ road: exit.to, s: exit.toS });
      }
    }
    return seen;
  }

  /** Убирает дороги вместе с их планами и узлами. */
  private drop(roads: readonly Road[]): void {
    if (roads.length === 0) return;
    for (const { id } of roads) {
      this.roads.delete(id);
      this.zones.delete(id);
    }
    for (const j of [...this.junctions]) {
      if (!j.roads().every((road) => this.roads.has(road.id))) this.unlink(j);
    }
  }

  /**
   * Выбрасывает дороги, которых не видно: всё, что дальше `radius` от байка,
   * не в `keep` и не впереди на его пути. Узлы с ними уходят тоже, а за ними и
   * хвост шоссе, по которому байк едет.
   */
  prune(keep: ReadonlySet<string>, ride: Ride, radius: number): string[] {
    const { x, z } = this.poseOf(ride);
    // Всё, куда можно доехать вперёд от дороги игрока, остаётся: развязка кладётся
    // заранее, и её шоссе B может лежать дальше радиуса, но байк туда ещё приедет.
    // Обход только от текущей дороги: развязки позади достижимы от пройденных дорог,
    // но туда уже не вернуться.
    const ahead = this.reachable(ride);
    const dropped = this.all().filter((road) => {
      if (ahead.has(road.id) || keep.has(road.id) || this.pinned.has(road.id)) return false;
      for (let s = road.from; s <= road.to; s += 25) {
        const p = road.pose(s);
        if (Math.hypot(p.x - x, p.z - z) < radius) return false;
      }
      return true;
    });
    const ids = dropped.map((road) => road.id);
    this.apply({ kind: 'drop', ids, far: true });
    this.trimBehind(ride, radius);
    return ids;
  }

  /** Отрезает у шоссе байка хвост дальше `radius` позади, но не ближе первого живого узла. */
  private trimBehind(ride: Ride, radius: number): void {
    const road = this.get(ride.roadId);
    if (road.kind !== 'highway' || this.pinned.has(road.id)) return;
    const from = Math.min(ride.s - radius, ...road.junctions.map((j) => j.spanOn(road).from));
    if (from - road.from > TRIM_STEP_M)
      this.apply({ kind: 'cut', id: road.id, span: { from, to: road.to }, far: true });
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
        const biome = pass.to.kind === 'highway' ? pass.to.biome(pass.toS).to : null;
        const crossed: Handoff = { fromS: pass.fromS, toS: pass.toS, shift: pass.shift };
        const hold = j.kind === 'diverge' ? j.handoffAt(holdLat) : crossed;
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
   * Дороги, по которым пройдут ближайшие `look` метров хода вперёд.
   * У каждой — точка входа в её кадре и метры хода до неё.
   */
  lookAhead(ride: Ride, look: number): Stretch[] {
    const out: Stretch[] = [{ ...ride, at: 0 }];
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

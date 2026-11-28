/**
 * Сеть дорог: шоссе, съезды и узлы между ними.
 *
 * Шоссе строится сразу со своей будущей развязкой: волны биома гаснут к началу
 * и к месту отхода съезда, поэтому развязка всегда стоит на ровном прямом месте,
 * а поза в точке отхода известна заранее — это просто start + f · u.
 * Съезд, шоссе B и продолжение прямо (A') кладутся, когда игрок подъезжает.
 * Дорога, которую не выбрали, остаётся в мире, пока её видно, и потом выбрасывается.
 *
 * Игрок — запись Ride {roadId, s, lat}. advance() двигает её, а переводит
 * на другую дорогу узел текущей дороги (junction.ts): Continue — на конце шоссе
 * в A', Diverge — на клине в съезд, Merge — в конце съезда в B.
 *
 * Отладка: describe() — текстовый снимок сети, дорог и узлов.
 */

import { BIOMES } from './biomes.ts';
import { layInterchange, rampBlend } from './interchange.ts';
import type { Interchange } from './interchange.ts';
import { Continue, Crossing, Diverge, Merge } from './junction.ts';
import type { AnyJunction, Handoff, JunctionKind } from './junction.ts';
import { PATH_STEP, wavyPath } from './path.ts';
import type { PathPose, PathStart } from './path.ts';
import { makeProfile } from './profile.ts';
import { BIOME_FADE_M, Highway, RAMP_LANE_WIDTH, Ramp } from './road.ts';
import type { Road } from './road.ts';
import { biomeChoices, visitAfter } from './plan.ts';
import type { ZoneChoice } from './plan.ts';

/** Длина зоны по маршруту: от развязки до развязки. */
export const ZONE_M = 1500;
/** Длина, на которой волны биома нарастают от нуля и гаснут к развязке. */
export const CALM_M = 300;
/** За сколько метров до отхода съезда кладётся развязка. */
export const LAY_AHEAD_M = 900;
/** Вантовый мост: начинается через столько метров после ровного начала шоссе. */
const BRIDGE_AFTER_M = 150;
/** Длина пролёта вантового моста. */
const BRIDGE_SPAN_M = 600;
/** Хвост шоссе после горба моста: на нём биом сменяется на биом прямого хода. */
const TAIL_M = BIOME_FADE_M + 50;

export interface Ride {
  roadId: string;
  s: number;
  lat: number;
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

/** Что шоссе знает о своей развязке ещё до того, как она построена. */
interface HighwayPlan {
  road: Highway;
  zone: number;
  biome: number;
  visits: number[];
  choice: ZoneChoice;
  /** s на шоссе, где начинается полоса торможения. */
  divergeS: number;
  /** s на шоссе, где оно кончается и начинается продолжение прямо. */
  endS: number;
  ix: Interchange;
  laid: { ramp: Ramp; b: Highway; next: Highway; diverge: Diverge; merge: Merge; crossing: Crossing; onward: Continue } | null;
}

const PROFILES = BIOMES.map((biome) => makeProfile(biome.road.x, biome.road.y));

/** Сглаживание с нулевыми первой и второй производной на концах: волна входит без рывка руля. */
function smootherstep(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * u * (u * (u * 6 - 15) + 10);
}

function halfWidth(biome: number): number {
  const b = BIOMES[biome];
  if (!b) throw new Error(`Нет биома ${biome}`);
  return (b.lanes * b.laneWidth) * 0.5;
}

function rightLaneOffset(biome: number): number {
  const b = BIOMES[biome];
  if (!b) throw new Error(`Нет биома ${biome}`);
  return ((b.lanes - 1) * 0.5) * b.laneWidth;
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
  private readonly plans = new Map<string, HighwayPlan>();
  /** Старт заезда и его развязка: меню может уехать далеко, а новый заезд начинается здесь. */
  private readonly pinned = new Set<string>();
  readonly junctions: AnyJunction[] = [];
  private serial = 0;

  constructor(opts: NetworkStart) {
    this.addHighway(opts.start, opts.biome, opts.visits, opts.zone ?? 0, 0, opts.firstDiverge ?? ZONE_M - 600);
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

  /** План развязки шоссе: пара биомов и где отход. Для баннера и отладки. */
  planOf(id: string): Readonly<Pick<HighwayPlan, 'zone' | 'biome' | 'choice' | 'divergeS' | 'endS' | 'ix'>> | null {
    return this.plans.get(id) ?? null;
  }

  /** Все пересечения сети: мосты одной дороги над другой. */
  crossings(): Crossing[] {
    const out: Crossing[] = [];
    for (const j of this.junctions) if (j.kind === 'crossing') out.push(j);
    return out;
  }

  /** Текстовый снимок сети для отладки: дороги, их узлы и планы развязок. */
  describe(): string {
    const lines: string[] = [];
    for (const road of this.roads.values()) {
      const plan = this.plans.get(road.id);
      const ix = plan
        ? ` · зона ${plan.zone}, ${BIOMES[plan.biome]?.id} → прямо ${BIOMES[plan.choice.straight]?.id} / съезд ${BIOMES[plan.choice.exit]?.id}, отход @${plan.divergeS.toFixed(0)}${plan.laid ? '' : ' (не положена)'}`
        : '';
      lines.push(road.describe() + ix);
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

  /**
   * Шоссе от позы `start`. Первые `calmUntil` метров — ровно и прямо (там может лежать
   * чужая развязка). Отход своей развязки — на `divergeS` метров от начала.
   */
  private addHighway(start: PathStart, biome: number, visits: number[], zone: number, calmUntil: number, divergeS: number): HighwayPlan {
    const choice = biomeChoices(biome, visits);
    // Шоссе вантового моста: пролёт прямо после ровного начала, развязка — после моста.
    const bridged = BIOMES[biome]?.id === 'cable_bridge';
    const bridge = bridged ? { from: calmUntil + BRIDGE_AFTER_M, to: calmUntil + BRIDGE_AFTER_M + BRIDGE_SPAN_M } : null;
    const divergeAt = Math.max(divergeS, calmUntil + CALM_M * 2 + 100, bridge ? bridge.to + CALM_M : 0);
    const fx = Math.sin(start.heading);
    const fz = -Math.cos(start.heading);
    const origin: PathStart = { x: start.x + fx * divergeAt, z: start.z + fz * divergeAt, heading: start.heading };
    const ix = layInterchange({
      origin,
      aRightEdge: halfWidth(biome),
      bRightEdge: halfWidth(choice.exit),
      bRightLane: rightLaneOffset(choice.exit),
      rampWidth: RAMP_LANE_WIDTH,
    });
    const crossU = divergeAt + ix.aCrossS;
    const endU = crossU + ix.humpHalf + TAIL_M;
    const profile = PROFILES[biome];
    if (!profile) throw new Error(`Нет профиля биома ${biome}`);
    // Фаза волн своя у каждой зоны, чтобы шоссе одного биома не повторялись.
    const phase = zone * ZONE_M;
    const env = (u: number): number =>
      smootherstep((u - calmUntil) / CALM_M) * (1 - smootherstep((u - (divergeAt - CALM_M)) / CALM_M));
    const humpOf = (u: number): number => ix.a.y(u - divergeAt);
    const path = wavyPath(
      start,
      endU,
      (u) => env(u) * profile.x(u + phase),
      (u) => env(u) * profile.y(u + phase) + (u > divergeAt ? humpOf(u) : 0),
    );
    // На ровном участке s и u сдвинуты на постоянную: волны удлинили путь.
    const stretch = path.project(origin.x, origin.z, divergeAt + 40, 200).s - divergeAt;
    const id = this.nextId('H');
    // У моста волн нет (амплитуда биома нулевая), поэтому s пролёта совпадает с u.
    const road = new Highway(id, path, [
      { from: 0, biome },
      { from: crossU + stretch + ix.humpHalf, biome: choice.straight },
    ], bridge);
    this.roads.set(id, road);
    const plan: HighwayPlan = {
      road,
      zone,
      biome,
      visits,
      choice,
      divergeS: divergeAt + stretch,
      endS: path.length,
      ix,
      laid: null,
    };
    this.plans.set(id, plan);
    return plan;
  }

  /** Кладёт развязку шоссе: съезд, шоссе B и продолжение прямо. Повторный вызов ничего не делает. */
  layInterchange(id: string): void {
    const plan = this.plans.get(id);
    if (!plan || plan.laid) return;
    const { ix, road: host, choice } = plan;
    const sDiv = plan.divergeS;
    const hostBiome = plan.biome;

    const ramp = new Ramp(this.nextId('R'), ix.ramp, (s) => ({ from: hostBiome, to: choice.exit, t: rampBlend(ix, s) }));
    this.roads.set(ramp.id, ramp);

    // B: ровно и прямо до конца разгонной полосы, отход своей развязки — через зону по маршруту.
    const bStart = ix.b.pose(0);
    const rampEndS = ix.rampMergeS - ix.shape.accel;
    const bEntryS = ix.bMergeS - ix.shape.accel - ix.shape.merge;
    const odoAtB = ix.rampGoreS + (rampEndS - ix.rampGoreS);
    const bDiverge = bEntryS + Math.max(ZONE_M - odoAtB, 400);
    const b = this.addHighway(
      { x: bStart.x, z: bStart.z, heading: bStart.heading },
      choice.exit,
      visitAfter(plan.visits, choice.exit),
      plan.zone + 1,
      ix.bMergeS + 100,
      bDiverge,
    ).road;

    // A': продолжение прямо с конца шоссе, в биоме прямого хода.
    const end = host.pose(plan.endS);
    const next = this.addHighway(
      { x: end.x, z: end.z, heading: end.heading },
      choice.straight,
      visitAfter(plan.visits, choice.straight),
      plan.zone + 1,
      0,
      ZONE_M - (plan.endS - sDiv),
    ).road;

    const diverge = new Diverge(host, ramp, sDiv, sDiv + ix.rampGoreS, ix.shape.taper, -sDiv);
    const merge = new Merge(b, ramp, rampEndS, bEntryS, ix.bMergeS);
    const crossing = new Crossing(host, sDiv + ix.aCrossS, b, ix.bCrossS);
    const onward = new Continue(host, plan.endS, next);
    this.junctions.push(diverge, merge, crossing, onward);
    plan.laid = { ramp, b, next, diverge, merge, crossing, onward };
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

  /** Кладёт развязку, если дорога игрока к ней подъехала. */
  ensureAhead(ride: Ride): void {
    const plan = this.plans.get(ride.roadId);
    if (plan && !plan.laid && ride.s > plan.divergeS - LAY_AHEAD_M) this.layInterchange(ride.roadId);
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
    const ahead = new Set(keep);
    const seen = new Set([current]);
    const queue = [current];
    ahead.add(current);
    while (queue.length) {
      const road = this.roads.get(queue.pop() as string);
      if (!road) continue;
      for (const next of this.exitsOf(road)) {
        if (seen.has(next.id)) continue;
        seen.add(next.id);
        ahead.add(next.id);
        queue.push(next.id);
      }
    }
    const dropped: string[] = [];
    for (const road of this.roads.values()) {
      if (ahead.has(road.id) || this.pinned.has(road.id)) continue;
      let near = false;
      for (let s = 0; s <= road.length && !near; s += 25) {
        const p = road.pose(s);
        if (Math.hypot(p.x - x, p.z - z) < radius) near = true;
      }
      if (!near) dropped.push(road.id);
    }
    for (const id of dropped) {
      this.roads.delete(id);
      this.plans.delete(id);
    }
    for (let i = this.junctions.length - 1; i >= 0; i--) {
      const j = this.junctions[i] as AnyJunction;
      if (j.roads().every((road) => this.roads.has(road.id))) continue;
      j.detach();
      this.junctions.splice(i, 1);
    }
    return dropped;
  }

  /* ---------- Движение ---------- */

  /**
   * Сдвигает ride на ds метров вдоль дороги и переводит на другую дорогу,
   * если она кончилась или байк ушёл на съезд. lat пересчитывается в кадр новой дороги.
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
      this.ensureAhead(cur);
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

  /** Куда можно уехать с дороги вперёд: съезд, шоссе после въезда, продолжение прямо. */
  private exitsOf(road: Road): Road[] {
    const out: Road[] = [];
    for (const j of road.junctions) {
      if (j.kind === 'continue' && j.from === road) out.push(j.to);
      if (j.kind === 'diverge' && j.host === road) out.push(j.ramp);
      if (j.kind === 'merge' && j.ramp === road) out.push(j.host);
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

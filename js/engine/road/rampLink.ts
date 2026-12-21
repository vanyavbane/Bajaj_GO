/**
 * Узлы съезда: шоссе-хозяин, съезд и вспомогательная полоса на шоссе (auxLanes.ts).
 *
 *   RampLink   — общее: кромки полосы на шоссе — проекции кромок съезда, поэтому
 *                полоса и съезд совпадают по построению, без второй формулы
 *   ├─ Diverge — отход с шоссе A: полоса торможения, на носу клина выбор
 *   └─ Merge   — въезд на шоссе B: конец съезда становится разгонной полосой
 */

import { RAMP_LANE_WIDTH, RAMP_SPEED } from './auxLanes.ts';
import type { AuxLane } from './auxLanes.ts';
import { Junction } from './junction.ts';
import type { AnyJunction, Handoff, Pass } from './junction.ts';
import { PATH_STEP } from './path.ts';
import type { Ramp, Road, Span } from './road.ts';

/**
 * Кромка съезда (`lat` от его оси) в кадре шоссе: таблица смещений по метру s шоссе.
 * Точка кромки проецируется на шоссе и ложится в таблицу по своему s там, а не по s съезда:
 * отходя под углом, съезд проходит больше метров, чем шоссе. Поэтому полоса кончается
 * ровно там, где начинается полотно съезда, без уступа.
 */
function sampleEdge(host: Road, ramp: Road, from: number, to: number, rampOffset: number, lat: number): Float64Array {
  const table = new Float64Array(Math.max(2, Math.ceil((to - from) / PATH_STEP) + 1));
  const project = (s: number, near: number) => {
    const p = ramp.embed(s + rampOffset, lat);
    return host.path.project(p.x, p.z, near, 30);
  };
  let s = from - PATH_STEP * 4;
  let prev = project(s, from);
  let next = prev;
  for (let i = 0; i < table.length; i++) {
    const want = from + i * PATH_STEP;
    while (next.s < want && s < to + 30) {
      s += PATH_STEP;
      prev = next;
      next = project(s, next.s);
    }
    const t = next.s > prev.s ? Math.min(1, (want - prev.s) / (next.s - prev.s)) : 1;
    table[i] = prev.lat + (next.lat - prev.lat) * t;
  }
  return table;
}

function tableAt(table: Float64Array, from: number, s: number): number {
  const f = Math.min(table.length - 1, Math.max(0, (s - from) / PATH_STEP));
  const i = Math.min(table.length - 2, Math.floor(f));
  const t = f - i;
  return (table[i] ?? 0) * (1 - t) + (table[i + 1] ?? 0) * t;
}

/**
 * Узел съезда: шоссе-хозяин, съезд и вспомогательная полоса на шоссе,
 * кромки которой — проекции кромок съезда. Полосу узел сам надевает на шоссе.
 */
abstract class RampLink extends Junction {
  abstract override readonly kind: 'diverge' | 'merge';
  readonly host: Road;
  readonly ramp: Ramp;
  readonly lane: AuxLane;

  protected constructor(
    host: Road,
    ramp: Ramp,
    kind: AuxLane['kind'],
    from: number,
    to: number,
    rampOffset: number,
    open: AuxLane['open']
  ) {
    super();
    this.host = host;
    this.ramp = ramp;
    const half = ramp.lanes * RAMP_LANE_WIDTH * 0.5;
    const inner = sampleEdge(host, ramp, from, to, rampOffset, -half);
    const outer = sampleEdge(host, ramp, from, to, rampOffset, half);
    this.lane = {
      kind,
      lanes: ramp.lanes,
      from,
      to,
      speed: RAMP_SPEED,
      inner: (s) => tableAt(inner, from, s),
      outer: (s) => tableAt(outer, from, s),
      open,
    };
    host.addAux(this.lane);
  }

  roads(): Road[] {
    return [this.host, this.ramp];
  }

  /** Ось полосы на шоссе в точке s. */
  center(s: number): number {
    return (this.lane.inner(s) + this.lane.outer(s)) * 0.5;
  }

  /** Переход с дороги, где ride был, на другую сторону узла. */
  abstract handoff(): Handoff;
}

export class Diverge extends RampLink {
  protected override self(): AnyJunction {
    return this;
  }

  readonly kind = 'diverge';
  readonly hostFrom: number;
  readonly goreS: number;

  constructor(f: {
    /** Шоссе A и съезд R; до клина s съезда — это s шоссе минус `hostFrom`. */
    host: Road;
    ramp: Ramp;
    /** s на A: начало клина полосы торможения и нос, где кончается асфальт клина. */
    hostFrom: number;
    goreS: number;
    /** Длина, на которой полоса растёт из нуля. */
    taper: number;
  }) {
    const { host, ramp, hostFrom, goreS, taper } = f;
    super(host, ramp, 'decel', hostFrom, goreS, -hostFrom, (s) => Math.min(1, Math.max(0, (s - hostFrom) / taper)));
    this.hostFrom = hostFrom;
    this.goreS = goreS;
    this.attach();
  }

  /**
   * Решение на клине. В полосе торможения — на съезд, включая её ближний край,
   * когда полоса уже отошла. Пока она приклеена к ходу, линия разметки остаётся у шоссе.
   * Зазор между кромкой хода и полосой — не полоса.
   */
  takesRamp(latOnHost: number): boolean {
    const sec = this.host.section(this.goreS - 1e-6);
    const edge = sec.coreRight;
    const inner = this.lane.inner(this.goreS);
    if (inner > edge + 0.05) return latOnHost >= inner;
    return latOnHost > edge;
  }

  spanOn(road: Road): Span {
    return road === this.host ? { from: this.hostFrom, to: this.goreS } : { from: 0, to: this.rampFrom };
  }

  /** Переход на оси полосы торможения. */
  handoff(): Handoff {
    return this.handoffAt(this.center(this.goreS));
  }

  /**
   * Переход на клине для точки с этим lat на шоссе. К носу клина съезд уже
   * повёрнут относительно шоссе и прошёл чуть больше метров, поэтому
   * постоянная поправка s и lat даёт скачок. Точка проецируется на ось съезда:
   * мировая точка на стыке не двигается при любом lat.
   */
  handoffAt(latOnHost: number): Handoff {
    const p = this.host.embed(this.goreS, latOnHost);
    const hit = this.ramp.path.project(p.x, p.z, this.goreS - this.hostFrom, 20);
    return { fromS: this.goreS, toS: hit.s, shift: hit.lat - latOnHost };
  }

  /** Переводит, только если за шаг пересекли нос клина, стоя в полосе торможения. */
  override pass(road: Road, prevS: number, s: number, lat: number): Pass | null {
    if (road !== this.host || !(prevS < this.goreS && s >= this.goreS) || !this.takesRamp(lat)) return null;
    return { ...this.handoffAt(lat), to: this.ramp };
  }

  override exitFrom(road: Road): Pass | null {
    return road === this.host ? { ...this.handoff(), to: this.ramp } : null;
  }

  /** s на съезде, где он отделился от шоссе и стал отдельным полотном. */
  get rampFrom(): number {
    return this.handoff().toS;
  }

  /**
   * Минимальное s на съезде, покрывающее обе кромки среза полосы торможения на goreS:
   * т.к. съезд на клине уже повёрнут относительно шоссе, левый и правый края проецируются
   * в разные s; берущий меньший гарантирует геометрически точный стык без щели и без магических констант.
   */
  get rampSeamFrom(): number {
    const leftS = this.handoffAt(this.lane.inner(this.goreS)).toS;
    const rightS = this.handoffAt(this.lane.outer(this.goreS)).toS;
    return Math.max(0, Math.min(leftS, rightS) - 0.1);
  }

  describe(): string {
    return `diverge ${this.host.id}@${this.hostFrom.toFixed(0)}..${this.goreS.toFixed(0)} → ${this.ramp.id}@${this.rampFrom.toFixed(0)}`;
  }
}

export class Merge extends RampLink {
  protected override self(): AnyJunction {
    return this;
  }

  readonly kind = 'merge';
  readonly rampEnd: number;
  readonly hostFrom: number;
  readonly hostTo: number;

  constructor(f: {
    /** Шоссе B и съезд R. */
    host: Road;
    ramp: Ramp;
    /** s на R, где съезд становится разгонной полосой B, и s на B в этой точке. */
    rampEnd: number;
    hostFrom: number;
    /** s на B, где разгонная полоса кончилась. */
    hostTo: number;
  }) {
    const { host, ramp, rampEnd, hostFrom, hostTo } = f;
    super(host, ramp, 'accel', hostFrom, hostTo, rampEnd - hostFrom, () => 1);
    this.rampEnd = rampEnd;
    this.hostFrom = hostFrom;
    this.hostTo = hostTo;
    this.attach();
  }

  spanOn(road: Road): Span {
    return road === this.host ? { from: this.hostFrom, to: this.hostTo } : { from: this.rampEnd, to: this.ramp.to };
  }

  handoff(): Handoff {
    return { fromS: this.rampEnd, toS: this.hostFrom, shift: this.center(this.hostFrom) };
  }

  override pass(road: Road, _prevS: number, s: number): Pass | null {
    return s < this.rampEnd ? null : this.exitFrom(road);
  }

  override exitFrom(road: Road): Pass | null {
    return road === this.ramp ? { ...this.handoff(), to: this.host } : null;
  }

  describe(): string {
    return `merge ${this.ramp.id}@${this.rampEnd.toFixed(0)} → ${this.host.id}@${this.hostFrom.toFixed(0)}..${this.hostTo.toFixed(0)}`;
  }
}

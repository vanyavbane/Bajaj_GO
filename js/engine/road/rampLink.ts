/**
 * Узлы съезда: шоссе-хозяин, съезд и вспомогательная полоса на шоссе (auxLanes.ts).
 *
 *   RampLink   — общее: кромки полосы на шоссе — проекции кромок съезда, поэтому
 *                полоса и съезд совпадают по построению, без второй формулы
 *   ├─ Diverge — отход с шоссе A: полоса торможения, на носу клина выбор
 *   └─ Merge   — въезд на шоссе B: конец съезда становится разгонной полосой
 */

import type { Steps } from '../steps.ts';
import type { AuxLane } from './auxLanes.ts';
import { RAMP_LANE_WIDTH, RAMP_SPEED } from './auxLanes.ts';
import type { AnyJunction, Handoff, Pass } from './junction.ts';
import { Junction } from './junction.ts';
import type { Path } from './path.ts';
import { PATH_STEP, smoothstep } from './path.ts';
import type { Ramp, Road, Span } from './road.ts';

/**
 * Кромка съезда (`lat` от его оси) в кадре шоссе: таблица смещений по метру s шоссе.
 * Точка кромки проецируется на шоссе и ложится в таблицу по своему s там, а не по s съезда:
 * отходя под углом, съезд проходит больше метров, чем шоссе. Поэтому полоса кончается
 * ровно там, где начинается полотно съезда, без уступа.
 */
function sampleEdge(host: Path, ramp: Path, from: number, to: number, rampOffset: number, lat: number): Float64Array {
  const table = new Float64Array(Math.max(2, Math.ceil((to - from) / PATH_STEP) + 1));
  const project = (s: number, near: number) => {
    const p = ramp.embed(s + rampOffset, lat);
    return host.project(p.x, p.z, near, 30);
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

/** Кромки вспомогательной полосы: таблицы смещений от оси шоссе по метру. */
export interface LaneEdges {
  readonly inner: Float64Array;
  readonly outer: Float64Array;
}

/** Кромки полосы на шоссе `host` от `from` до `to`: s съезда — это s шоссе плюс `rampOffset`. */
export function* laneEdges(
  host: Path,
  ramp: Path,
  lanes: number,
  from: number,
  to: number,
  rampOffset: number
): Steps<LaneEdges> {
  const half = lanes * RAMP_LANE_WIDTH * 0.5;
  const inner = sampleEdge(host, ramp, from, to, rampOffset, -half);
  yield;
  const outer = sampleEdge(host, ramp, from, to, rampOffset, half);
  return { inner, outer };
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
    edges: LaneEdges,
    open: AuxLane['open']
  ) {
    super();
    this.host = host;
    this.ramp = ramp;
    const { inner, outer } = edges;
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

  /** Переход по оси полосы на другую сторону узла. Дороги у узла не двигаются, поэтому он постоянный. */
  abstract readonly handoff: Handoff;
}

export class Diverge extends RampLink {
  protected override self(): AnyJunction {
    return this;
  }

  readonly kind = 'diverge';
  readonly hostFrom: number;
  readonly goreS: number;
  readonly handoff: Handoff;
  /** s на съезде, где он отделился от шоссе и стал отдельным полотном. */
  readonly rampFrom: number;
  /**
   * Откуда рисовать съезд. На клине он уже повёрнут к шоссе, и края среза полосы
   * торможения проецируются в разные s: с меньшего полотно начинается без щели.
   */
  readonly rampSeamFrom: number;

  constructor(f: {
    /** Шоссе A и съезд R; до клина s съезда — это s шоссе минус `hostFrom`. */
    host: Road;
    ramp: Ramp;
    /** s на A: начало клина полосы торможения и нос, где кончается асфальт клина. */
    hostFrom: number;
    goreS: number;
    /** Длина, на которой полоса растёт из нуля. */
    taper: number;
    edges: LaneEdges;
  }) {
    const { host, ramp, hostFrom, goreS, taper, edges } = f;
    super(host, ramp, 'decel', hostFrom, goreS, edges, (s) => Math.min(1, Math.max(0, (s - hostFrom) / taper)));
    this.hostFrom = hostFrom;
    this.goreS = goreS;
    this.handoff = this.handoffAt(this.center(goreS));
    this.rampFrom = this.handoff.toS;
    const seam = [this.lane.inner(goreS), this.lane.outer(goreS)].map((lat) => this.handoffAt(lat).toS);
    this.rampSeamFrom = Math.max(0, Math.min(...seam) - 0.1);
    this.attach();
  }

  /**
   * Решение на клине. Пока зазор не открылся — правее кромки хода уходим на съезд.
   * Когда зазор открыт — симметрично по центру островка безопасности (совпадает с AuxLanes.follow).
   */
  takesRamp(latOnHost: number): boolean {
    const sec = this.host.section(this.goreS - 1e-6);
    const edge = sec.coreRight;
    const inner = this.lane.inner(this.goreS);
    if (inner > edge + 0.05) return latOnHost >= (edge + inner) * 0.5;
    return latOnHost > edge;
  }

  spanOn(road: Road): Span {
    return road === this.host ? { from: this.hostFrom, to: this.goreS } : { from: 0, to: this.rampFrom };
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
    return road === this.host ? { ...this.handoff, to: this.ramp } : null;
  }

  describe(): string {
    return `diverge ${this.host.id}@${this.hostFrom.toFixed(0)}..${this.goreS.toFixed(0)} → ${this.ramp.id}@${this.rampFrom.toFixed(0)}`;
  }
}

/** Дальше этого от стыка съезд и шоссе ещё далеко друг от друга, м. */
const SEAM_REACH_M = 110;

export class Merge extends RampLink {
  protected override self(): AnyJunction {
    return this;
  }

  readonly kind = 'merge';
  readonly rampEnd: number;
  readonly hostFrom: number;
  readonly hostTo: number;
  readonly handoff: Handoff;

  constructor(f: {
    /** Шоссе B и съезд R. */
    host: Road;
    ramp: Ramp;
    /** s на R, где съезд становится разгонной полосой B, и s на B в этой точке. */
    rampEnd: number;
    hostFrom: number;
    /** s на B, откуда разгонная полоса начинает плавно сужаться в основной ход. */
    mergeFrom: number;
    /** s на B, где разгонная полоса кончилась. */
    hostTo: number;
    edges: LaneEdges;
  }) {
    const { host, ramp, rampEnd, hostFrom, mergeFrom, hostTo, edges } = f;
    const taperLen = Math.max(1, hostTo - mergeFrom);
    super(host, ramp, 'accel', hostFrom, hostTo, edges, (s) =>
      s <= mergeFrom ? 1 : 1 - smoothstep((s - mergeFrom) / taperLen)
    );
    this.rampEnd = rampEnd;
    this.hostFrom = hostFrom;
    this.hostTo = hostTo;
    this.handoff = { fromS: rampEnd, toS: hostFrom, shift: this.center(hostFrom) };
    this.attach();
  }

  spanOn(road: Road): Span {
    return road === this.host ? { from: this.hostFrom, to: this.hostTo } : { from: this.rampEnd, to: this.ramp.to };
  }

  /** Съезд ещё сам по себе, но уже подходит к шоссе: сколько метров между их кромками. null — далеко. */
  gapAt(road: Road, s: number): number | null {
    const left = (road === this.ramp ? this.rampEnd : this.hostFrom) - s;
    if (left < 0 || left > SEAM_REACH_M) return null;
    if (road === this.ramp) {
      const p = road.embed(s, road.section(s).left);
      const hit = this.host.path.project(p.x, p.z, this.hostFrom - left, 60);
      return Math.max(0, hit.lat - this.host.section(hit.s).coreRight);
    }
    const p = road.embed(s, road.section(s).coreRight);
    const hit = this.ramp.path.project(p.x, p.z, this.rampEnd - left, 60);
    return Math.max(0, this.ramp.section(hit.s).left - hit.lat);
  }

  override pass(road: Road, _prevS: number, s: number): Pass | null {
    return s < this.rampEnd ? null : this.exitFrom(road);
  }

  override exitFrom(road: Road): Pass | null {
    return road === this.ramp ? { ...this.handoff, to: this.host } : null;
  }

  describe(): string {
    return `merge ${this.ramp.id}@${this.rampEnd.toFixed(0)} → ${this.host.id}@${this.hostFrom.toFixed(0)}..${this.hostTo.toFixed(0)}`;
  }
}

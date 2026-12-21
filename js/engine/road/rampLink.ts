/**
 * Узлы съезда: шоссе-хозяин, съезд и вспомогательная полоса на шоссе (auxLanes.ts).
 *
 *   RampLink   — общее: ось полосы на шоссе — проекция оси съезда, поэтому
 *                полоса и съезд совпадают по построению, без второй формулы
 *   ├─ Diverge — отход с шоссе A: полоса торможения, на носу клина выбор
 *   └─ Merge   — въезд на шоссе B: конец съезда становится разгонной полосой
 */

import { RAMP_LANE_WIDTH, RAMP_SPEED } from './auxLanes.ts';
import type { AuxLane } from './auxLanes.ts';
import { Junction } from './junction.ts';
import type { AnyJunction, Handoff, Pass } from './junction.ts';
import { PATH_STEP } from './path.ts';
import type { Road } from './road.ts';

/** Таблица смещения оси съезда в кадре шоссе, по метру s шоссе. */
function sampleCenters(host: Road, ramp: Road, hostFrom: number, hostTo: number, rampOffset: number): Float64Array {
  const count = Math.max(2, Math.ceil((hostTo - hostFrom) / PATH_STEP) + 1);
  const lats = new Float64Array(count);
  let near = hostFrom;
  for (let i = 0; i < count; i++) {
    const sHost = Math.min(hostTo, hostFrom + i * PATH_STEP);
    const p = ramp.embed(sHost + rampOffset, 0);
    const hit = host.path.project(p.x, p.z, near, 30);
    near = hit.s;
    lats[i] = hit.lat;
  }
  return lats;
}

function tableAt(table: Float64Array, from: number, s: number): number {
  const f = Math.min(table.length - 1, Math.max(0, (s - from) / PATH_STEP));
  const i = Math.min(table.length - 2, Math.floor(f));
  const t = f - i;
  return (table[i] ?? 0) * (1 - t) + (table[i + 1] ?? 0) * t;
}

/**
 * Узел съезда: шоссе-хозяин, съезд и вспомогательная полоса на шоссе,
 * ось которой — проекция оси съезда. Полосу узел сам надевает на шоссе.
 */
abstract class RampLink extends Junction {
  abstract override readonly kind: 'diverge' | 'merge';
  readonly host: Road;
  readonly ramp: Road;
  readonly lane: AuxLane;

  protected constructor(host: Road, ramp: Road, lane: Omit<AuxLane, 'center'>, rampOffset: number) {
    super();
    this.host = host;
    this.ramp = ramp;
    const centers = sampleCenters(host, ramp, lane.from, lane.to, rampOffset);
    this.lane = { ...lane, center: (s) => tableAt(centers, lane.from, s) };
    host.addAux(this.lane);
  }

  roads(): Road[] {
    return [this.host, this.ramp];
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
  readonly rampOffset: number;

  /**
   * @param host шоссе A
   * @param ramp съезд R; до клина его s совпадает с s шоссе плюс `rampOffset`
   * @param hostFrom s на A, где начинается клин полосы торможения
   * @param goreS s на A, где кончается асфальт клина
   * @param taper длина клина, на которой полоса растёт из нуля
   */
  constructor(
    host: Road,
    ramp: Road,
    hostFrom: number,
    goreS: number,
    taper: number,
    rampOffset: number,
    side: 1 | -1 = 1,
    lanes = 1
  ) {
    super(
      host,
      ramp,
      {
        kind: 'decel',
        side,
        lanes,
        from: hostFrom,
        to: goreS,
        width: lanes * RAMP_LANE_WIDTH,
        speed: RAMP_SPEED,
        open: (s) => Math.min(1, Math.max(0, (s - hostFrom) / taper)),
      },
      rampOffset
    );
    this.hostFrom = hostFrom;
    this.goreS = goreS;
    this.rampOffset = rampOffset;
    this.attach();
  }

  /**
   * Решение на клине. В полосе торможения — на съезд, включая её ближний край,
   * когда полоса уже отошла. Пока она приклеена к ходу, линия разметки остаётся у шоссе.
   * Зазор между кромкой хода и полосой — не полоса.
   */
  takesRamp(latOnHost: number): boolean {
    const sec = this.host.section(this.goreS - 1e-6);
    const half = this.lane.width * 0.5;
    if (this.lane.side === -1) {
      const edge = sec.coreLeft;
      const inner = this.lane.center(this.goreS) + half;
      if (edge - inner > 0.05) return latOnHost <= inner;
      return latOnHost < edge;
    }
    const edge = sec.coreRight;
    const inner = this.lane.center(this.goreS) - half;
    if (inner > edge + 0.05) return latOnHost >= inner;
    return latOnHost > edge;
  }

  /** Переход на оси полосы торможения. */
  handoff(): Handoff {
    return this.handoffAt(this.lane.center(this.goreS));
  }

  /**
   * Переход на клине для точки с этим lat на шоссе. К носу клина съезд уже
   * повёрнут относительно шоссе и прошёл чуть больше метров, поэтому
   * постоянная поправка s и lat даёт скачок. Точка проецируется на ось съезда:
   * мировая точка на стыке не двигается при любом lat.
   */
  handoffAt(latOnHost: number): Handoff {
    const p = this.host.embed(this.goreS, latOnHost);
    const hit = this.ramp.path.project(p.x, p.z, this.goreS + this.rampOffset, 20);
    return { fromS: this.goreS, toS: hit.s, shift: hit.lat - latOnHost };
  }

  /** Переводит, только если за шаг пересекли нос клина, стоя в полосе торможения. */
  override pass(road: Road, prevS: number, s: number, lat: number): Pass | null {
    if (road !== this.host || !(prevS < this.goreS && s >= this.goreS) || !this.takesRamp(lat)) return null;
    return { ...this.handoffAt(lat), to: this.ramp };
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
    const center = this.lane.center(this.goreS);
    const half = this.lane.width * 0.5;
    const leftS = this.handoffAt(center - half).toS;
    const rightS = this.handoffAt(center + half).toS;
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

  /**
   * @param host шоссе B
   * @param ramp съезд R
   * @param rampEnd s на R, где съезд становится разгонной полосой B
   * @param hostFrom s на B в этой точке
   * @param hostTo s на B, где разгонная полоса кончилась
   */
  constructor(host: Road, ramp: Road, rampEnd: number, hostFrom: number, hostTo: number, side: 1 | -1 = 1, lanes = 1) {
    super(
      host,
      ramp,
      {
        kind: 'accel',
        side,
        lanes,
        from: hostFrom,
        to: hostTo,
        width: lanes * RAMP_LANE_WIDTH,
        speed: RAMP_SPEED,
        open: () => 1,
      },
      rampEnd - hostFrom
    );
    this.rampEnd = rampEnd;
    this.hostFrom = hostFrom;
    this.hostTo = hostTo;
    this.attach();
  }

  handoff(): Handoff {
    return { fromS: this.rampEnd, toS: this.hostFrom, shift: this.lane.center(this.hostFrom) };
  }

  override pass(road: Road, _prevS: number, s: number): Pass | null {
    if (road !== this.ramp || s < this.rampEnd) return null;
    return { ...this.handoff(), to: this.host };
  }

  describe(): string {
    return `merge ${this.ramp.id}@${this.rampEnd.toFixed(0)} → ${this.host.id}@${this.hostFrom.toFixed(0)}..${this.hostTo.toFixed(0)}`;
  }
}

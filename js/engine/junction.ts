/**
 * Узлы дорожного графа. Любая связь двух дорог — узел, и только узел.
 *
 *   Junction            — общее: какие дороги связывает, переводит ли ride, описание
 *   ├─ Continue         — шоссе кончилось, дальше прямо продолжение A'
 *   ├─ RampLink         — узел съезда: шоссе + съезд + вспомогательная полоса
 *   │  ├─ Diverge       — отход: полоса торможения на A, на клине выбор
 *   │  └─ Merge         — въезд: разгонная полоса на B, конец съезда
 *   └─ Crossing         — пролёт: A проходит над B. Никого не переводит
 *
 * Узел сам регистрируется в своих дорогах (Road.junctions), поэтому дорога
 * отвечает на вопросы о себе — «где я отдельное полотно», «есть ли подо мной
 * пролёт» — без перебора всей сети.
 *
 * Смещение вспомогательной полосы — это проекция оси съезда на шоссе,
 * поэтому полоса на шоссе и сам съезд совпадают по построению, без второй формулы.
 */

import { RAMP_LANE_WIDTH, RAMP_SPEED } from './road.ts';
import type { AuxLane, Road } from './road.ts';
import { PATH_STEP } from './path.ts';

/** Переход байка или машины с одной дороги на другую. */
export interface Handoff {
  /** s на дороге, с которой уходят. */
  fromS: number;
  /** s на дороге, на которую приходят. */
  toS: number;
  /** lat на новой дороге = lat на старой + shift. */
  shift: number;
}

/** Переход, который узел разрешил: куда и как пересчитать s и lat. */
export interface Pass extends Handoff {
  to: Road;
}

export type JunctionKind = 'continue' | 'diverge' | 'merge' | 'crossing';

export abstract class Junction {
  abstract readonly kind: JunctionKind;

  /** Регистрирует узел в его дорогах. Вызывает конструктор наследника, когда поля заданы. */
  protected attach(): void {
    for (const road of this.roads()) road.attach(this.self());
  }

  /** Убирает узел из дорог: сеть выбросила одну из них. */
  detach(): void {
    for (const road of this.roads()) road.detach(this.self());
  }

  /** Каждый наследник входит в AnyJunction: дорога хранит узлы с точным типом по `kind`. */
  private self(): AnyJunction {
    return this as unknown as AnyJunction;
  }

  /** Дороги, которые узел связывает. */
  abstract roads(): Road[];

  /**
   * Переводит ли узел ride с дороги `road`, которая за шаг прошла prevS → s при боковом lat.
   * Null — остаёмся на этой дороге.
   */
  pass(_road: Road, _prevS: number, _s: number, _lat: number): Pass | null {
    return null;
  }

  /** Строка для отладки: тип, дороги, ключевые s. */
  abstract describe(): string;
}

/** Шоссе кончилось: ride переходит на продолжение прямо с s = 0, lat не меняется. */
export class Continue extends Junction {
  readonly kind = 'continue';
  readonly from: Road;
  readonly endS: number;
  readonly to: Road;

  constructor(from: Road, endS: number, to: Road) {
    super();
    this.from = from;
    this.endS = endS;
    this.to = to;
    this.attach();
  }

  roads(): Road[] {
    return [this.from, this.to];
  }

  override pass(road: Road, _prevS: number, s: number): Pass | null {
    if (road !== this.from || s < this.endS) return null;
    return { fromS: this.endS, toS: 0, shift: 0, to: this.to };
  }

  describe(): string {
    return `continue ${this.from.id}@${this.endS.toFixed(0)} → ${this.to.id}`;
  }
}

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
export abstract class RampLink extends Junction {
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
  constructor(host: Road, ramp: Road, hostFrom: number, goreS: number, taper: number, rampOffset: number) {
    super(host, ramp, {
      kind: 'decel',
      from: hostFrom,
      to: goreS,
      width: RAMP_LANE_WIDTH,
      speed: RAMP_SPEED,
      open: (s) => Math.min(1, Math.max(0, (s - hostFrom) / taper)),
    }, rampOffset);
    this.hostFrom = hostFrom;
    this.goreS = goreS;
    this.rampOffset = rampOffset;
    this.attach();
  }

  /**
   * Решение на клине. В полосе торможения — на съезд, включая её левый край,
   * когда полоса уже отошла. Пока она приклеена к ходу, линия разметки остаётся у шоссе.
   * Зазор между кромкой хода и полосой — не полоса.
   */
  takesRamp(latOnHost: number): boolean {
    const edge = this.host.section(this.goreS - 1e-6).coreRight;
    const inner = this.lane.center(this.goreS) - RAMP_LANE_WIDTH / 2;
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

  describe(): string {
    return `diverge ${this.host.id}@${this.hostFrom.toFixed(0)}..${this.goreS.toFixed(0)} → ${this.ramp.id}@${this.rampFrom.toFixed(0)}`;
  }
}

export class Merge extends RampLink {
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
  constructor(host: Road, ramp: Road, rampEnd: number, hostFrom: number, hostTo: number) {
    super(host, ramp, {
      kind: 'accel',
      from: hostFrom,
      to: hostTo,
      width: RAMP_LANE_WIDTH,
      speed: RAMP_SPEED,
      open: () => 1,
    }, rampEnd - hostFrom);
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

/** Запас пролёта за кромкой нижней дороги, метры: под ним ни откосов, ни насыпи. */
export const SPAN_MARGIN_M = 8;

export class Crossing extends Junction {
  readonly kind = 'crossing';
  readonly over: Road;
  readonly overS: number;
  readonly under: Road;
  readonly underS: number;

  constructor(over: Road, overS: number, under: Road, underS: number) {
    super();
    this.over = over;
    this.overS = overS;
    this.under = under;
    this.underS = underS;
    this.attach();
  }

  roads(): Road[] {
    return [this.over, this.under];
  }

  /** Высота проезжей части моста над нижней дорогой. */
  clearance(): number {
    return this.over.path.y(this.overS) - this.under.path.y(this.underS);
  }

  /** Половина пролёта по верхней дороге: ширина нижней от оси до кромки. */
  spanHalf(): number {
    return this.under.section(this.underS).right;
  }

  /**
   * Точка `s` дороги `road` у пересечения: в пределах ширины другой дороги плюс margin.
   * Для верхней дороги — это пролёт, для нижней — место под мостом.
   */
  covers(road: Road, s: number, margin = 0): boolean {
    if (road === this.over) return Math.abs(s - this.overS) < this.spanHalf() + margin;
    if (road === this.under) return Math.abs(s - this.underS) < this.over.section(this.overS).right + margin;
    return false;
  }

  describe(): string {
    return `crossing ${this.over.id}@${this.overS.toFixed(0)} над ${this.under.id}@${this.underS.toFixed(0)}, зазор ${this.clearance().toFixed(1)} м`;
  }
}

export type AnyJunction = Continue | Diverge | Merge | Crossing;

/**
 * Узлы дорожного графа. Любая связь двух дорог — узел, и только узел.
 *
 *   Junction            — общее: какие дороги связывает, переводит ли ride, описание
 *   ├─ Continue         — шоссе кончилось, дальше прямо продолжение A'
 *   ├─ RampLink         — узел съезда: шоссе + съезд + вспомогательная полоса (rampLink.ts)
 *   │  ├─ Diverge       — отход: полоса торможения на A, на клине выбор
 *   │  └─ Merge         — въезд: разгонная полоса на B, конец съезда
 *   └─ Crossing         — пролёт: A проходит над B. Никого не переводит
 *
 * Узел сам регистрируется в своих дорогах (Road.junctions), поэтому дорога
 * отвечает на вопросы о себе — «где я отдельное полотно», «есть ли подо мной
 * пролёт» — без перебора всей сети.
 */

import type { Road } from './road.ts';
import type { Diverge, Merge } from './rampLink.ts';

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

  /** Сам узел с точным типом: дорога хранит узлы как AnyJunction, различая их по `kind`. */
  protected abstract self(): AnyJunction;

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
  protected override self(): AnyJunction {
    return this;
  }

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

/** Запас пролёта за кромкой нижней дороги, метры: под ним ни откосов, ни насыпи. */
export const SPAN_MARGIN_M = 8;

export class Crossing extends Junction {
  protected override self(): AnyJunction {
    return this;
  }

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

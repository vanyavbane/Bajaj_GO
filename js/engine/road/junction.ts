/**
 * Узлы дорожного графа. Любая связь двух дорог — узел, и только узел.
 *
 *   Junction            — общее: какие дороги связывает, переводит ли ride, описание
 *   ├─ RampLink         — узел съезда: шоссе + съезд + вспомогательная полоса (rampLink.ts)
 *   │  ├─ Diverge       — отход: полоса торможения на A, на клине выбор
 *   │  └─ Merge         — въезд: разгонная полоса на B, конец съезда
 *   └─ Crossing         — пролёт одной дороги над другой, под любым углом. Никого не переводит
 *
 * Узел сам регистрируется в своих дорогах (Road.junctions), поэтому дорога
 * отвечает на вопросы о себе — «где я отдельное полотно», «есть ли подо мной
 * пролёт» — без перебора всей сети.
 */

import { headingDelta } from './path.ts';
import type { Road, Span } from './road.ts';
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

export type JunctionKind = 'diverge' | 'merge' | 'crossing';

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

  /** Место узла на дороге `road`, метры её s. Дорогу нельзя обрезать, пока на этом отрезке есть живой узел. */
  abstract spanOn(road: Road): Span;

  /**
   * Переводит ли узел ride с дороги `road`, которая за шаг прошла prevS → s при боковом lat.
   * Null — остаёмся на этой дороге.
   */
  pass(_road: Road, _prevS: number, _s: number, _lat: number): Pass | null {
    return null;
  }

  /** Куда узел выводит с дороги `road`, если ехать вперёд. Null — никуда. */
  exitFrom(_road: Road): Pass | null {
    return null;
  }

  /** Строка для отладки: тип, дороги, ключевые s. */
  abstract describe(): string;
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

  spanOn(road: Road): Span {
    const at = road === this.over ? this.overS : this.underS;
    const reach = this.reach(road);
    return { from: at - reach, to: at + reach };
  }

  /** Высота проезжей части моста над нижней дорогой. */
  clearance(): number {
    return this.over.path.y(this.overS) - this.under.path.y(this.underS);
  }

  /** Половина ширины дороги в точке пересечения. */
  private halfOf(road: Road): number {
    const sec = road.section(road === this.over ? this.overS : this.underS);
    return Math.max(-sec.left, sec.right);
  }

  /**
   * Сколько метров дороги `road` в каждую сторону от точки пересечения занимает другая.
   * Под прямым углом — половина её ширины, наискосок — больше на долю своей ширины.
   */
  reach(road: Road): number {
    const other = road === this.over ? this.under : this.over;
    const angle = this.angle();
    return (this.halfOf(other) + this.halfOf(road) * Math.abs(Math.cos(angle))) / Math.abs(Math.sin(angle));
  }

  /** Угол от курса нижней дороги к курсу верхней. */
  private angle(): number {
    return headingDelta(this.under.pose(this.underS).heading, this.over.pose(this.overS).heading);
  }

  /** s верхней дороги, где её точка с боковым `lat` стоит над `underLat` нижней: так опоры встают вдоль кромки. */
  overAt(underLat: number, lat: number): number {
    const angle = this.angle();
    return this.overS + (underLat - lat * Math.cos(angle)) / Math.sin(angle);
  }

  /**
   * Точка `s` дороги `road` у пересечения: в пределах ширины другой дороги плюс margin.
   * Для верхней дороги — это пролёт, для нижней — место под мостом.
   */
  covers(road: Road, s: number, margin = 0): boolean {
    const at = road === this.over ? this.overS : road === this.under ? this.underS : null;
    return at != null && Math.abs(s - at) < this.reach(road) + margin;
  }

  describe(): string {
    return `crossing ${this.over.id}@${this.overS.toFixed(0)} над ${this.under.id}@${this.underS.toFixed(0)}, зазор ${this.clearance().toFixed(1)} м`;
  }
}

export type AnyJunction = Diverge | Merge | Crossing;

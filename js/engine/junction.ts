/**
 * Узлы дорожного графа.
 *
 * Diverge — отход съезда: на шоссе A надевается полоса торможения [0, gore].
 *   Пока зазор меньше goreGap, полоса — часть A. На клине байк либо уже в ней
 *   (переходит на съезд), либо нет (остаётся на A, полоса кончается).
 * Merge — въезд: на шоссе B надевается разгонная полоса. Съезд кончается там,
 *   где она начинается, и байк переходит на B в эту полосу.
 * Crossing — мост: A проходит над B. Только данные для отрисовки и столкновений.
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

export class Diverge {
  readonly kind = 'diverge';
  readonly lane: AuxLane;
  readonly host: Road;
  readonly ramp: Road;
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
    this.host = host;
    this.ramp = ramp;
    this.hostFrom = hostFrom;
    this.goreS = goreS;
    this.rampOffset = rampOffset;
    const centers = sampleCenters(host, ramp, hostFrom, goreS, rampOffset);
    this.lane = {
      kind: 'decel',
      from: hostFrom,
      to: goreS,
      width: RAMP_LANE_WIDTH,
      speed: RAMP_SPEED,
      center: (s) => tableAt(centers, hostFrom, s),
      open: (s) => Math.min(1, Math.max(0, (s - hostFrom) / taper)),
    };
    host.addAux(this.lane);
  }

  /**
   * Решение на клине. Байк или машина в полосе торможения уходит на съезд.
   * Граница — середина между кромкой хода и осью полосы.
   */
  takesRamp(latOnHost: number): boolean {
    const edge = this.host.section(this.goreS - 1e-6).coreRight;
    const center = this.lane.center(this.goreS);
    return latOnHost > (edge + center) * 0.5;
  }

  handoff(): Handoff {
    return { fromS: this.goreS, toS: this.goreS + this.rampOffset, shift: -this.lane.center(this.goreS) };
  }
}

export class Merge {
  readonly kind = 'merge';
  readonly lane: AuxLane;
  readonly host: Road;
  readonly ramp: Road;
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
    this.host = host;
    this.ramp = ramp;
    this.rampEnd = rampEnd;
    this.hostFrom = hostFrom;
    this.hostTo = hostTo;
    const offset = rampEnd - hostFrom;
    const centers = sampleCenters(host, ramp, hostFrom, hostTo, offset);
    this.lane = {
      kind: 'accel',
      from: hostFrom,
      to: hostTo,
      width: RAMP_LANE_WIDTH,
      speed: RAMP_SPEED,
      center: (s) => tableAt(centers, hostFrom, s),
      open: () => 1,
    };
    host.addAux(this.lane);
  }

  handoff(): Handoff {
    return { fromS: this.rampEnd, toS: this.hostFrom, shift: this.lane.center(this.hostFrom) };
  }
}

export class Crossing {
  readonly kind = 'crossing';
  readonly over: Road;
  readonly overS: number;
  readonly under: Road;
  readonly underS: number;

  constructor(over: Road, overS: number, under: Road, underS: number) {
    this.over = over;
    this.overS = overS;
    this.under = under;
    this.underS = underS;
  }

  /** Высота проезжей части моста над нижней дорогой. */
  clearance(): number {
    return this.over.path.y(this.overS) - this.under.path.y(this.underS);
  }
}

export type Junction = Diverge | Merge | Crossing;

/**
 * Постройка зоны: шоссе со своей будущей развязкой.
 *
 * Шоссе строится сразу вместе с планом развязки: волны биома гаснут к началу
 * и к месту отхода съезда, поэтому развязка всегда стоит на ровном прямом месте,
 * а поза в точке отхода известна заранее — это просто start + f · u.
 * Съезд, шоссе B и продолжение прямо (A') кладёт layZone(), когда игрок подъезжает.
 *
 * Здесь только постройка: функции возвращают дороги и узлы, а хранит их
 * RoadNetwork (network.ts). Номера дорог выдаёт сеть.
 */

import { BIOMES } from '../world/biomes.ts';
import { goreOf } from './auxLanes.ts';
import { exitForZone, layInterchange, rampBlend } from './interchange.ts';
import type { ExitSpec, Interchange } from './interchange.ts';
import { Continue, Crossing } from './junction.ts';
import { Diverge, Merge } from './rampLink.ts';
import { Path, wavyPath } from './path.ts';
import type { PathPiece, PathStart } from './path.ts';
import { makeProfile } from './profile.ts';
import { BIOME_FADE_M, Highway, Ramp } from './road.ts';
import { biomeChoices, visitAfter } from './plan.ts';
import type { ZoneChoice } from './plan.ts';

/** Длина зоны по маршруту: от развязки до развязки. */
export const ZONE_M = 1500;
/** Длина, на которой волны биома нарастают от нуля и гаснут к развязке. */
const CALM_M = 300;
/** Вантовый мост: начинается через столько метров после ровного начала шоссе. */
const BRIDGE_AFTER_M = 150;
/** Длина пролёта вантового моста. */
const BRIDGE_SPAN_M = 600;
/** Хвост шоссе после развязки: на нём биом сменяется на биом прямого хода. */
const TAIL_M = BIOME_FADE_M + 50;

/**
 * Зона — шоссе и его развязка. Что шоссе знает о развязке ещё до того, как она
 * положена, в метрах s этого шоссе. Игра не складывает числа геометрии сама:
 * «где нос клина», «какой отрезок занят развязкой» — здесь, а где мост, знает
 * узел пересечения (Road.crossings).
 *
 *   divergeS ── клин и полоса торможения ── goreS (нос) ── мост ── clearS ── endS
 */
export class Zone {
  readonly road: Highway;
  /** Номер зоны по маршруту: фаза волн и щиты. */
  readonly zone: number;
  readonly biome: number;
  readonly visits: number[];
  readonly choice: ZoneChoice;
  /** Начало клина полосы торможения. */
  readonly divergeS: number;
  /** Геометрия развязки, метры от начала клина (interchange.ts). */
  readonly ix: Interchange;
  /** Съезд, B, продолжение и узлы — когда развязку положили. */
  laid: LaidZone | null = null;

  constructor(f: Pick<Zone, 'road' | 'zone' | 'biome' | 'visits' | 'choice' | 'divergeS' | 'ix'>) {
    this.road = f.road;
    this.zone = f.zone;
    this.biome = f.biome;
    this.visits = f.visits;
    this.choice = f.choice;
    this.divergeS = f.divergeS;
    this.ix = f.ix;
  }

  /** Нос клина: здесь кончается асфальт между ходом и съездом, здесь решается, куда едет байк. */
  get goreS(): number {
    return this.divergeS + this.ix.goreS;
  }

  /** Развязка кончилась: мост позади, шоссе снова на земле и само по себе. */
  get clearS(): number {
    return this.divergeS + this.ix.clearS;
  }

  /** Конец шоссе: дальше продолжение прямо. */
  get endS(): number {
    return this.road.length;
  }

  /** Точка указателя на носу клина: чуть за концом асфальта, посередине зазора. lat — от оси шоссе. */
  nose(): { s: number; lat: number } {
    const sec = this.road.section(this.goreS - 1);
    const gore = goreOf(sec);
    return { s: this.goreS + 3, lat: gore ? (gore.from + gore.to) * 0.5 : sec.coreRight + 1.7 };
  }

  describe(): string {
    const id = (b: number) => BIOMES[b]?.id ?? String(b);
    const f = (v: number) => v.toFixed(0);
    return (
      `зона ${this.zone} [${this.ix.spec.kind}], ${id(this.biome)} → прямо ${id(this.choice.straight)} / съезд ${id(this.choice.exit)}` +
      ` · отход @${f(this.divergeS)}, клин @${f(this.goreS)}, свободно с @${f(this.clearS)}, конец @${f(this.endS)}` +
      (this.laid ? '' : ' (не положена)')
    );
  }
}

/** Положенная развязка: съезд, шоссе B, продолжение прямо и узлы между ними. */
export interface LaidZone {
  ramp: Ramp;
  b: Highway;
  next: Highway;
  diverge: Diverge;
  merge: Merge;
  crossing: Crossing;
  onward: Continue;
}

/** Где начинается шоссе и где на нём отход его развязки. */
export interface HighwaySpec {
  start: PathStart;
  /** Подход до прямой: B приходит к развязке не всегда прямо. Лежит внутри `calmUntil`. */
  lead?: readonly PathPiece[];
  biome: number;
  visits: number[];
  zone: number;
  /** Первые метры ровно и прямо: там может лежать чужая развязка. */
  calmUntil: number;
  /** Желаемый отход своей развязки, метры от начала. */
  divergeS: number;
  /** Тип развязки. Не задан — по номеру зоны. */
  exit?: ExitSpec;
}

const PROFILES = BIOMES.map((biome) => makeProfile(biome.road.x, biome.road.y));

/** Сглаживание с нулевыми первой и второй производной на концах: волна входит без рывка руля. */
function smootherstep(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * u * (u * (u * 6 - 15) + 10);
}

function biomeOf(index: number) {
  const b = BIOMES[index];
  if (!b) throw new Error(`Нет биома ${index}`);
  return b;
}

function halfWidth(biome: number): number {
  const b = biomeOf(biome);
  return b.lanes * b.laneWidth * 0.5;
}

function rightLaneOffset(biome: number): number {
  const b = biomeOf(biome);
  return (b.lanes - 1) * 0.5 * b.laneWidth;
}

/** Шоссе с планом своей развязки. Сама развязка ещё не положена. */
export function planHighway(id: string, spec: HighwaySpec): Zone {
  const { start, biome, visits, zone, calmUntil } = spec;
  const choice = biomeChoices(biome, visits);
  // Шоссе вантового моста: пролёт прямо после ровного начала, развязка — после моста.
  const bridged = BIOMES[biome]?.id === 'cable_bridge';
  const bridge = bridged ? { from: calmUntil + BRIDGE_AFTER_M, to: calmUntil + BRIDGE_AFTER_M + BRIDGE_SPAN_M } : null;
  const divergeAt = Math.max(spec.divergeS, calmUntil + CALM_M * 2 + 100, bridge ? bridge.to + CALM_M : 0);
  const lead = spec.lead ? Path.build(start, spec.lead) : null;
  const straightFrom = lead ? lead.length : 0;
  const base = lead ? lead.pose(straightFrom) : { ...start, fx: Math.sin(start.heading), fz: -Math.cos(start.heading) };
  const origin: PathStart = {
    x: base.x + base.fx * (divergeAt - straightFrom),
    z: base.z + base.fz * (divergeAt - straightFrom),
    heading: base.heading,
  };
  const ix = layInterchange({
    spec: spec.exit ?? exitForZone(zone),
    origin,
    aRight: halfWidth(biome),
    bRight: halfWidth(choice.exit),
    bRightLane: rightLaneOffset(choice.exit),
  });
  const clearU = divergeAt + ix.clearS;
  const profile = PROFILES[biome];
  if (!profile) throw new Error(`Нет профиля биома ${biome}`);
  // Фаза волн своя у каждой зоны, чтобы шоссе одного биома не повторялись.
  const phase = zone * ZONE_M;
  const env = (u: number): number =>
    smootherstep((u - calmUntil) / CALM_M) * (1 - smootherstep((u - (divergeAt - CALM_M)) / CALM_M));
  const path = wavyPath(
    base,
    clearU + TAIL_M,
    (u) => env(u) * profile.x(u + phase),
    (u) => env(u) * profile.y(u + phase) + (u > divergeAt ? ix.hostY(u - divergeAt) : 0),
    lead
  );
  // На ровном участке s и u сдвинуты на постоянную: волны удлинили путь.
  const stretch = path.project(origin.x, origin.z, divergeAt + 40, 200).s - divergeAt;
  // У моста волн нет (амплитуда биома нулевая), поэтому s пролёта совпадает с u.
  const road = new Highway(
    id,
    path,
    [
      { from: 0, biome },
      { from: clearU + stretch, biome: choice.straight },
    ],
    bridge
  );
  return new Zone({ road, zone, biome, visits, choice, divergeS: divergeAt + stretch, ix });
}

/**
 * Кладёт развязку шоссе: съезд, шоссе B и продолжение прямо, с узлами между ними.
 * `nextId` выдаёт номер новой дороги, `addHighway` строит и регистрирует шоссе в сети.
 */
export function layZone(
  plan: Zone,
  nextId: (prefix: string) => string,
  addHighway: (spec: HighwaySpec) => Zone
): LaidZone {
  const { ix, road: host, choice, divergeS } = plan;
  const { spec, bridge } = ix;

  const ramp = new Ramp(
    nextId('R'),
    ix.ramp,
    (s) => ({ from: plan.biome, to: choice.exit, t: rampBlend(ix, s) }),
    spec.lanes
  );

  // B: ровно до конца разгонной полосы, отход своей развязки — через зону по маршруту.
  const b = addHighway({
    start: ix.bStart,
    lead: spec.lead,
    biome: choice.exit,
    visits: visitAfter(plan.visits, choice.exit),
    zone: plan.zone + 1,
    calmUntil: ix.bMergeS + 100,
    divergeS: ix.bAccelS + Math.max(ZONE_M - ix.accelS, 400),
  }).road;

  // A': продолжение прямо с конца шоссе, в биоме прямого хода.
  const next = addHighway({
    start: host.pose(plan.endS),
    biome: choice.straight,
    visits: visitAfter(plan.visits, choice.straight),
    zone: plan.zone + 1,
    calmUntil: 0,
    divergeS: ZONE_M - (plan.endS - divergeS),
  }).road;

  const hostS = divergeS + bridge.hostS;
  return {
    ramp,
    b,
    next,
    diverge: new Diverge({ host, ramp, hostFrom: divergeS, goreS: plan.goreS, taper: spec.taper }),
    merge: new Merge({ host: b, ramp, rampEnd: ix.accelS, hostFrom: ix.bAccelS, hostTo: ix.bMergeS }),
    crossing:
      bridge.over === 'host'
        ? new Crossing(host, hostS, b, bridge.otherS)
        : new Crossing(ramp, bridge.otherS, host, hostS),
    onward: new Continue(host, plan.endS, next),
  };
}

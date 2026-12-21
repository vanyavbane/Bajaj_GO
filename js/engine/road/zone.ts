/**
 * Постройка зоны: кусок шоссе со своей будущей развязкой.
 *
 * Шоссе — одна дорога, и растёт оно зонами: planZone() строит следующий кусок
 * сразу вместе с планом развязки. Волны биома гаснут к началу куска и к месту
 * отхода съезда, поэтому развязка всегда стоит на ровном прямом месте, куски
 * сходятся без излома, а поза в точке отхода известна заранее — start + f · u.
 * Съезд и шоссе B кладёт layZone(), когда игрок подъезжает; тогда же сеть
 * достраивает само шоссе куском из onwardSpec().
 *
 * Здесь только постройка: функции возвращают дороги и узлы, а хранит их
 * RoadNetwork (network.ts). Номера дорог выдаёт сеть.
 */

import { BIOMES } from '../world/biomes.ts';
import { goreOf } from './auxLanes.ts';
import { exitForZone, layInterchange, rampBlend } from './interchange.ts';
import type { ExitSpec, Interchange } from './interchange.ts';
import { Crossing } from './junction.ts';
import { Diverge, Merge } from './rampLink.ts';
import { Path, wavyPath } from './path.ts';
import type { PathPiece, PathStart } from './path.ts';
import { makeProfile } from './profile.ts';
import { BIOME_FADE_M, Ramp } from './road.ts';
import type { Highway, HighwayPiece } from './road.ts';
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

/** План зоны до постройки шоссе: метры от начала её куска. */
export interface ZonePlan {
  /** Номер зоны по маршруту: фаза волн и щиты. */
  zone: number;
  biome: number;
  visits: number[];
  choice: ZoneChoice;
  divergeS: number;
  ix: Interchange;
}

/**
 * Зона — участок шоссе с одной развязкой. Что шоссе знает о развязке ещё до того,
 * как она положена, в метрах s этого шоссе. Игра не складывает числа геометрии сама:
 * «где нос клина», «какой отрезок занят развязкой» — здесь, а где мост, знает
 * узел пересечения (Road.crossings).
 *
 *   divergeS ── клин и полоса торможения ── goreS (нос) ── мост ── clearS ── endS
 */
export class Zone {
  readonly road: Highway;
  readonly zone: number;
  readonly biome: number;
  readonly visits: number[];
  readonly choice: ZoneChoice;
  /** Начало клина полосы торможения. */
  readonly divergeS: number;
  /** Конец зоны: дальше следующая, на том же шоссе. */
  readonly endS: number;
  /** Геометрия развязки, метры от начала клина (interchange.ts). */
  readonly ix: Interchange;
  /** Съезд, B и узлы — когда развязку положили. */
  laid: LaidZone | null = null;

  /** Зона последнего куска шоссе, который начался на `at`. */
  constructor(road: Highway, at: number, plan: ZonePlan) {
    this.road = road;
    this.zone = plan.zone;
    this.biome = plan.biome;
    this.visits = plan.visits;
    this.choice = plan.choice;
    this.divergeS = at + plan.divergeS;
    this.endS = road.to;
    this.ix = plan.ix;
  }

  /** Нос клина: здесь кончается асфальт между ходом и съездом, здесь решается, куда едет байк. */
  get goreS(): number {
    return this.divergeS + this.ix.goreS;
  }

  /** Развязка кончилась: мост позади, шоссе снова на земле и само по себе. */
  get clearS(): number {
    return this.divergeS + this.ix.clearS;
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

/** Положенная развязка: съезд, шоссе B и узлы между ними. */
export interface LaidZone {
  ramp: Ramp;
  b: Highway;
  diverge: Diverge;
  merge: Merge;
  crossing: Crossing;
}

/** Где начинается кусок шоссе и где на нём отход развязки. */
export interface ZoneSpec {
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

/** Кусок шоссе и план развязки на нём. Сама развязка ещё не положена. */
export function planZone(spec: ZoneSpec): { piece: HighwayPiece; plan: ZonePlan } {
  const { start, biome, visits, zone, calmUntil } = spec;
  const choice = biomeChoices(biome, visits);
  // Шоссе вантового моста: пролёт прямо после ровного начала, развязка — после моста.
  const bridged = BIOMES[biome]?.id === 'cable_bridge';
  const bridge = bridged ? { from: calmUntil + BRIDGE_AFTER_M, to: calmUntil + BRIDGE_AFTER_M + BRIDGE_SPAN_M } : null;
  const divergeAt = Math.max(spec.divergeS, calmUntil + CALM_M * 2 + 100, bridge ? bridge.to + CALM_M : 0);
  const lead = spec.lead ? Path.build(start, spec.lead) : null;
  const straightFrom = lead ? lead.to : 0;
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
  const stretches = [
    { from: 0, biome },
    { from: clearU + stretch, biome: choice.straight },
  ];
  return {
    piece: { path, stretches, bridge },
    plan: { zone, biome, visits, choice, divergeS: divergeAt + stretch, ix },
  };
}

/** Следующий кусок того же шоссе, за развязкой зоны: в биоме прямого хода, с конца прошлого. */
export function onwardSpec({ road, zone, visits, choice, divergeS, endS }: Zone): ZoneSpec {
  return {
    start: road.pose(endS),
    biome: choice.straight,
    visits: visitAfter(visits, choice.straight),
    zone: zone + 1,
    calmUntil: 0,
    divergeS: ZONE_M - (endS - divergeS),
  };
}

/**
 * Кладёт развязку зоны: съезд и шоссе B, с узлами между ними.
 * `nextId` выдаёт номер новой дороги, `addHighway` строит и регистрирует шоссе в сети.
 */
export function layZone(
  plan: Zone,
  nextId: (prefix: string) => string,
  addHighway: (spec: ZoneSpec) => Highway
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
  });

  const hostS = divergeS + bridge.hostS;
  return {
    ramp,
    b,
    diverge: new Diverge({ host, ramp, hostFrom: divergeS, goreS: plan.goreS, taper: spec.taper }),
    merge: new Merge({ host: b, ramp, rampEnd: ix.accelS, hostFrom: ix.bAccelS, hostTo: ix.bMergeS }),
    crossing:
      bridge.over === 'host'
        ? new Crossing(host, hostS, b, bridge.otherS)
        : new Crossing(ramp, bridge.otherS, host, hostS),
  };
}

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
import { RAMP_LANE_WIDTH, goreOf } from './auxLanes.ts';
import { branchForZone } from './branch.ts';
import type { BranchSpec } from './branch.ts';
import { layInterchange, rampBlend } from './interchange.ts';
import type { Interchange } from './interchange.ts';
import { Continue, Crossing } from './junction.ts';
import { Diverge, Merge } from './rampLink.ts';
import { wavyPath } from './path.ts';
import type { PathStart } from './path.ts';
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
/** Хвост шоссе после горба моста: на нём биом сменяется на биом прямого хода. */
const TAIL_M = BIOME_FADE_M + 50;

/**
 * Зона — шоссе и его развязка. Что шоссе знает о развязке ещё до того, как она
 * положена, и вопросы о ней в метрах s этого шоссе. Игра не складывает числа
 * геометрии сама: «где нос клина», «где кончается горб», «какой отрезок занят
 * развязкой» — здесь.
 *
 *   divergeS ── клин и полоса торможения ── goreS (нос) ── crossS (мост) ── humpEndS ── endS
 */
export class Zone {
  readonly road: Highway;
  /** Номер зоны по маршруту: фаза волн и щиты. */
  readonly zone: number;
  readonly biome: number;
  readonly visits: number[];
  readonly choice: ZoneChoice;
  /** s на шоссе, где начинается полоса торможения. */
  readonly divergeS: number;
  /** s на шоссе, где оно кончается и начинается продолжение прямо. */
  readonly endS: number;
  /** Тип развилки этой зоны (правый 90°, Y-развилка, правый/левый 45°). */
  readonly branch: BranchSpec;
  /** Геометрия развязки в её собственном кадре (interchange.ts). */
  readonly ix: Interchange;
  /** Съезд, B, продолжение и узлы — когда развязку положили. */
  laid: LaidZone | null = null;

  constructor(f: Omit<Zone, 'laid' | 'goreS' | 'crossS' | 'humpEndS' | 'span' | 'nose' | 'describe'>) {
    this.road = f.road;
    this.zone = f.zone;
    this.biome = f.biome;
    this.visits = f.visits;
    this.choice = f.choice;
    this.divergeS = f.divergeS;
    this.endS = f.endS;
    this.branch = f.branch;
    this.ix = f.ix;
  }

  /** Нос клина: здесь кончается асфальт между ходом и съездом, здесь решается, куда едет байк. */
  get goreS(): number {
    return this.divergeS + this.ix.rampGoreS;
  }

  /** Середина моста над шоссе B. */
  get crossS(): number {
    return this.divergeS + this.ix.aCrossS;
  }

  /** Конец горба моста: дальше шоссе снова на земле. */
  get humpEndS(): number {
    return this.crossS + this.ix.humpHalf;
  }

  /** Отрезок шоссе, занятый развязкой: от начала клина до конца горба, с запасом. */
  span(margin = 0): { from: number; to: number } {
    return { from: this.divergeS - margin, to: this.humpEndS + margin };
  }

  /**
   * Точка указателя на носу клина: чуть за концом асфальта, посередине зазора
   * между ходом шоссе и полосой торможения (справа или слева). lat — от оси шоссе.
   */
  nose(): { s: number; lat: number } {
    const sec = this.road.section(this.goreS - 1);
    const gore = goreOf(sec);
    if (gore) return { s: this.goreS + 3, lat: (gore.from + gore.to) * 0.5 };
    const lat = this.branch.side === -1 ? sec.coreLeft - 1.7 : sec.coreRight + 1.7;
    return { s: this.goreS + 3, lat };
  }

  describe(): string {
    const id = (b: number) => BIOMES[b]?.id ?? String(b);
    const f = (v: number) => v.toFixed(0);
    return (
      `зона ${this.zone} [${this.branch.kind}], ${id(this.biome)} → прямо ${id(this.choice.straight)} / съезд ${id(this.choice.exit)}` +
      ` · отход @${f(this.divergeS)}, клин @${f(this.goreS)}, мост @${f(this.crossS)}, горб до @${f(this.humpEndS)}, конец @${f(this.endS)}` +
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
  crossing: Crossing | null;
  onward: Continue;
}

/** Где начинается шоссе и где на нём отход его развязки. */
export interface HighwaySpec {
  start: PathStart;
  biome: number;
  visits: number[];
  zone: number;
  /** Первые метры ровно и прямо: там может лежать чужая развязка. */
  calmUntil: number;
  /** Желаемый отход своей развязки, метры от начала. */
  divergeS: number;
  /** Явный тип развилки (если не задан, выбирается детерминированно по номеру зоны). */
  branch?: BranchSpec;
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
  const fx = Math.sin(start.heading);
  const fz = -Math.cos(start.heading);
  const origin: PathStart = { x: start.x + fx * divergeAt, z: start.z + fz * divergeAt, heading: start.heading };
  const branch = spec.branch ?? branchForZone(zone);
  const ix = layInterchange({
    origin,
    aRightEdge: halfWidth(biome),
    bRightEdge: halfWidth(choice.exit),
    bRightLane: rightLaneOffset(choice.exit),
    rampWidth: branch.rampLanes * RAMP_LANE_WIDTH,
    branch,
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
    (u) => env(u) * profile.y(u + phase) + (u > divergeAt ? humpOf(u) : 0)
  );
  // На ровном участке s и u сдвинуты на постоянную: волны удлинили путь.
  const stretch = path.project(origin.x, origin.z, divergeAt + 40, 200).s - divergeAt;
  // У моста волн нет (амплитуда биома нулевая), поэтому s пролёта совпадает с u.
  const road = new Highway(
    id,
    path,
    [
      { from: 0, biome },
      { from: crossU + stretch + ix.humpHalf, biome: choice.straight },
    ],
    bridge
  );
  return new Zone({ road, zone, biome, visits, choice, divergeS: divergeAt + stretch, endS: path.length, branch, ix });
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
  const { ix, road: host, choice, branch } = plan;
  const sDiv = plan.divergeS;
  const hostBiome = plan.biome;

  const ramp = new Ramp(
    nextId('R'),
    ix.ramp,
    (s) => ({ from: hostBiome, to: choice.exit, t: rampBlend(ix, s) }),
    branch.rampLanes
  );

  // B: ровно и прямо до конца разгонной полосы, отход своей развязки — через зону по маршруту.
  const bStart = ix.b.pose(0);
  const rampEndS = ix.rampMergeS - ix.shape.accel;
  const bEntryS = ix.bMergeS - ix.shape.accel - ix.shape.merge;
  const odoAtB = ix.rampGoreS + (rampEndS - ix.rampGoreS);
  const b = addHighway({
    start: { x: bStart.x, z: bStart.z, heading: bStart.heading },
    biome: choice.exit,
    visits: visitAfter(plan.visits, choice.exit),
    zone: plan.zone + 1,
    calmUntil: ix.bMergeS + 100,
    divergeS: bEntryS + Math.max(ZONE_M - odoAtB, 400),
  }).road;

  // A': продолжение прямо с конца шоссе, в биоме прямого хода.
  const end = host.pose(plan.endS);
  const next = addHighway({
    start: { x: end.x, z: end.z, heading: end.heading },
    biome: choice.straight,
    visits: visitAfter(plan.visits, choice.straight),
    zone: plan.zone + 1,
    calmUntil: 0,
    divergeS: ZONE_M - (plan.endS - sDiv),
  }).road;

  return {
    ramp,
    b,
    next,
    diverge: new Diverge(host, ramp, sDiv, sDiv + ix.rampGoreS, ix.shape.taper, -sDiv, branch.side, branch.rampLanes),
    merge: new Merge(b, ramp, rampEndS, bEntryS, ix.bMergeS, 1, branch.rampLanes),
    crossing: branch.hasOverpass ? new Crossing(host, sDiv + ix.aCrossS, b, ix.bCrossS) : null,
    onward: new Continue(host, plan.endS, next),
  };
}

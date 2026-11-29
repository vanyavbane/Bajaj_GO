/**
 * Дорога = ось (RoadPath) + сечение + биом.
 * Шоссе и съезд — одна и та же дорога, разное только сечение:
 * у шоссе полосы биома, у съезда одна попутная полоса.
 * Узлы (junction.ts) надевают на шоссе вспомогательные полосы —
 * торможения перед съездом и разгонную после въезда. Ни одна другая
 * система не решает, «чья это кромка»: всё читается из section(s).
 */

import { BIOMES, laneLayoutOf } from '../world/biomes.ts';
import type { LaneLayout } from '../world/biomes.ts';
import { lanesOf } from './lanes.ts';
import type { Lane } from './lanes.ts';
import { smoothstep } from './path.ts';
import type { PathPoint, PathPose, RoadPath } from './path.ts';
import type { AnyJunction, Crossing, Diverge, Merge } from './junction.ts';

export type RoadKind = 'highway' | 'ramp';

/** Полоса дороги в точке. `aux` — вспомогательная полоса узла, не полоса биома. */
export interface RoadLane extends Lane {
  aux: 'decel' | 'accel' | null;
}

/** Сечение дороги в точке. Всё в метрах от оси этой дороги, лево отрицательное. */
export interface Section {
  /** Слева направо, вспомогательные полосы — в конце списка. */
  lanes: RoadLane[];
  /** Кромки асфальта вместе со вспомогательными полосами. */
  left: number;
  right: number;
  /** Кромки основного хода. Между ним и вспомогательной полосой — прерывистая. */
  coreLeft: number;
  coreRight: number;
}

/** Смесь двух биомов в точке: индексы каталога и доля второго. */
export interface BiomeMix {
  from: number;
  to: number;
  t: number;
}

export function dominantBiome(mix: BiomeMix): number {
  return mix.t < 0.5 ? mix.from : mix.to;
}

/**
 * Вспомогательная полоса справа на отрезке [from, to] дороги-хозяина.
 * `center(s)` — смещение оси полосы, `open(s)` — доля ширины (клин растёт из нуля).
 * Между основным ходом и полосой может лежать залитый асфальтом зазор клина.
 */
export interface AuxLane {
  kind: 'decel' | 'accel';
  from: number;
  to: number;
  width: number;
  speed: number;
  center(s: number): number;
  open(s: number): number;
}

export const RAMP_LANE_WIDTH = 4.75;
export const RAMP_SPEED = 60;

/** Зазор клина между основным ходом и полосой торможения, если он уже открылся. */
export function goreOf(sec: Section): { from: number; to: number } | null {
  const aux = sec.lanes.find((lane) => lane.aux === 'decel');
  if (!aux) return null;
  const inner = aux.offset - RAMP_LANE_WIDTH / 2;
  return inner - sec.coreRight > 0.25 ? { from: sec.coreRight, to: inner } : null;
}

/** Отрезок дороги [from, to], метры s. */
export interface Span {
  from: number;
  to: number;
}

export abstract class Road {
  readonly id: string;
  readonly kind: RoadKind;
  readonly path: RoadPath;
  private readonly auxLanes: AuxLane[] = [];
  /** Узлы, в которых участвует дорога. Их сюда кладёт сам узел (Junction.attach). */
  private readonly links: AnyJunction[] = [];

  protected constructor(id: string, kind: RoadKind, path: RoadPath) {
    this.id = id;
    this.kind = kind;
    this.path = path;
  }

  get length(): number {
    return this.path.length;
  }

  /** Сечение без узлов: только то, что дорога несёт сама. */
  protected abstract core(s: number): { lanes: Lane[]; half: number };

  abstract biome(s: number): BiomeMix;

  /* ---------- Узлы ---------- */

  attach(junction: AnyJunction): void {
    if (!this.links.includes(junction)) this.links.push(junction);
  }

  detach(junction: AnyJunction): void {
    const i = this.links.indexOf(junction);
    if (i >= 0) this.links.splice(i, 1);
  }

  get junctions(): readonly AnyJunction[] {
    return this.links;
  }

  /** Отход съезда с этого шоссе, если развязка уже положена. */
  divergeHere(): Diverge | null {
    for (const j of this.links) if (j.kind === 'diverge' && j.host === this) return j;
    return null;
  }

  /** Въезд съезда на эту дорогу (разгонная полоса), если есть. */
  mergeHere(): Merge | null {
    for (const j of this.links) if (j.kind === 'merge' && j.host === this) return j;
    return null;
  }

  /** Пересечения, в которых участвует дорога, сверху или снизу. */
  crossings(): Crossing[] {
    const out: Crossing[] = [];
    for (const j of this.links) if (j.kind === 'crossing') out.push(j);
    return out;
  }

  /** Точка s — на пролёте над другой дорогой (под ней ни откосов, ни насыпи). */
  overpassAt(s: number, margin = 0): Crossing | null {
    for (const j of this.links) if (j.kind === 'crossing' && j.over === this && j.covers(this, s, margin)) return j;
    return null;
  }

  /** Точка s у пересечения с другой дорогой, сверху или снизу. */
  crossingAt(s: number, margin = 0): Crossing | null {
    for (const j of this.links) if (j.kind === 'crossing' && j.covers(this, s, margin)) return j;
    return null;
  }

  /**
   * Отрезок, на котором дорога — сама себе полотно. Шоссе — целиком;
   * съезд переопределяет: до клина он полоса торможения A, после — разгонная полоса B.
   */
  drivable(): Span {
    return { from: 0, to: this.length };
  }

  /** Строка для отладки. */
  describe(): string {
    const links = this.links.map((j) => j.kind).join(', ') || 'без узлов';
    return `${this.id} ${this.kind} ${this.length.toFixed(0)} м · ${links}`;
  }

  /* ---------- Сечение ---------- */

  addAux(aux: AuxLane): void {
    if (!(aux.to > aux.from)) throw new Error(`Дорога ${this.id}: пустая вспомогательная полоса`);
    this.auxLanes.push(aux);
  }

  /** Вес вантового моста в точке: у обычной дороги моста нет. Шоссе моста переопределяет. */
  bridgeWeight(_s: number): number {
    return 0;
  }

  auxAt(s: number): AuxLane | null {
    for (const aux of this.auxLanes) if (s >= aux.from && s <= aux.to) return aux;
    return null;
  }

  /** Вспомогательная полоса, которую отрезок (prevS, s) задевает. */
  private auxCrossing(prevS: number, s: number): AuxLane | null {
    let best: AuxLane | null = null;
    for (const aux of this.auxLanes) {
      if (aux.to <= prevS || aux.from >= s) continue;
      if (!best || aux.from < best.from) best = aux;
    }
    return best;
  }

  /**
   * Доля от левого края полосы сохраняется, пока полоса раскрывается и уходит вбок.
   * Левее кромки хода lat не меняется. В зазоре клина ближняя сторона забирает
   * себе: к ходу — сползание на кромку, к полосе — вход в неё. Скачка нет.
   */
  followLane(prevS: number, s: number, lat: number): number {
    if (!(s > prevS)) return lat;
    const aux = this.auxCrossing(prevS, s);
    if (!aux) return lat;
    const from = Math.max(prevS, aux.from);
    const to = Math.min(s, aux.to);
    if (!(to > from)) return lat;
    const a = this.auxSpan(aux, this.section(from).coreRight, from);
    const b = this.auxSpan(aux, this.section(to).coreRight, to);
    const width = a.right - a.left;
    if (width > 0.2 && lat > a.left && b.right > b.left) {
      return b.left + (lat - a.left) * ((b.right - b.left) / width);
    }
    if (aux.kind !== 'decel' || lat <= a.edge || !(a.left > a.edge + 0.2)) return lat;
    const growth = Math.max(0, (b.left - b.edge) - (a.left - a.edge));
    const mid = (a.edge + a.left) * 0.5;
    if (lat < mid) return Math.max(b.edge, lat - growth);
    const leftOfLane = Math.max(0, a.left - lat - growth);
    return b.left - leftOfLane;
  }

  /** Отрезок уже открытой вспомогательной полосы. `edge` — правая кромка хода, без этой полосы. */
  private auxSpan(aux: AuxLane, edge: number, s: number): { edge: number; left: number; right: number } {
    const open = Math.min(1, Math.max(0, aux.open(s)));
    const inner = aux.center(s) - aux.width * 0.5;
    const outer = inner + aux.width * open;
    const left = Math.max(edge, inner);
    return { edge, left, right: Math.max(left, outer) };
  }

  section(s: number): Section {
    const core = this.core(s);
    const lanes: RoadLane[] = core.lanes.map((lane) => ({ ...lane, aux: null }));
    let right = core.half;
    const aux = this.auxAt(s);
    if (aux) {
      const span = this.auxSpan(aux, core.half, s);
      right = Math.max(right, span.right);
      if (span.right - span.left > 0.05) {
        lanes.push({
          index: lanes.length,
          offset: (span.left + span.right) * 0.5,
          speed: aux.speed,
          direction: 'with',
          side: 'right',
          aux: aux.kind,
        });
      }
    }
    return { lanes, left: -core.half, right, coreLeft: -core.half, coreRight: core.half };
  }

  pose(s: number): PathPose {
    return this.path.pose(s);
  }

  embed(s: number, lat: number): PathPoint {
    return this.path.embed(s, lat);
  }
}

/** Отрезок шоссе со своим биомом. Первый начинается с 0. */
export interface BiomeStretch {
  from: number;
  biome: number;
}

/** Длина смены биома на шоссе, метры. Та же, что ROAD_FADE_M в biome.js. */
export const BIOME_FADE_M = 350;

const LAYOUTS: readonly LaneLayout[] = BIOMES.map(laneLayoutOf);

function layoutOf(biome: number): LaneLayout {
  const layout = LAYOUTS[biome];
  if (!layout) throw new Error(`Нет биома с номером ${biome}`);
  return layout;
}

/** Пролёт вантового моста на шоссе: от и до, метры s этого шоссе. */
export interface BridgeSpan {
  from: number;
  to: number;
}

/** Въезд на мост и съезд с него, метры: вес моста растёт и гаснет на них. */
export const BRIDGE_FADE_M = 50;

/**
 * Шоссе: полосы биома, двустороннее движение.
 * Смена биома идёт BIOME_FADE_M метров: ширина плавно, набор полос — у того, кого больше.
 * Может нести вантовый мост (bridge) — это не узел, а участок самого шоссе над водой.
 */
export class Highway extends Road {
  readonly stretches: readonly BiomeStretch[];
  /** Вантовый мост на этом шоссе, если оно в биоме моста. */
  readonly bridge: BridgeSpan | null;

  constructor(id: string, path: RoadPath, stretches: readonly BiomeStretch[], bridge: BridgeSpan | null = null) {
    super(id, 'highway', path);
    if (stretches.length === 0 || stretches[0]?.from !== 0) {
      throw new Error(`Шоссе ${id}: первый отрезок биома начинается с 0`);
    }
    this.stretches = stretches;
    this.bridge = bridge;
  }

  /** 0 на берегу, 1 на пролёте, между ними — въезд и съезд. */
  override bridgeWeight(s: number): number {
    const b = this.bridge;
    if (!b) return 0;
    if (s <= b.from - BRIDGE_FADE_M || s >= b.to + BRIDGE_FADE_M) return 0;
    if (s < b.from) return (s - (b.from - BRIDGE_FADE_M)) / BRIDGE_FADE_M;
    if (s > b.to) return (b.to + BRIDGE_FADE_M - s) / BRIDGE_FADE_M;
    return 1;
  }

  biome(s: number): BiomeMix {
    let i = 0;
    while (i + 1 < this.stretches.length && (this.stretches[i + 1]?.from ?? Infinity) <= s) i++;
    const cur = this.stretches[i] as BiomeStretch;
    const prev = this.stretches[i - 1];
    if (!prev) return { from: cur.biome, to: cur.biome, t: 1 };
    const t = smoothstep((s - cur.from) / BIOME_FADE_M);
    return { from: prev.biome, to: cur.biome, t };
  }

  protected core(s: number): { lanes: Lane[]; half: number } {
    const mix = this.biome(s);
    const a = layoutOf(mix.from);
    const b = layoutOf(mix.to);
    const width = a.width + (b.width - a.width) * mix.t;
    const main = layoutOf(dominantBiome(mix));
    // Полосы ведущего биома растянуты на текущую ширину, чтобы не вылезать за кромку.
    const scale = width / main.width;
    const lanes = lanesOf({
      offsets: main.offsets.map((offset) => offset * scale),
      speeds: main.speeds,
      oncomingCount: main.oncomingCount,
      way: 'two-way',
    });
    return { lanes, half: width * 0.5 };
  }
}

/** Съезд: одна попутная полоса. Биом — смесь шоссе, которые он соединяет. */
export class Ramp extends Road {
  private readonly blend: (s: number) => BiomeMix;

  constructor(id: string, path: RoadPath, blend: (s: number) => BiomeMix) {
    super(id, 'ramp', path);
    this.blend = blend;
  }

  biome(s: number): BiomeMix {
    return this.blend(s);
  }

  /** От носа клина до начала разгонной полосы: остальное рисует и везёт шоссе. */
  override drivable(): Span {
    const diverge = this.junctions.find((j) => j.kind === 'diverge' && j.ramp === this) as Diverge | undefined;
    const merge = this.junctions.find((j) => j.kind === 'merge' && j.ramp === this) as Merge | undefined;
    return { from: diverge ? diverge.rampFrom : 0, to: merge ? merge.rampEnd : this.length };
  }

  protected core(): { lanes: Lane[]; half: number } {
    const lanes = lanesOf({ offsets: [0], speeds: [RAMP_SPEED], oncomingCount: 0, way: 'one-way' });
    return { lanes, half: RAMP_LANE_WIDTH * 0.5 };
  }
}

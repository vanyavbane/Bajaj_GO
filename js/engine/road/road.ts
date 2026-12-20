/**
 * Дорога = ось (RoadPath) + сечение + биом.
 * Шоссе и съезд — одна и та же дорога, разное только сечение:
 * у шоссе полосы биома, у съезда одна попутная полоса.
 * Узлы (rampLink.ts) надевают на шоссе вспомогательные полосы (auxLanes.ts) —
 * торможения перед съездом и разгонную после въезда. Ни одна другая
 * система не решает, «чья это кромка»: всё читается из section(s).
 * Дорога знает свои узлы и отвечает о себе: divergeHere, overpassAt, drivable.
 */

import { BIOMES, laneLayoutOf } from '../world/biomes.ts';
import type { LaneLayout } from '../world/biomes.ts';
import type { Lane, LaneDirection } from './lanes.ts';
import { smoothstep } from './path.ts';
import type { PathPoint, PathPose, RoadPath } from './path.ts';
import { AuxLanes, RAMP_LANE_WIDTH, RAMP_SPEED } from './auxLanes.ts';
import type { AuxLane } from './auxLanes.ts';
import type { AnyJunction, Crossing } from './junction.ts';
import type { Diverge, Merge } from './rampLink.ts';

export type RoadKind = 'highway' | 'ramp';

/** Полоса дороги в точке. `aux` — вспомогательная полоса узла, не полоса биома. */
export interface RoadLane extends Lane {
  aux: 'decel' | 'accel' | null;
}

/**
 * Полоса основного хода в точке со своими кромками, в том числе ещё узкая:
 * на смене биома новая полоса раскрывается от кромки, лишняя сходит на нет.
 * `rank` — номер от оси дороги внутри своего направления, 0 — у оси.
 */
interface Strip {
  left: number;
  right: number;
  direction: LaneDirection;
  rank: number;
  speed: number;
}

/** Полоса хода уже, чем столько метров, — ещё не полоса: по ней не едут, но разметка её видит. */
export const LANE_MIN_M = 3;

/** Готовые однородные сечения по ключу (plainKey): одно на биом и одно на съезд. */
const PLAIN_SECTIONS = new Map<string, Section>();

function freezeSection(sec: Section): Section {
  for (const lane of sec.lanes) Object.freeze(lane);
  for (const strip of sec.strips) Object.freeze(strip);
  Object.freeze(sec.lanes);
  Object.freeze(sec.strips);
  return Object.freeze(sec);
}

/** Сечение дороги в точке. Всё в метрах от оси этой дороги, лево отрицательное. */
export interface Section {
  /** Слева направо, вспомогательные полосы — в конце списка. Только полосы шире LANE_MIN_M. */
  lanes: RoadLane[];
  /** Все полосы основного хода слева направо, и раскрывающиеся тоже. Из них считается разметка. */
  strips: Strip[];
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

/** Отрезок дороги [from, to], метры s. */
export interface Span {
  from: number;
  to: number;
}

/** Сечение основного хода: полосы и кромки, без вспомогательных полос узлов. */
export interface CoreSection {
  strips: Strip[];
  left: number;
  right: number;
}

export abstract class Road {
  readonly id: string;
  readonly kind: RoadKind;
  readonly path: RoadPath;
  private readonly aux = new AuxLanes();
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
  protected abstract core(s: number): CoreSection;

  /**
   * Ключ однородного сечения в точке: на всём участке с этим ключом сечение без
   * узлов одно и то же (шоссе вне смены биома, съезд). null — сечение меняется.
   * По ключу section() отдаёт один готовый замороженный объект, без сборки.
   */
  protected plainKey(_s: number): string | null {
    return null;
  }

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

  /** Отрезок дороги, который рисуется полотном. Для обычного шоссе равен drivable(). */
  visualSpan(): Span {
    return this.drivable();
  }

  /** Строка для отладки. */
  describe(): string {
    const links = this.links.map((j) => j.kind).join(', ') || 'без узлов';
    return `${this.id} ${this.kind} ${this.length.toFixed(0)} м · ${links}`;
  }

  /* ---------- Сечение ---------- */

  addAux(aux: AuxLane): void {
    this.aux.add(aux, this.id);
  }

  /** Вес вантового моста в точке: у обычной дороги моста нет. Шоссе моста переопределяет. */
  bridgeWeight(_s: number): number {
    return 0;
  }

  auxAt(s: number): AuxLane | null {
    return this.aux.at(s);
  }

  /** lat после шага prevS → s: полоса торможения уводит стоящего в ней вбок (auxLanes.ts). */
  followLane(prevS: number, s: number, lat: number): number {
    return this.aux.follow(prevS, s, lat, (at, side) => {
      const sec = this.section(at);
      return side === -1 ? sec.coreLeft : sec.coreRight;
    });
  }

  /**
   * Сечение в точке. Объект и всё внутри только для чтения: на однородных
   * участках (а это почти вся дорога) он общий для всех дорог с тем же сечением
   * и заморожен. Около 200 вызовов за кадр больше не собирают массивы заново.
   */
  section(s: number): Section {
    const aux = this.aux.at(s);
    if (!aux) {
      const key = this.plainKey(s);
      if (key != null) {
        let sec = PLAIN_SECTIONS.get(key);
        if (!sec) PLAIN_SECTIONS.set(key, (sec = freezeSection(this.build(s, null))));
        return sec;
      }
    }
    return this.build(s, aux);
  }

  private build(s: number, aux: AuxLane | null): Section {
    const core = this.core(s);
    const lanes: RoadLane[] = [];
    for (const strip of core.strips) {
      if (strip.right - strip.left < LANE_MIN_M) continue;
      const offset = (strip.left + strip.right) * 0.5;
      lanes.push({
        index: lanes.length,
        offset,
        speed: strip.speed,
        direction: strip.direction,
        side: offset < 0 ? 'left' : 'right',
        aux: null,
      });
    }
    let left = core.left;
    let right = core.right;
    if (aux) {
      const edge = aux.side === -1 ? core.left : core.right;
      const span = AuxLanes.span(aux, edge, s);
      if (aux.side === -1) left = Math.min(left, span.left);
      else right = Math.max(right, span.right);
      const spanW = span.right - span.left;
      if (spanW > 0.05) {
        const count = Math.max(1, aux.lanes);
        const step = spanW / count;
        for (let k = 0; k < count; k++) {
          lanes.push({
            index: lanes.length,
            offset: span.left + step * (k + 0.5),
            speed: aux.speed,
            direction: 'with',
            side: aux.side === -1 ? 'left' : 'right',
            aux: aux.kind,
          });
        }
      }
    }
    return { lanes, strips: core.strips, left, right, coreLeft: core.left, coreRight: core.right };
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
const BRIDGE_FADE_M = 50;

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

  /** Вне смены биома сечение шоссе зависит только от биома. */
  protected override plainKey(s: number): string | null {
    const mix = this.biome(s);
    if (mix.t >= 1) return `h${mix.to}`;
    if (mix.t <= 0) return `h${mix.from}`;
    return null;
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

  /**
   * Полосы на смене биома не прыгают: k-я полоса от оси каждого направления
   * меняет ширину от старой к новой, недостающая растёт из нуля у кромки,
   * лишняя сходит на нет. Ось между направлениями сдвигается так же плавно.
   * Скорость полосы — у того биома, которого больше.
   */
  protected core(s: number): CoreSection {
    const mix = this.biome(s);
    const a = layoutOf(mix.from);
    const b = layoutOf(mix.to);
    const t = mix.t;
    const main = t < 0.5 ? a : b;
    const axis = axisOf(a) + (axisOf(b) - axisOf(a)) * t;
    const strips: Strip[] = [];
    const lay = (direction: LaneDirection, sign: -1 | 1): number => {
      const ranks = Math.max(countOf(a, direction), countOf(b, direction));
      let at = axis;
      for (let rank = 0; rank < ranks; rank++) {
        const width = widthAt(a, b, direction, rank, t);
        if (width <= 1e-6) continue;
        const next = at + sign * width;
        strips.push({
          left: Math.min(at, next),
          right: Math.max(at, next),
          direction,
          rank,
          speed: speedOf(main, direction, rank) ?? speedOf(t < 0.5 ? b : a, direction, rank) ?? 0,
        });
        at = next;
      }
      return at;
    };
    const left = lay('against', -1);
    const right = lay('with', 1);
    strips.sort((p, q) => p.left - q.left);
    return { strips, left, right };
  }
}

/** Граница встречного и попутного хода в раскладке биома. */
function axisOf(layout: LaneLayout): number {
  return -layout.width * 0.5 + layout.oncomingCount * layout.laneWidth;
}

function countOf(layout: LaneLayout, direction: LaneDirection): number {
  return direction === 'against' ? layout.oncomingCount : layout.count - layout.oncomingCount;
}

function widthOf(layout: LaneLayout, direction: LaneDirection, rank: number): number {
  return rank < countOf(layout, direction) ? layout.laneWidth : 0;
}

/**
 * Ширина k-й от оси полосы на смене биома a → b при доле t.
 * Общие полосы меняют ширину на всём переходе. Новые раскрываются по одной,
 * каждая в своём куске перехода, начиная с ближней к оси, — так новая полоса
 * всегда растёт у кромки. Лишние сходят на нет по одной, начиная с крайней.
 */
function widthAt(a: LaneLayout, b: LaneLayout, direction: LaneDirection, rank: number, t: number): number {
  const na = countOf(a, direction);
  const nb = countOf(b, direction);
  const wa = widthOf(a, direction, rank);
  const wb = widthOf(b, direction, rank);
  if (rank < Math.min(na, nb)) return wa + (wb - wa) * t;
  const changing = Math.abs(nb - na);
  const step = nb > na ? rank - na : Math.max(na, nb) - 1 - rank;
  const local = smoothstep(t * changing - step);
  return nb > na ? wb * local : wa * (1 - local);
}

/** Скорость k-й от оси полосы направления, если она в раскладке есть. */
function speedOf(layout: LaneLayout, direction: LaneDirection, rank: number): number | null {
  if (rank >= countOf(layout, direction)) return null;
  const index = direction === 'against' ? layout.oncomingCount - 1 - rank : layout.oncomingCount + rank;
  return layout.speeds[index] ?? 0;
}

/** Съезд или ветка Y-развилки (1 или более попутных полос). Биом — смесь соединяемых шоссе. */
export class Ramp extends Road {
  private readonly blend: (s: number) => BiomeMix;
  readonly lanes: number;

  constructor(id: string, path: RoadPath, blend: (s: number) => BiomeMix, lanes = 1) {
    super(id, 'ramp', path);
    this.blend = blend;
    this.lanes = Math.max(1, lanes);
  }

  biome(s: number): BiomeMix {
    return this.blend(s);
  }

  /** Узлы, где этот съезд отходит от шоссе и вливается в другое. */
  private rampEnds(): { diverge: Diverge | undefined; merge: Merge | undefined } {
    let diverge: Diverge | undefined;
    let merge: Merge | undefined;
    for (const j of this.junctions) {
      if (j.kind === 'diverge' && j.ramp === this) diverge = j;
      else if (j.kind === 'merge' && j.ramp === this) merge = j;
    }
    return { diverge, merge };
  }

  /** От носа клина до начала разгонной полосы: остальное рисует и везёт шоссе. */
  override drivable(): Span {
    const { diverge, merge } = this.rampEnds();
    return { from: diverge ? diverge.rampFrom : 0, to: merge ? merge.rampEnd : this.length };
  }

  /** Визуальный отрезок съезда: начинается с точной проекции угла среза клина (rampSeamFrom). */
  override visualSpan(): Span {
    const { diverge, merge } = this.rampEnds();
    return { from: diverge ? diverge.rampSeamFrom : 0, to: merge ? merge.rampEnd : this.length };
  }

  protected override plainKey(): string {
    return `ramp:${this.lanes}`;
  }

  protected core(): CoreSection {
    const half = (this.lanes * RAMP_LANE_WIDTH) * 0.5;
    const strips: Strip[] = [];
    for (let i = 0; i < this.lanes; i++) {
      const left = -half + i * RAMP_LANE_WIDTH;
      strips.push({ left, right: left + RAMP_LANE_WIDTH, direction: 'with', rank: i, speed: RAMP_SPEED });
    }
    return { strips, left: -half, right: half };
  }
}

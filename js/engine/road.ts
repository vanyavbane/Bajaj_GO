/**
 * Дорога = ось (RoadPath) + сечение + биом.
 * Шоссе и съезд — одна и та же дорога, разное только сечение:
 * у шоссе полосы биома, у съезда одна попутная полоса.
 * Узлы (junction.ts) надевают на шоссе вспомогательные полосы —
 * торможения перед съездом и разгонную после въезда. Ни одна другая
 * система не решает, «чья это кромка»: всё читается из section(s).
 */

import { BIOMES, laneLayoutOf } from './biomes.ts';
import type { LaneLayout } from './biomes.ts';
import { lanesOf } from './lanes.ts';
import type { Lane } from './lanes.ts';
import { smoothstep } from './path.ts';
import type { PathPoint, PathPose, RoadPath } from './path.ts';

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

export abstract class Road {
  readonly id: string;
  readonly kind: RoadKind;
  readonly path: RoadPath;
  private readonly auxLanes: AuxLane[] = [];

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

  section(s: number): Section {
    const core = this.core(s);
    const lanes: RoadLane[] = core.lanes.map((lane) => ({ ...lane, aux: null }));
    let right = core.half;
    const aux = this.auxAt(s);
    if (aux) {
      const open = Math.min(1, Math.max(0, aux.open(s)));
      const center = aux.center(s);
      // Внешняя кромка — край раскрытой части полосы; внутренняя прилегает к ходу, зазор залит.
      right = Math.max(right, center - aux.width * 0.5 + aux.width * open);
      if (open > 0) {
        lanes.push({
          index: lanes.length,
          offset: center,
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

/**
 * Шоссе: полосы биома, двустороннее движение.
 * Смена биома идёт BIOME_FADE_M метров: ширина плавно, набор полос — у того, кого больше.
 */
/** Пролёт вантового моста на шоссе: от и до, метры s этого шоссе. */
export interface BridgeSpan {
  from: number;
  to: number;
}

/** Въезд на мост и съезд с него, метры: вес моста растёт и гаснет на них. */
export const BRIDGE_FADE_M = 50;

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

  protected core(): { lanes: Lane[]; half: number } {
    const lanes = lanesOf({ offsets: [0], speeds: [RAMP_SPEED], oncomingCount: 0, way: 'one-way' });
    return { lanes, half: RAMP_LANE_WIDTH * 0.5 };
  }
}

/**
 * Развязка: шоссе A, съезд R и шоссе B. Одна укладка на все типы.
 *
 *   вправо (90°, 45°, Y 35°)            влево (45°)
 *
 *            A    ↗ B                    ↖ B      A
 *            ║  ↗╱  R                      ╲╲R    ║
 *       мост ║ ╱ ╱                      ⤴    ╲════╬═╗ мост
 *          ╱ ║  ╱                       ╱         ║ ║ R
 *    B →  ╱  ║╱ ← клин                 B  клин →  ║╱
 *            A                                    A
 *
 * Правила одни для всех:
 *   - съезд отходит справа. Дорога двусторонняя: слева от попутных встречка, и съезд
 *     влево — это эстакада, а не полоса через встречных;
 *   - R кончается разгонной полосой справа от B, B — настоящее шоссе с обеих сторон;
 *   - мост не объявляют, его находят: чья ось легла поперёк A, с тем и пересечение.
 *     B проходит под A, съезд — над A. На развязку ровно один мост.
 *
 * Тип развязки — строка таблицы EXITS: угол, полосы, длины. Своего кода у типа нет.
 * Здесь только геометрия. Полосы, биомы и трафик надеваются в road.ts.
 */

import { RAMP_LANE_WIDTH } from './auxLanes.ts';
import { Path, bend, sidestep, smoothstep, straight } from './path.ts';
import type { PathPiece, PathStart } from './path.ts';

export type ExitKind = 'right-90' | 'y-fork' | 'right-45' | 'left-45';

export interface ExitSpec {
  readonly kind: ExitKind;
  /** Поворот от курса A к курсу B, рад: плюс — вправо. */
  readonly turn: number;
  /** Число полос съезда. */
  readonly lanes: number;
  /** Клин: полоса торможения растёт из нуля у кромки A. */
  readonly taper: number;
  /** Полоса торможения на всю ширину. */
  readonly decel: number;
  /** Отвод: R уходит вправо от кромки A на `peelShift` метров. */
  readonly peel: number;
  readonly peelShift: number;
  /** Зазор между кромками A и R, с которого начинается трава клина. До него — асфальт с разметкой. */
  readonly goreGap: number;
  /** Прямая после отвода. */
  readonly run: number;
  /** Длина поворота. Наименьший радиус ≈ length / (1.5 · turn). */
  readonly bend: number;
  /** Прямая после поворота, до разгонной полосы. */
  readonly out: number;
  /** Разгонная полоса вдоль кромки B. */
  readonly accel: number;
  /** Перестроение с разгонной в крайнюю правую полосу B. */
  readonly merge: number;
  /** B до начала разгонной полосы, от дальнего конца: откуда шоссе приходит. */
  readonly lead: readonly PathPiece[];
}

const DEG = Math.PI / 180;
/** B подходит прямо и проходит под A: за мостом остаётся ещё полкилометра. */
const RIGHT_45 = {
  lanes: 1,
  taper: 60,
  decel: 80,
  peel: 140,
  peelShift: 14,
  goreGap: 3.8,
  run: 25,
  bend: 220,
  out: 30,
  accel: 130,
  merge: 70,
};

export const EXITS: Readonly<Record<ExitKind, ExitSpec>> = {
  'right-90': {
    kind: 'right-90',
    turn: 90 * DEG,
    lanes: 1,
    taper: 60,
    decel: 90,
    peel: 140,
    peelShift: 14,
    goreGap: 3.5,
    run: 30,
    bend: 320,
    out: 40,
    accel: 150,
    merge: 80,
    lead: [straight(760)],
  },
  'y-fork': {
    ...RIGHT_45,
    kind: 'y-fork',
    turn: 35 * DEG,
    lanes: 2,
    taper: 70,
    peel: 150,
    peelShift: 18,
    goreGap: 4.5,
    bend: 210,
    accel: 120,
    lead: [straight(800)],
  },
  'right-45': { ...RIGHT_45, kind: 'right-45', turn: 45 * DEG, lead: [straight(760)] },
  'left-45': {
    ...RIGHT_45,
    kind: 'left-45',
    turn: -45 * DEG,
    // Эстакада: подъём, пролёт над A и спуск до разгонной полосы.
    run: 40,
    bend: 280,
    out: 90,
    // B приходит издалека слева, у A поворачивает и уходит обратно влево: A оно не задевает.
    lead: [straight(420), bend(-90 * DEG, 320)],
  },
};

/** Тип развязки по номеру зоны: цикл начинается с классической развязки 90°. */
const ZONE_CYCLE: readonly ExitKind[] = ['right-90', 'y-fork', 'right-45', 'left-45'];

export function exitForZone(zone: number): ExitSpec {
  const n = ZONE_CYCLE.length;
  return EXITS[ZONE_CYCLE[((zone % n) + n) % n] as ExitKind];
}

/** Высота проезжей части моста над нижней дорогой, метры. */
const RISE_M = 7.5;
/** A свободно от съезда-эстакады через столько метров после пролёта. */
const CLEAR_AFTER_SPAN_M = 60;

export interface InterchangeInput {
  spec: ExitSpec;
  /** Поза A в начале клина. Отсюда A прямое. */
  origin: PathStart;
  /** Правая кромка асфальта A от её оси. */
  aRight: number;
  /** Правая кромка асфальта B и ось его крайней правой попутной полосы. */
  bRight: number;
  bRightLane: number;
}

export interface Interchange {
  readonly spec: ExitSpec;
  readonly ramp: Path;
  /** Поза B в начале подхода `spec.lead`. */
  readonly bStart: PathStart;
  /** Нос клина: кончается асфальт между A и R. s на A от начала клина; на R — то же число. */
  readonly goreS: number;
  /** Дальше развязка A не занимает, s на A от начала клина. */
  readonly clearS: number;
  /** На R: начало разгонной полосы и её конец. */
  readonly accelS: number;
  readonly mergeS: number;
  /** На B: начало разгонной полосы и точка, где R уже стал правой полосой. */
  readonly bAccelS: number;
  readonly bMergeS: number;
  /** Мост: кто над кем и где, s на A от начала клина и s второй дороги. */
  readonly bridge: { readonly over: 'host' | 'ramp'; readonly hostS: number; readonly otherS: number };
  /** Высота A, s от начала клина. */
  hostY(s: number): number;
}

/** t, при котором smoothstep(t) = v. */
function inverseSmoothstep(v: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) * 0.5;
    if (smoothstep(mid) < v) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

/** Горб моста: косинус без излома, подъём `up` метров до вершины, спуск `down` после. */
export function hump(d: number, up: number, down: number, rise = RISE_M): number {
  const half = d < 0 ? up : down;
  return Math.abs(d) >= half ? 0 : rise * 0.5 * (1 + Math.cos((Math.PI * d) / half));
}

/** Где ось `path` пересекает прямую A от `origin` вперёд: s на обеих. null — не пересекает. */
function crossingOf(path: Path, origin: PathStart): { hostS: number; otherS: number } | null {
  const fx = Math.sin(origin.heading);
  const fz = -Math.cos(origin.heading);
  const at = (s: number): { lat: number; along: number } => {
    const p = path.pose(s);
    const dx = p.x - origin.x;
    const dz = p.z - origin.z;
    return { lat: dz * fx - dx * fz, along: dx * fx + dz * fz };
  };
  let prev = at(0);
  for (let s = 1; s <= path.length; s++) {
    const cur = at(s);
    if (cur.lat * prev.lat <= 0 && cur.lat !== prev.lat) {
      const t = prev.lat / (prev.lat - cur.lat);
      return { hostS: prev.along + (cur.along - prev.along) * t, otherS: s - 1 + t };
    }
    prev = cur;
  }
  return null;
}

/** Старт пути из `pieces`, который кончается в позе `end`. */
function startFor(pieces: readonly PathPiece[], end: PathStart): PathStart {
  const heading = pieces.reduce((h, piece) => h - piece.turn(1), end.heading);
  const free = Path.build({ x: 0, z: 0, heading }, pieces);
  const last = free.pose(free.length);
  return { x: end.x - last.x, z: end.z - last.z, heading };
}

export function layInterchange({ spec, origin, aRight, bRight, bRightLane }: InterchangeInput): Interchange {
  const half = spec.lanes * RAMP_LANE_WIDTH * 0.5;
  const peelS = spec.taper + spec.decel;
  const goreS = peelS + spec.peel * inverseSmoothstep(spec.goreGap / spec.peelShift);
  const accelS = peelS + spec.peel + spec.run + spec.bend + spec.out;
  const mergeS = accelS + spec.accel;

  // R: полоса торможения вдоль A, отвод, поворот, разгонная вдоль B и слияние в его правую полосу.
  const startLat = aRight + half;
  const accelLat = bRight + half;
  const start: PathStart = {
    x: origin.x + Math.cos(origin.heading) * startLat,
    z: origin.z + Math.sin(origin.heading) * startLat,
    heading: origin.heading,
  };
  const pieces = [
    straight(peelS),
    sidestep(spec.peelShift, spec.peel),
    straight(spec.run),
    bend(spec.turn, spec.bend),
    straight(spec.out + spec.accel),
    sidestep(bRightLane - accelLat, spec.merge),
  ];
  const flat = Path.build(start, pieces);

  // B лежит слева от разгонной полосы и приходит туда по своему подходу.
  const joint = flat.pose(accelS);
  const bStart = startFor(spec.lead, {
    x: joint.x - joint.rx * accelLat,
    z: joint.z - joint.rz * accelLat,
    heading: joint.heading,
  });
  const lead = Path.build(bStart, spec.lead);

  const under = crossingOf(lead, origin);
  const above = crossingOf(flat, origin);
  if (!under === !above) throw new Error(`Развязка ${spec.kind}: A пересекает не ровно одна дорога`);
  const common = {
    spec,
    bStart,
    goreS,
    accelS,
    mergeS,
    bAccelS: lead.length,
    bMergeS: lead.length + spec.accel + spec.merge,
  };
  if (under) {
    // A поднимается сразу за клином, поэтому R остаётся на земле.
    const climb = under.hostS - goreS;
    return {
      ...common,
      ramp: flat,
      clearS: under.hostS + climb,
      bridge: { over: 'host', ...under },
      hostY: (s) => hump(s - under.hostS, climb, climb),
    };
  }
  const { hostS, otherS } = above!;
  return {
    ...common,
    ramp: Path.build(start, pieces, (s) => hump(s - otherS, otherS - goreS, accelS - otherS)),
    clearS: hostS + CLEAR_AFTER_SPAN_M,
    bridge: { over: 'ramp', hostS, otherS },
    hostY: () => 0,
  };
}

/** Доля пройденного съезда для смеси биомов A → B: 0 у клина, 1 у слияния. */
export function rampBlend(ix: Interchange, rampS: number): number {
  return smoothstep((rampS - ix.goreS) / (ix.mergeS - ix.goreS));
}

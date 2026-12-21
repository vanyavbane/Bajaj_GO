/**
 * Путь дороги в мире.
 * Ломаная с параметром длины дуги: s — метры вдоль пути, не координата Z.
 * Любая дорога — шоссе, съезд, перпендикулярная трасса — это Path.
 * Путь растёт вперёд (append) и укорачивается с концов (trim): s точки при этом не меняется.
 * Отличается только сечение, которое на него надето (road.ts).
 *
 * Курс θ: 0 — вдоль −Z, плюс — поворот вправо.
 * Вперёд f = (sin θ, −cos θ), вправо r = (cos θ, sin θ).
 * Смещение lat вправо положительное, как у полос.
 */

export interface PathStart {
  x: number;
  z: number;
  /** Курс в радианах, 0 — вдоль −Z. */
  heading: number;
}

export interface PathPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  /** 1/м, плюс — поворот вправо. */
  curvature: number;
}

export interface PathPoint {
  x: number;
  y: number;
  z: number;
}

export interface PathHit {
  s: number;
  lat: number;
  /** Расстояние от оси в плане, метры. */
  dist: number;
}

/** Ячейка сетки пути, метры. Вопрос «рядом ли дорога» смотрит только соседние ячейки. */
const GRID_CELL = 32;

/**
 * Кусок пути. `turn(t)` — насколько курс уже повернул от начала куска, t от 0 до 1.
 * Куски склеиваются по курсу, поэтому стык без излома, если turn(0) = 0.
 */
export interface PathPiece {
  length: number;
  turn: (t: number) => number;
}

/** Шаг выборки, метры. Мельче не нужно: изгибы дорог от 90 м радиуса. */
export const PATH_STEP = 1;

/** Ответ Path.toSegment: место на оси и квадрат расстояния. */
const segment = { s: 0, d2: 0 };

export function smoothstep(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

function smoothstepDeriv(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return 6 * u * (1 - u);
}

/** Прямая. */
export function straight(length: number): PathPiece {
  return { length, turn: () => 0 };
}

/**
 * Поворот на угол со стартом и финишем без рывка руля.
 * Кривизна растёт от нуля и спадает к нулю: κ = angle · 6t(1−t) / length.
 */
export function bend(angle: number, length: number): PathPiece {
  return { length, turn: (t) => angle * smoothstep(t) };
}

/**
 * Перестроение вбок на `shift` метров, курс в конце тот же, что в начале.
 * Плюс — вправо. Длина по дуге чуть больше `length` вдоль хода, на пологом сдвиге это сантиметры.
 */
export function sidestep(shift: number, length: number): PathPiece {
  return { length, turn: (t) => Math.atan((shift / length) * smoothstepDeriv(t)) };
}

function lerpAt(arr: Float64Array, f: number): number {
  const last = arr.length - 1;
  const g = Math.min(last, Math.max(0, f));
  const i = Math.min(last - 1, Math.floor(g));
  if (i < 0) return arr[0] ?? 0;
  const t = g - i;
  return (arr[i] ?? 0) * (1 - t) + (arr[i + 1] ?? 0) * t;
}

/** Кривизна в точках по курсу соседних. */
function curvatures(hs: Float64Array): Float64Array {
  const last = hs.length - 1;
  return hs.map((_, i) => {
    const lo = Math.max(0, i - 1);
    const hi = Math.min(last, i + 1);
    return headingDelta(hs[lo] ?? 0, hs[hi] ?? 0) / ((hi - lo) * PATH_STEP);
  });
}

/** Точки `a`, за ними точки `b` без первой: она совпадает с последней точкой `a`. */
function joined(a: Float64Array, b: Float64Array): Float64Array {
  const out = new Float64Array(a.length + b.length - 1);
  out.set(a);
  out.set(b.subarray(1), a.length);
  return out;
}

export class Path {
  /** Метка s первой точки. Не ноль, когда у пути обрезали начало. */
  from = 0;
  private xs: Float64Array;
  private zs: Float64Array;
  private ys: Float64Array;
  private hs: Float64Array;
  private ks: Float64Array;
  /** Сетка: ячейка → индексы точек пути в ней. Строится при первом nearest(). */
  private grid: Map<number, number[]> | null = null;

  private constructor(xs: Float64Array, zs: Float64Array, ys: Float64Array, hs: Float64Array) {
    const count = xs.length;
    if (count < 2) throw new Error('Path: нужно хотя бы две точки');
    this.xs = xs;
    this.zs = zs;
    this.ys = ys;
    this.hs = hs;
    this.ks = curvatures(hs);
  }

  /** Метка s последней точки. */
  get to(): number {
    return this.from + (this.xs.length - 1) * PATH_STEP;
  }

  /** Продолжает путь другим: его первая точка — конец этого. */
  append(next: Path): void {
    const at = this.xs.length - 1;
    const gap = Math.hypot((next.xs[0] ?? 0) - (this.xs[at] ?? 0), (next.zs[0] ?? 0) - (this.zs[at] ?? 0));
    if (gap > 1e-6) throw new Error(`Path: продолжение начинается в ${gap.toFixed(3)} м от конца`);
    // Курс продолжается без скачка на оборот: его интерполируют линейно.
    const end = this.hs[at] ?? 0;
    const turns = end + headingDelta(end, next.hs[0] ?? 0) - (next.hs[0] ?? 0);
    this.xs = joined(this.xs, next.xs);
    this.zs = joined(this.zs, next.zs);
    this.ys = joined(this.ys, next.ys);
    this.hs = joined(
      this.hs,
      next.hs.map((h) => h + turns)
    );
    this.ks = curvatures(this.hs);
    this.grid = null;
  }

  /** Оставляет от пути отрезок [from, to]. Метки s точек прежние. */
  trim(from: number, to: number): void {
    const i0 = Math.max(0, Math.floor((from - this.from) / PATH_STEP));
    const i1 = Math.min(this.xs.length, Math.ceil((to - this.from) / PATH_STEP) + 1);
    if (i1 - i0 < 2) throw new Error('Path: от пути ничего не осталось');
    this.xs = this.xs.slice(i0, i1);
    this.zs = this.zs.slice(i0, i1);
    this.ys = this.ys.slice(i0, i1);
    this.hs = this.hs.slice(i0, i1);
    this.ks = this.ks.slice(i0, i1);
    this.from += i0 * PATH_STEP;
    this.grid = null;
  }

  /** Собирает путь из кусков. Высота — функция длины дуги этого пути. */
  static build(start: PathStart, pieces: readonly PathPiece[], y: (s: number) => number = () => 0): Path {
    const headings: number[] = [start.heading];
    let base = start.heading;
    for (const piece of pieces) {
      if (!(piece.length > 0)) throw new Error('Path: длина куска должна быть больше нуля');
      const n = Math.max(1, Math.round(piece.length / PATH_STEP));
      for (let i = 1; i <= n; i++) headings.push(base + piece.turn(i / n));
      base += piece.turn(1);
    }
    const count = headings.length;
    const xs = new Float64Array(count);
    const zs = new Float64Array(count);
    const ys = new Float64Array(count);
    const hs = new Float64Array(count);
    xs[0] = start.x;
    zs[0] = start.z;
    for (let i = 0; i < count; i++) {
      hs[i] = headings[i] ?? 0;
      ys[i] = y(i * PATH_STEP);
    }
    for (let i = 1; i < count; i++) {
      // Средний курс шага: точка не уползает вбок на повороте.
      const mid = ((hs[i - 1] ?? 0) + (hs[i] ?? 0)) * 0.5;
      xs[i] = (xs[i - 1] ?? 0) + Math.sin(mid) * PATH_STEP;
      zs[i] = (zs[i - 1] ?? 0) - Math.cos(mid) * PATH_STEP;
    }
    return new Path(xs, zs, ys, hs);
  }

  /**
   * Путь через точки в мире. Точки переразбиваются по длине дуги с шагом PATH_STEP,
   * поэтому s остаётся метрами вдоль дороги, даже если точки стояли неравномерно.
   */
  static fromPoints(points: readonly PathPoint[]): Path {
    if (points.length < 2) throw new Error('Path: нужно хотя бы две точки');
    const cum = [0];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1] as PathPoint;
      const b = points[i] as PathPoint;
      cum.push((cum[i - 1] ?? 0) + Math.hypot(b.x - a.x, b.z - a.z));
    }
    const total = cum[cum.length - 1] ?? 0;
    const count = Math.max(2, Math.floor(total / PATH_STEP) + 1);
    const xs = new Float64Array(count);
    const zs = new Float64Array(count);
    const ys = new Float64Array(count);
    let seg = 1;
    for (let i = 0; i < count; i++) {
      const s = Math.min(total, i * PATH_STEP);
      while (seg < points.length - 1 && (cum[seg] ?? 0) < s) seg++;
      const s0 = cum[seg - 1] ?? 0;
      const s1 = cum[seg] ?? 0;
      const t = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
      const a = points[seg - 1] as PathPoint;
      const b = points[seg] as PathPoint;
      xs[i] = a.x + (b.x - a.x) * t;
      zs[i] = a.z + (b.z - a.z) * t;
      ys[i] = a.y + (b.y - a.y) * t;
    }
    const hs = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const lo = Math.max(0, i - 1);
      const hi = Math.min(count - 1, i + 1);
      hs[i] = Math.atan2((xs[hi] ?? 0) - (xs[lo] ?? 0), -((zs[hi] ?? 0) - (zs[lo] ?? 0)));
    }
    // Курс без скачков через ±π: дальше его интерполируют линейно.
    for (let i = 1; i < count; i++) hs[i] = (hs[i - 1] ?? 0) + headingDelta(hs[i - 1] ?? 0, hs[i] ?? 0);
    return new Path(xs, zs, ys, hs);
  }

  private cellKey(cx: number, cz: number): number {
    return cx * 100003 + cz;
  }

  private buildGrid(): Map<number, number[]> {
    const grid = new Map<number, number[]>();
    for (let i = 0; i < this.xs.length; i++) {
      const key = this.cellKey(Math.floor((this.xs[i] ?? 0) / GRID_CELL), Math.floor((this.zs[i] ?? 0) / GRID_CELL));
      let list = grid.get(key);
      if (!list) grid.set(key, (list = []));
      list.push(i);
    }
    return grid;
  }

  nearest(x: number, z: number, maxDist: number): PathHit | null {
    if (!this.grid) this.grid = this.buildGrid();
    const last = this.xs.length - 1;
    // Отрезок i..i+1 длиной PATH_STEP: его точка i не дальше maxDist + шаг от искомой.
    const reach = maxDist + PATH_STEP;
    const c0x = Math.floor((x - reach) / GRID_CELL);
    const c1x = Math.floor((x + reach) / GRID_CELL);
    const c0z = Math.floor((z - reach) / GRID_CELL);
    const c1z = Math.floor((z + reach) / GRID_CELL);
    let bestS: number | null = null;
    let bestD2 = maxDist * maxDist;
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        const list = this.grid.get(this.cellKey(cx, cz));
        if (!list) continue;
        for (const idx of list) {
          for (const i of [idx - 1, idx]) {
            if (i < 0 || i >= last) continue;
            this.toSegment(i, x, z);
            if (segment.d2 <= bestD2) {
              bestD2 = segment.d2;
              bestS = segment.s;
            }
          }
        }
      }
    }
    if (bestS == null) return null;
    return this.hit(bestS, bestD2, x, z);
  }

  /** Ближайшая к (x, z) точка отрезка i. Ответ — в `segment`, без нового объекта: это горячий цикл. */
  private toSegment(i: number, x: number, z: number): void {
    const ax = this.xs[i] ?? 0;
    const az = this.zs[i] ?? 0;
    const dx = (this.xs[i + 1] ?? 0) - ax;
    const dz = (this.zs[i + 1] ?? 0) - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / len2)) : 0;
    const px = ax + dx * t - x;
    const pz = az + dz * t - z;
    segment.s = this.from + (i + t) * PATH_STEP;
    segment.d2 = px * px + pz * pz;
  }

  private hit(s: number, d2: number, x: number, z: number): PathHit {
    const p = this.pose(s);
    return { s, lat: (x - p.x) * p.rx + (z - p.z) * p.rz, dist: Math.sqrt(d2) };
  }

  /** Поза на оси. За концами путь продолжается прямой по курсу конца, на высоте конца. */
  pose(s: number): PathPose {
    const clamped = Math.min(this.to, Math.max(this.from, s));
    const over = s - clamped;
    const f = (clamped - this.from) / PATH_STEP;
    const heading = lerpAt(this.hs, f);
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    return {
      x: lerpAt(this.xs, f) + fx * over,
      y: lerpAt(this.ys, f),
      z: lerpAt(this.zs, f) + fz * over,
      heading,
      fx,
      fz,
      rx: -fz,
      rz: fx,
      curvature: over === 0 ? lerpAt(this.ks, f) : 0,
    };
  }

  y(s: number): number {
    return lerpAt(this.ys, (s - this.from) / PATH_STEP);
  }

  /** Точка в `lat` метрах вправо от оси. Полотно без крена. */
  embed(s: number, lat: number): PathPoint {
    const p = this.pose(s);
    return { x: p.x + p.rx * lat, y: p.y, z: p.z + p.rz * lat };
  }

  /**
   * Ближайшая точка оси к (x, z). `near` и `window` сужают поиск,
   * когда известно, где примерно точка, например s прошлого кадра.
   */
  project(x: number, z: number, near?: number, window = 80): PathHit {
    const last = this.xs.length - 1;
    let i0 = 0;
    let i1 = last;
    if (near != null && Number.isFinite(near)) {
      i0 = Math.max(0, Math.floor((near - window - this.from) / PATH_STEP));
      i1 = Math.min(last, Math.ceil((near + window - this.from) / PATH_STEP));
    }
    let bestS = 0;
    let bestD2 = Infinity;
    for (let i = i0; i < i1; i++) {
      this.toSegment(i, x, z);
      if (segment.d2 < bestD2) {
        bestD2 = segment.d2;
        bestS = segment.s;
      }
    }
    return this.hit(bestS, bestD2, x, z);
  }
}

/**
 * Шоссе с волнами: прямая от `base` по курсу, ось смещена вбок на lateral(u),
 * высота — height(u). Путь переразбит по длине дуги. Так волны биома (profile.ts)
 * надеваются на шоссе любого курса. `lead` — подход, который кончается в `base`:
 * u меряется от начала подхода, на нём самом волн вбок нет.
 */
export function wavyPath(
  base: PathStart,
  length: number,
  lateral: (u: number) => number,
  height: (u: number) => number,
  lead: Path | null = null
): Path {
  const fx = Math.sin(base.heading);
  const fz = -Math.cos(base.heading);
  const from = lead ? lead.to : 0;
  const points: PathPoint[] = [];
  for (let u = 0; u <= length + 1e-6; u += PATH_STEP) {
    if (lead && u < from) {
      points.push({ ...lead.embed(u, 0), y: height(u) });
      continue;
    }
    const lat = lateral(u);
    const d = u - from;
    points.push({ x: base.x + fx * d - fz * lat, y: height(u), z: base.z + fz * d + fx * lat });
  }
  return Path.fromPoints(points);
}

/** Угол от курса a к курсу b в (−π, π]. */
export function headingDelta(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

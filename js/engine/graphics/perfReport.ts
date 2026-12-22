/**
 * Замер на устройстве: сводка по кадрам и вывод, что тормозит.
 * Чистый модуль: сами кадры собирает js/perf/.
 */

export interface FrameSummary {
  frames: number;
  fps: number;
  /** Интервал между кадрами, мс: обычный, хуже 95% и самый долгий. */
  p50: number;
  p95: number;
  worst: number;
  /** Кадров дольше 34 и 50 мс: такие видно глазом. */
  over34: number;
  over50: number;
}

export interface BaseResult extends FrameSummary {
  /** Работа процессора на кадр, мс. */
  cpu: number;
  /** Кадр целиком, до готовой картинки, мс. Не упирается в частоту экрана. */
  full: number;
  calls: number;
}

export type PartId = 'pixels' | 'shadows' | 'effects' | 'traffic';

/** Сколько вернёт отключение одной части картинки. */
export interface Gain {
  id: PartId;
  /** Мс на кадр и доля кадра. */
  ms: number;
  part: number;
  /** false — разница не больше разброса самого замера. */
  sure: boolean;
}

export interface BenchResult {
  base: BaseResult;
  gains: Gain[];
}

function percentile(sorted: readonly number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
}

export function average(list: readonly number[]): number {
  return list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : 0;
}

/** Среднее без десятой части самых долгих: один фриз не должен решать за весь замер. */
export function steadyAverage(list: readonly number[]): number {
  const sorted = [...list].sort((a, b) => a - b);
  return average(sorted.slice(0, Math.max(1, Math.ceil(sorted.length * 0.9))));
}

export function summarize(intervals: readonly number[]): FrameSummary {
  const sorted = [...intervals].sort((a, b) => a - b);
  const mean = average(sorted);
  return {
    frames: sorted.length,
    fps: mean > 0 ? 1000 / mean : 0,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    worst: sorted[sorted.length - 1] ?? 0,
    over34: sorted.filter((v) => v > 34).length,
    over50: sorted.filter((v) => v > 50).length,
  };
}

/** Меньше 5% кадра глазом не видно, даже если разница настоящая. */
const MIN_PART = 0.05;

/**
 * Экономия по парам соседних отрезков: [с частью, без неё], среднее время кадра.
 * Пара едет по одному месту, поэтому сравнивается настройка, а не дорога.
 */
export function pairedGain(id: PartId, pairs: ReadonlyArray<readonly [on: number, off: number]>): Gain {
  const diffs = pairs.map(([on, off]) => on - off);
  const ms = average(diffs);
  const on = average(pairs.map((p) => p[0]));
  const part = on > 0 ? ms / on : 0;
  const spread = Math.sqrt(average(diffs.map((d) => (d - ms) ** 2)));
  const error = pairs.length > 1 ? spread / Math.sqrt(pairs.length - 1) : Infinity;
  return { id, ms, part, sure: part >= MIN_PART && ms > 2 * error };
}

const PART_NAME: Record<PartId, string> = {
  pixels: 'разрешение картинки',
  shadows: 'тени',
  effects: 'эффекты (размытие, лучи, свечение)',
  traffic: 'трафик',
};

export interface Verdict {
  title: string;
  lines: string[];
}

function bottleneck(base: BaseResult, gains: readonly Gain[]): string {
  if (base.cpu > base.full * 0.7) return 'Тормозит процессор';
  const pixels = gains.find((g) => g.id === 'pixels');
  // Четверть пикселей почти не ускорила кадр: дело не в заливке картинки.
  if (pixels && !(pixels.sure && pixels.part >= 0.15)) return 'Тормозит вывод картинки, но не её разрешение';
  return 'Тормозит видеочип: много пикселей';
}

/** Главный вывод замера простыми словами. */
export function diagnose({ base, gains }: BenchResult): Verdict {
  const lines: string[] = [];
  let title: string;
  // Кадр готов намного раньше, чем его показывают: держит не игра, а телефон.
  if (base.p50 > 28 && base.full < base.p50 * 0.6) {
    title = 'Кадры ограничивает телефон, а не игра';
    lines.push('Похоже на режим энергосбережения: выключи его и повтори замер.');
  } else if (base.fps >= 55 && base.p95 < 25) title = 'Игра идёт плавно';
  else title = bottleneck(base, gains);

  const [top] = gains.filter((g) => g.sure).sort((a, b) => b.ms - a.ms);
  if (top) lines.push(`Дороже всего: ${PART_NAME[top.id]}, ${Math.round(top.part * 100)}% кадра.`);
  else if (gains.length) lines.push('Ни одно отключение заметно не помогло.');
  return { title, lines };
}

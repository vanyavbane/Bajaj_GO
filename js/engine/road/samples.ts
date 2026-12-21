/**
 * Точки выборки s для построения меша куска дороги [from, to].
 * Помимо равномерной сетки (шаг <= maxStep) вставляет точные границы
 * вспомогательных полос (diverge.goreS, merge.hostFrom), чтобы асфальт
 * и кромки заканчивались ровно на геометрическом стыке без диагональных
 * «срезов» и без эвристических разрывов ленты.
 */
import type { Road } from './road.ts';

export interface ChunkSample {
  s: number;
  /** Разрыв кромочных лент (бордюр, тротуар, отбойник, откос) сразу перед этим рядом. */
  breakEdge: boolean;
}

const SEAM_EPS = 1e-3;

/**
 * Собирает упорядоченный список точек s для куска [start, end] дороги.
 */
export function chunkSamples(road: Road, start: number, end: number, maxStep = 2): ChunkSample[] {
  // Разрыв ровно на границе куска: каждый кусок берёт сечение со своей стороны от него.
  const onNose = (s: number) => road.noses().some((at) => Math.abs(at - s) <= SEAM_EPS);
  const from = onNose(start) ? start + SEAM_EPS : start;
  const to = onNose(end) ? end - SEAM_EPS : end;
  const length = to - from;
  if (!(length > 0)) return [{ s: from, breakEdge: false }];
  const steps = Math.max(1, Math.ceil(length / maxStep));

  const points = new Map<number, boolean>();
  const add = (s: number, breakEdge = false) => {
    const clamped = Math.max(from, Math.min(to, s));
    const prev = points.get(clamped) ?? false;
    points.set(clamped, prev || breakEdge);
  };

  for (let i = 0; i <= steps; i++) {
    add(from + (length * i) / steps, false);
  }

  // Точные разрывы сечения от узлов diverge/merge на этой дороге.
  for (const at of road.noses()) {
    if (at > from + SEAM_EPS && at < to - SEAM_EPS) {
      add(at - SEAM_EPS, false);
      add(at + SEAM_EPS, true);
    }
  }

  const sorted = [...points.entries()].sort((a, b) => a[0] - b[0]);
  const out: ChunkSample[] = [];
  for (const [s, breakEdge] of sorted) {
    const last = out[out.length - 1];
    if (last && s - last.s < 1e-5) {
      last.breakEdge = last.breakEdge || breakEdge;
    } else {
      out.push({ s, breakEdge });
    }
  }
  return out;
}

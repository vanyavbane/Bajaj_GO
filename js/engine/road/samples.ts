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
 * Собирает упорядоченный список точек s для куска [from, to] дороги.
 */
export function chunkSamples(road: Road, from: number, to: number, maxStep = 2): ChunkSample[] {
  const length = to - from;
  if (!(length > 0)) return [{ s: from, breakEdge: false }];
  const steps = Math.max(1, Math.ceil(length / maxStep));

  /** @type {Map<number, boolean>} */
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
  for (const j of road.junctions) {
    if (j.kind === 'diverge' && j.host === road) {
      const g = j.goreS;
      if (g > from + SEAM_EPS && g < to - SEAM_EPS) {
        add(g - SEAM_EPS, false);
        add(g + SEAM_EPS, true);
      }
    } else if (j.kind === 'merge' && j.host === road) {
      const a = j.hostFrom;
      if (a > from + SEAM_EPS && a < to - SEAM_EPS) {
        add(a - SEAM_EPS, false);
        add(a + SEAM_EPS, true);
      }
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

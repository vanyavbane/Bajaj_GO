/* =========================================================================
 * ПОЛОТНО: ОЧЕРЕДЬ СБОРКИ
 * -------------------------------------------------------------------------
 * Каждый кадр ей дают весь список устаревшего, ближнее первым. Срочное
 * получает отдельный небольшой бюджет, остальное строится в пределах
 * обычного бюджета кадра. Незавершённые генераторы продолжаются между кадрами.
 * ========================================================================= */
import { type Steps } from '../engine/steps.js';

/** Делать шаги до `deadline` (performance.now), хотя бы один. Итог, если работа кончилась, иначе null. */
export function advance<T>(steps: Steps<T>, deadline: number): { value: T } | null {
  do {
    const step = steps.next();
    if (step.done) return { value: step.value };
  } while (performance.now() < deadline);
  return null;
}

/** То, что строится целиком и заменяет прежний вид: асфальт куска или его декор. */
export interface Buildable {
  /** Каким его хотят видеть. Сменилось посреди сборки — она начинается заново. */
  wanted(): string;
  /** Можно начинать: то, на чём оно стоит, уже готово. */
  ready(): boolean;
  /** Ждать нельзя: на этом месте ещё ничего нет, а байк рядом. */
  urgent(): boolean;
  /** Сборка. Итог ставит готовое на место прежнего. */
  build(): Steps<() => void>;
}

interface BuildJob {
  wanted: string;
  steps: Steps<() => void>;
}

const URGENT_BUDGET_MS = 4;

export class BuildQueue {
  private readonly jobs = new Map<Buildable, BuildJob>();

  /** Сколько осталось после последнего кадра. */
  pending = 0;

  run(targets: Buildable[], budgetMs: number): void {
    const active = new Set(targets);
    for (const [target, job] of this.jobs) {
      if (!active.has(target) || target.wanted() !== job.wanted) {
        this.jobs.delete(target);
        job.steps.return?.();
      }
    }

    const completed = new Set<Buildable>();
    const urgentDeadline = performance.now() + Math.max(URGENT_BUDGET_MS, budgetMs);

    // Срочные цели всегда идут первыми, но тоже ограничены временем кадра.
    for (const target of targets) {
      if (!target.urgent() || !target.ready()) continue;
      const job = this.take(target);
      const done = advance(job.steps, urgentDeadline);
      if (!done) {
        this.jobs.set(target, job);
        this.pending = targets.length - completed.size;
        return;
      }
      done.value();
      this.jobs.delete(target);
      completed.add(target);
      if (performance.now() >= urgentDeadline) {
        this.pending = targets.length - completed.size;
        return;
      }
    }

    const deadline = performance.now() + budgetMs;
    for (const target of targets) {
      if (target.urgent() || !target.ready()) continue;
      const job = this.take(target);
      const done = advance(job.steps, deadline);
      if (!done) {
        this.jobs.set(target, job);
        break;
      }
      done.value();
      this.jobs.delete(target);
      completed.add(target);
      if (performance.now() >= deadline) break;
    }

    this.pending = targets.length - completed.size;
  }

  /** Забрать начатую сборку или начать новую. */
  private take(target: Buildable): { wanted: string; steps: Steps<() => void> } {
    const current = this.jobs.get(target);
    if (current && current.wanted === target.wanted()) return current;
    return { wanted: target.wanted(), steps: target.build() };
  }
}

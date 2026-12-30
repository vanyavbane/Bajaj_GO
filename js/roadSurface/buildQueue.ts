/* =========================================================================
 * ПОЛОТНО: ОЧЕРЕДЬ СБОРКИ
 * -------------------------------------------------------------------------
 * Каждый кадр ей дают весь список устаревшего, ближнее первым. Срочные куски
 * получают приоритет, но тоже строятся по шагам в пределах бюджета кадра.
 * Начатое продолжается в следующем кадре, если его ещё ждут в том же виде.
 * ========================================================================= */
import type { Steps } from '../engine/steps.js';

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

export class BuildQueue {
  private current: { target: Buildable; wanted: string; steps: Steps<() => void> } | null = null;

  /** Сколько осталось после последнего кадра. */
  pending = 0;

  run(targets: Buildable[], budgetMs: number): void {
    const { current } = this;
    if (current && !(targets.includes(current.target) && current.target.wanted() === current.wanted)) {
      this.current = null;
    }
    const left = new Set(targets);
    const deadline = performance.now() + budgetMs;
    do {
      // Срочные куски идут первыми, но не обходят бюджет кадра.
      const next =
        this.current?.target ??
        [...left].find((target) => target.urgent() && target.ready()) ??
        [...left].find((target) => target.ready());
      if (!next) break;
      const job = this.take(next);
      const done = advance(job.steps, deadline);
      if (!done) {
        this.current = job;
        break;
      }
      done.value();
      left.delete(next);
    } while (performance.now() < deadline);
    this.pending = left.size;
  }

  /** Забрать начатую сборку или начать новую. */
  private take(target: Buildable) {
    const { current } = this;
    if (current?.target !== target) return { target, wanted: target.wanted(), steps: target.build() };
    this.current = null;
    return current;
  }
}

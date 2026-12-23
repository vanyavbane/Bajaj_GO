/**
 * Долгая работа по шагам: генератор делает кусочек и отдаёт управление через `yield`.
 * Кадр продвигает её, пока есть время, и продолжает в следующем. Итог — `return`.
 */
export type Steps<T> = Generator<void, T, void>;

/** Доделать всё сразу. */
export function finish<T>(steps: Steps<T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

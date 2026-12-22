/* =========================================================================
 * ЗАМЕР: КРЮЧОК КАДРА
 * -------------------------------------------------------------------------
 * Цикл игры отдаёт сюда время каждого кадра. Без `?perf` слушателя нет, и
 * кадр платит за замер одной проверкой.
 * ========================================================================= */

/** `now` — время кадра от браузера, `started` — performance.now() в начале его работы. */
type FrameListener = (now: number, started: number) => void;

let listener: FrameListener | null = null;

export function listenFrames(next: FrameListener): void {
  listener = next;
}

export function reportFrame(now: number, started: number): void {
  listener?.(now, started);
}

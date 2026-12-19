// Общие ассерты для проверок движка (js/engine/**/*.check.ts).

export function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}

export function assertNear(actual: number, expected: number, eps: number, msg: string): void {
  if (!Number.isFinite(actual) || Math.abs(actual - expected) > eps) {
    throw new Error(`${msg} (получено ${actual}, ожидалось ${expected} ± ${eps})`);
  }
}

export function assertEqual<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    throw new Error(`${msg} (получено ${String(actual)}, ожидалось ${String(expected)})`);
  }
}

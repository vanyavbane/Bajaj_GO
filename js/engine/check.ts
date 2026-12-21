// Общее для проверок движка (js/engine/**/*.check.ts): без DOM и типов Node.

export function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}

export function assertNear(a: number, b: number, message: string, eps = 1e-9): void {
  assert(Math.abs(a - b) < eps, `${message}: ${a} != ${b}`);
}

export function log(message: string): void {
  (globalThis as { console?: { log: (message: string) => void } }).console?.log(message);
}

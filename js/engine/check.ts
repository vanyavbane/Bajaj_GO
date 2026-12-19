// Общие ассерты для проверок движка (js/engine/**/*.check.ts).

export function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}


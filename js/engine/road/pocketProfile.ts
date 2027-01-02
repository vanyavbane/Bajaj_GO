/** Плавный поперечный профиль короткого дорожного кармана. */
export interface PocketProfile {
  start: number;
  end: number;
  width: number;
  entry: number;
  exit: number;
}

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/** Ширина кармана в точке s: ноль на концах, плавный вход и выход. */
export function pocketWidthAtS(s: number, pocket: PocketProfile): number {
  if (s <= pocket.start || s >= pocket.end) return 0;
  const entryEnd = pocket.start + pocket.entry;
  const exitStart = pocket.end - pocket.exit;
  if (s < entryEnd) return pocket.width * smoothstep((s - pocket.start) / pocket.entry);
  if (s <= exitStart) return pocket.width;
  return pocket.width * (1 - smoothstep((s - exitStart) / pocket.exit));
}

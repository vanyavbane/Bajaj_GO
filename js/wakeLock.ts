/** Экран телефона не гаснет в заезде: наклоном с автогазом едут, не касаясь экрана. */
let wanted = false;
let lock: WakeLockSentinel | null = null;

/** Браузер сам снимает блокировку, когда вкладку прячут, поэтому после паузы её просят снова. */
export async function keepAwake(): Promise<void> {
  wanted = true;
  if (lock && !lock.released) return;
  const got = await navigator.wakeLock?.request('screen').catch(() => null);
  if (!got) return;
  if (wanted) lock = got;
  else void got.release();
}

export function letSleep(): void {
  wanted = false;
  void lock?.release();
  lock = null;
}

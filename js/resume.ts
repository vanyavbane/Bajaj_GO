/* =========================================================================
 * ОТСЧЁТ ПОСЛЕ ПАУЗЫ
 * -------------------------------------------------------------------------
 * Заезд снова на экране, управление работает, но мир ещё стоит: игрок
 * успевает поставить палец или выровнять телефон.
 * ========================================================================= */
import { G } from './state.js';

const COUNT = 3;
const STEP_S = 0.6;
/** Медленнее байк ничего не успеет задеть: ждать незачем, км/ч. */
const MIN_SPEED = 15;

let leftS = 0;

function draw(): void {
  const el = G.$('resume-count');
  const text = leftS > 0 ? String(Math.ceil(leftS / STEP_S)) : '';
  el.hidden = !text;
  if (el.textContent !== text) el.textContent = text;
}

export function startResume(): void {
  leftS = G.speed > MIN_SPEED ? COUNT * STEP_S : 0;
  draw();
}

export function cancelResume(): void {
  leftS = 0;
  draw();
}

/** Кадр отсчёта. true — мир ещё стоит. */
export function holdForResume(dt: number): boolean {
  if (leftS <= 0) return false;
  leftS -= dt;
  draw();
  return leftS > 0;
}

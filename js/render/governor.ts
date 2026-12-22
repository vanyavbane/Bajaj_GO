/* =========================================================================
 * РЕНДЕР: РЕГУЛЯТОР НАГРУЗКИ (АВТОКАЧЕСТВО)
 * -------------------------------------------------------------------------
 * Раз в кадр меряет FPS и, если просадка устойчивая, снижает нагрузку на
 * шаг (1 → 0.5 → 0); когда запас вернулся — поднимает обратно. Логика и
 * пороги — engine/graphics/quality.ts (stepGovernor), там же проверки.
 * ========================================================================= */
import { createGovernor, resetGovernorWindow, stepGovernor, type LoadLevel } from '../engine/graphics/quality.js';
import { G } from '../state.js';
import { setGraphicsLoad } from '../graphics.js';
import { postFx } from '../postfx/index.js';

let gov = createGovernor(1);

/** Стартовый уровень: слабое устройство начинает с 0.5. */
export function initGovernor(): void {
  gov = createGovernor(postFx.weak ? 0.5 : 1);
  G.loadLevel = gov.level;
  setGraphicsLoad(gov.level);
  postFx.setLoadLevel(gov.level);
}

/** Шаг на кадр. Возвращает новый уровень, если он сменился. */
export function updateGovernor(dt: number): LoadLevel | null {
  if (G.paused || G.uiModal || document.hidden || !G.started || G.ended) {
    resetGovernorWindow(gov);
    return null;
  }
  const next = stepGovernor(gov, dt);
  if (next == null) return null;
  G.loadLevel = next;
  setGraphicsLoad(next);
  postFx.setLoadLevel(next);
  return next;
}

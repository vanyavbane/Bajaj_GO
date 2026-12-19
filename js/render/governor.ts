/* =========================================================================
 * РЕНДЕР: РЕГУЛЯТОР НАГРУЗКИ (АВТОКАЧЕСТВО)
 * -------------------------------------------------------------------------
 * Раз в кадр меряет FPS и, если просадка устойчивая, снижает нагрузку на
 * шаг (1 → 0.5 → 0); когда запас вернулся — поднимает обратно. Логика и
 * пороги — engine/graphics/quality.ts (stepGovernor), там же проверки.
 * ========================================================================= */
import { createGovernor, resetGovernorWindow, stepGovernor, type LoadLevel } from '../engine/graphics/quality.js';
import { G } from '../state.js';

export function initGovernor(opts: { weak?: boolean } = {}): (dt: number) => LoadLevel | null {
  const gov = createGovernor(opts.weak ? 0.5 : 1);
  G.loadLevel = gov.level;
  if (G.setGraphicsLoad) G.setGraphicsLoad(gov.level);

  /** Шаг на кадр. Возвращает новый уровень, если он сменился. */
  function updateGovernor(dt: number): LoadLevel | null {
    if (G.paused || G.uiModal || document.hidden || !G.started || G.ended) {
      resetGovernorWindow(gov);
      return null;
    }
    const next = stepGovernor(gov, dt);
    if (next == null) return null;
    G.loadLevel = next;
    if (G.setGraphicsLoad) G.setGraphicsLoad(next);
    if (G.onLoadLevel) G.onLoadLevel(next);
    return next;
  }

  G.updateGovernor = updateGovernor;
  /** Для отладки и проверок: текущее состояние регулятора. */
  G.governorState = () => ({ ...gov });
  return updateGovernor;
}

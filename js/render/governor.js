/* =========================================================================
 * РЕНДЕР: РЕГУЛЯТОР НАГРУЗКИ (АВТОКАЧЕСТВО)
 * -------------------------------------------------------------------------
 * Раз в кадр меряет FPS и, если просадка устойчивая, снижает нагрузку на
 * шаг (1 → 0.5 → 0); когда запас вернулся — поднимает обратно. Логика и
 * пороги — engine/graphics/quality.ts (stepGovernor), там же проверки.
 *
 * Уровень публикуется в G.loadLevel; graphics.js применяет его через
 * effectiveGraphics — только разрешение, bloom, FXAA и частоту зеркала.
 * Тени, окружение и отражения регулятор не трогает: их переключение
 * пересобирает шейдеры (это и были «случайные» фризы).
 * ========================================================================= */
import { createGovernor, resetGovernorWindow, stepGovernor } from '../engine/graphics/quality.ts';
import { G } from '../state.js';

/** @param {{ weak?: boolean }} [opts] */
export function initGovernor(opts = {}) {
  const gov = createGovernor(opts.weak ? 0.5 : 1);
  G.loadLevel = gov.level;
  if (G.setGraphicsLoad) G.setGraphicsLoad(gov.level);

  /** Шаг на кадр. Возвращает новый уровень, если он сменился. */
  function updateGovernor(dt) {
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

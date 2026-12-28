/* =========================================================================
 * UI: СЛАЙД-ПЕРЕХОДЫ МЕЖДУ ЭКРАНАМИ МЕНЮ (стиль PowerPoint)
 * -------------------------------------------------------------------------
 * Один эффект поверх уже открытого экрана:
 *   Fall Over — «Падение»: экран опрокидывается вокруг нижней грани и падает
 *           вниз за край экрана. Играет при любом переходе между экранами
 *           меню (из меню в вкладку, из вкладки в меню, из вкладки в вкладку),
 *           кроме входа в заезд ('playing') и шторок поверх заезда ('sheet').
 *
 * Снимок уходящего экрана — клон DOM-содержимого оверлея, снятый ДО замены
 * контента (js/ui/screen.ts). Клон живёт в отдельном слое над оверлеем,
 * не ловит клики и удаляется по animationend (со страховочным таймером).
 * Анимации только на GPU-свойствах (transform, opacity, filter).
 * ========================================================================= */
import type { ScreenId } from '../game-state.d.ts';
import { t } from '../i18n/index.js';

/** Страховочное удаление слоя: даже если animationend не дошёл. */
const FALLBACK_MS = 700;

let layer: HTMLElement | null = null;
let fallbackTimer = 0;

/** Сбрасывает предыдущую анимацию: быстрые повторные клики не накладывают клоны. */
function clearLayer(): void {
  window.clearTimeout(fallbackTimer);
  layer?.remove();
  layer = null;
}

/** Тёмная титульная заглушка: нет снимка (первый вход в приложение, выход из заезда). */
function titlePlate(): HTMLElement {
  const plate = document.createElement('div');
  plate.className = 'st-plate';
  plate.textContent = t('mainMenu');
  return plate;
}

/**
 * Запускает переход «Падение». `prev` — экран до смены (на первом входе undefined),
 * `snapshot` — клон содержимого оверлея до замены (null — тёмная заглушка),
 * `kind` — каркас экрана; 'sheet' (пауза/авария/модалка поверх заезда) не анимируем.
 */
export function playScreenTransition(
  prev: ScreenId | undefined,
  next: ScreenId,
  snapshot: HTMLElement | null,
  kind: 'main' | 'page' | 'sheet'
): void {
  clearLayer();
  if (prev === next || kind === 'sheet' || next === 'playing') return;

  layer = document.createElement('div');
  layer.className = 'st-layer st-fall';
  layer.setAttribute('aria-hidden', 'true');

  const sheet = document.createElement('div');
  sheet.className = 'st-sheet';
  if (snapshot) sheet.append(snapshot);
  else sheet.append(titlePlate());
  layer.append(sheet);
  document.body.append(layer);

  sheet.addEventListener(
    'animationend',
    () => {
      clearLayer();
    },
    { once: true }
  );
  fallbackTimer = window.setTimeout(clearLayer, FALLBACK_MS);
}

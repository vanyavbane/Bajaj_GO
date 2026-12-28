/* =========================================================================
 * UI: СЛАЙД-ПЕРЕХОДЫ МЕЖДУ ЭКРАНАМИ МЕНЮ (стиль PowerPoint)
 * -------------------------------------------------------------------------
 * Два эффекта поверх уже открытого экрана:
 *   Drape — «Штора»: полотно уходящего экрана сдёргивается по диагонали
 *           влево-вниз, обнажая новую вкладку из правого верхнего угла.
 *           Играет при переходе ИЗ главного меню ('main') в любую вкладку.
 *   Fall Over — «Падение»: экран опрокидывается вокруг нижней грани и падает
 *           вниз за край экрана, открывая готовое главное меню. Играет при
 *           первом входе в меню и при возврате в меню из вкладки/заезда.
 *
 * Снимок уходящего экрана — клон DOM-содержимого оверлея, снятый ДО замены
 * контента (js/ui/screen.ts). Клон живёт в отдельном слое над оверлеем,
 * не ловит клики и удаляется по animationend (со страховочным таймером).
 * Анимации только на GPU-свойствах (transform, opacity, filter).
 * ========================================================================= */
import type { ScreenId } from '../game-state.d.ts';
import { t } from '../i18n/index.js';

const MENU: ScreenId = 'main';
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
 * Запускает переход. `prev` — экран до смены (на первом входе undefined),
 * `snapshot` — клон содержимого оверлея до замены (null — тёмная заглушка).
 */
export function playScreenTransition(prev: ScreenId | undefined, next: ScreenId, snapshot: HTMLElement | null): void {
  clearLayer();
  if (prev === next) return;

  const drape = prev === MENU && next !== MENU && next !== 'playing';
  const fall = next === MENU && prev !== MENU;
  if (!drape && !fall) return;

  layer = document.createElement('div');
  layer.className = `st-layer st-${drape ? 'drape' : 'fall'}`;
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

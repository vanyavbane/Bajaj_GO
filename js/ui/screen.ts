/* =========================================================================
 * UI: ПОКАЗ ЭКРАНА В ОВЕРЛЕЕ
 * -------------------------------------------------------------------------
 * Любой экран — один из трёх каркасов пакета оформления (hubScreen, page,
 * sheet). Здесь оверлей получает режим под каркас: 'main' — хаб поверх
 * сцены, 'page' — страница на весь экран, 'sheet' — шторка поверх заезда.
 * ========================================================================= */
import { G } from '../state.js';

type ScreenKind = 'main' | 'page' | 'sheet';

interface ShowScreenOptions {
  tone?: 'danger';
}

export function showScreen(kind: ScreenKind, html: string, opts: ShowScreenOptions = {}): HTMLElement {
  const overlay = G.$('overlay');
  overlay.style.display = 'block';
  overlay.className = `mode-${kind}${opts.tone ? ` tone-${opts.tone}` : ''}`;
  overlay.innerHTML = html;
  return overlay;
}

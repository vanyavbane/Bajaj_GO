/* =========================================================================
 * UI: ПОКАЗ ЭКРАНА В ОВЕРЛЕЕ
 * -------------------------------------------------------------------------
 * Любой экран — один из трёх каркасов пакета оформления (hubScreen, page,
 * sheet). Здесь оверлей получает режим под каркас: 'main' — хаб поверх
 * сцены, 'page' — страница на весь экран, 'sheet' — шторка поверх заезда.
 * Повторный вызов с тем же экраном обновляет его на месте.
 * ========================================================================= */
import { type Html, nothing, render } from '@bajajgo/design';
import { G } from '../state.js';

type ScreenKind = 'main' | 'page' | 'sheet';

interface ShowScreenOptions {
  tone?: 'danger';
  /** Сцена под окном живая: фон почти прозрачный. */
  live?: boolean;
}

export function showScreen(kind: ScreenKind, view: Html, opts: ShowScreenOptions = {}): void {
  const overlay = G.$('overlay');
  overlay.style.display = 'block';
  overlay.className = `mode-${kind}${opts.tone ? ` tone-${opts.tone}` : ''}${opts.live ? ' live' : ''}`;
  render(view, overlay);
}

export function hideScreen(): void {
  const overlay = G.$('overlay');
  overlay.style.display = 'none';
  render(nothing, overlay);
}

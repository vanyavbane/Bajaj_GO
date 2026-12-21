/* =========================================================================
 * UI: ПОКАЗ ЭКРАНА В ОВЕРЛЕЕ
 * -------------------------------------------------------------------------
 * Любой экран — один из трёх каркасов пакета оформления (hubScreen, page,
 * sheet). Здесь оверлей получает режим под каркас: 'main' — хаб поверх
 * сцены, 'page' — страница на весь экран, 'sheet' — шторка поверх заезда.
 * Повторный вызов с тем же экраном обновляет его на месте.
 *
 * Имя открытого экрана (G.currentScreen) меняется только здесь. Вместе с ним
 * экран говорит, куда ведёт «Назад»: туда же ведёт Escape (js/input.ts).
 * ========================================================================= */
import { type Html, type PageOptions, nothing, page, render } from '@bajajgo/design';
import type { ScreenId } from '../game-state.d.ts';
import { G } from '../state.js';

type ScreenKind = 'main' | 'page' | 'sheet';

interface ShowScreenOptions {
  tone?: 'danger';
  /** Сцена под окном живая: фон почти прозрачный. */
  live?: boolean;
  /** Куда ведёт Escape. Без него экран закрывают только его кнопки. */
  onBack?: () => void;
}

let back: (() => void) | undefined;

export function enterScreen(id: ScreenId, onBack?: () => void): void {
  G.currentScreen = id;
  back = onBack;
}

/** «Назад» открытого экрана. false — идти некуда. */
export function goBack(): boolean {
  if (!back) return false;
  back();
  return true;
}

export function showScreen(id: ScreenId, kind: ScreenKind, view: Html, opts: ShowScreenOptions = {}): void {
  enterScreen(id, opts.onBack);
  const overlay = G.$('overlay');
  overlay.style.display = 'block';
  overlay.className = `mode-${kind}${opts.tone ? ` tone-${opts.tone}` : ''}${opts.live ? ' live' : ''}`;
  render(view, overlay);
}

export function showPage(id: ScreenId, options: PageOptions): void {
  showScreen(id, 'page', page(options), { onBack: options.onBack });
}

/** Убирает экран: дальше идёт заезд. */
export function hideScreen(): void {
  enterScreen('playing');
  const overlay = G.$('overlay');
  overlay.style.display = 'none';
  render(nothing, overlay);
}

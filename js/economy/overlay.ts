/* =========================================================================
 * ЭКОНОМИКА: ОКНА И СООБЩЕНИЯ
 * -------------------------------------------------------------------------
 * Модальное окно поверх заезда (меню остановки, авария, пустой бак)
 * и всплывающее сообщение в HUD. Пауза рисует своё окно сама.
 * ========================================================================= */
import { type Html, button, html, render } from '@bajajgo/design';
import { G } from '../state.js';
import { hideScreen, showScreen } from '../ui/screen.js';

const $ = G.$;
let toastTimer = 0;

/**
 * Открывает шторку поверх заезда (разметка — sheet() пакета).
 * `kind`: 'exit' — меню остановки, 'critical' — авария и пустой бак.
 */
export function openModal(view: Html, kind: 'exit' | 'critical' = 'exit', opts: { tone?: 'danger' } = {}): void {
  G.uiModal = true;
  G.modalKind = kind;
  showScreen('sheet', view, opts);
}

/** Закрывает окно и возвращает HUD заезда. */
export function closeOverlayToGame(): void {
  G.uiModal = false;
  G.modalKind = '';
  hideScreen();
  if (G.started && !G.ended) {
    $('hud').hidden = false;
    $('controls').hidden = false;
  }
  G.lastTime = performance.now();
}

/** Кнопка «Продолжить путь» в меню остановки. */
export function exitButton(onClick: () => void = closeOverlayToGame): Html {
  return button({ icon: 'arrow-left', label: 'Продолжить путь', onClick: () => onClick() });
}

/**
 * Сообщение экономики в HUD на 4.5 с: крупное значение («+340 ₽», «2:00») и
 * короткая подпись. `bad` — красное.
 */
export function showEcoToast(value: string, bad = false, label = ''): void {
  const el = $('eco-toast');
  if (!el) return;
  render(html`<b>${value}</b>${label ? html`<span>${label}</span>` : ''}`, el);
  el.className = `show${bad ? ' bad' : ''}`;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.className = '';
  }, 4500);
}

export function hideEcoToast(): void {
  $('eco-toast').className = '';
}

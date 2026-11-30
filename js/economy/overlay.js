/* =========================================================================
 * ЭКОНОМИКА: ОКНА И СООБЩЕНИЯ
 * -------------------------------------------------------------------------
 * Модальное окно поверх заезда (меню остановки, авария, пустой бак)
 * и всплывающее сообщение в HUD. Пауза рисует своё окно сама.
 * ========================================================================= */
import { button } from '@bajajgo/design';
import { G } from '../state.js';
import { showScreen } from '../ui/screen.js';

const $ = G.$;
let toastTimer = null;

/**
 * Открывает шторку поверх заезда (разметка — sheet() пакета).
 * `kind`: 'exit' — меню остановки, 'critical' — авария и пустой бак.
 * @param {string} html @param {'exit'|'critical'} [kind] @param {{ tone?: 'danger' }} [opts]
 */
export function openModal(html, kind, opts = {}) {
  G.uiModal = true;
  G.modalKind = kind || 'exit';
  showScreen('sheet', html, opts);
}

/** Закрывает окно и возвращает HUD заезда. */
export function closeOverlayToGame() {
  G.uiModal = false;
  G.modalKind = '';
  const overlay = $('overlay');
  overlay.style.display = 'none';
  overlay.innerHTML = '';
  if (G.started && !G.ended) {
    $('hud').hidden = false;
    $('controls').hidden = false;
  }
  G.lastTime = performance.now();
}

/** Кнопка «Продолжить путь» в меню остановки. Слушатель вешает bindExitClose. */
export function exitMenuBackButton() {
  return button({ id: 'poi-close', icon: 'arrow-left', label: 'Продолжить путь' });
}

export function bindExitClose() {
  const btn = $('poi-close');
  if (btn) btn.addEventListener('click', () => closeOverlayToGame());
}

/** Сообщение в HUD на 3.2 с. `bad` — красное. */
export function showEcoToast(text, bad = false) {
  const el = $('eco-toast');
  if (!el) return;
  el.textContent = text;
  el.className = 'show' + (bad ? ' bad' : '');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, 3200);
}

export function hideEcoToast() {
  $('eco-toast').className = '';
}

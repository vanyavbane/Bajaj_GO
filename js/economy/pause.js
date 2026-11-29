/* =========================================================================
 * ЭКОНОМИКА: ПАУЗА
 * -------------------------------------------------------------------------
 * Esc / P / кнопка ⏸ замораживают заезд вместе с таймером заказа.
 * Меню: продолжить, настройки, в главное меню (заработанное зачисляется).
 * ========================================================================= */
import { button, heading, panel, stats } from '@bajajgo/design';
import { creditRun, rubles, runDistance } from '../engine/economy/money.js';
import { G } from '../state.js';
import { formatClock } from './catalog.js';
import { eco, fuelPercent, saveEco } from './store.js';

const $ = G.$;

export function renderPauseMenu() {
  if (G.started && !G.ended) G.currentScreen = 'playing';
  const overlay = $('overlay');
  overlay.style.display = 'flex';
  overlay.className = 'mode-shop';

  const order = eco.order;
  const orderValue = order ? `${order.restaurant} · ${formatClock(order.timeLeft)}` : 'нет';

  overlay.innerHTML = panel(`
      ${heading('ПАУЗА', 'ЗАЕЗД ПРИОСТАНОВЛЕН · ТАЙМЕРЫ СТОЯТ', 'pause-fill')}
      ${stats([
        { label: 'Пробег', value: runDistance(G.distance) },
        { label: 'Локация', value: G.biomePauseValue ? G.biomePauseValue() : '—' },
        { label: 'Заработано за заезд', value: rubles(creditRun(G.score, G.bankedOrderRun)) },
        { label: 'Баланс', value: rubles(G.bankPoints) },
        { label: 'Топливо', value: `${Math.round(fuelPercent())}%` },
        { label: 'Заказ', value: orderValue }
      ])}
      ${button({ id: 'pause-settings', icon: 'gear', label: 'НАСТРОЙКИ' })}
      ${button({ id: 'pause-resume', variant: 'primary', icon: 'play-fill', label: 'ПРОДОЛЖИТЬ' })}
      ${button({ id: 'pause-menu', label: 'В ГЛАВНОЕ МЕНЮ' })}
  `, { size: 'narrow' });

  $('pause-resume').addEventListener('click', resumeGame);
  $('pause-menu').addEventListener('click', exitToMenuFromPause);
  $('pause-settings').addEventListener('click', () => G.renderSettings('graphics', 'pause'));
}

export function togglePause() {
  if (!G.started || G.ended) return;
  if (G.paused) {
    resumeGame();
    return;
  }
  G.paused = true;
  if (G.audio) G.audio.setPaused(true);
  G.keys.gas = G.keys.brake = G.keys.left = G.keys.right = false;
  if (G.releaseStick) G.releaseStick();
  if (G.syncControlUi) G.syncControlUi();
  renderPauseMenu();
}

export function resumeGame() {
  G.paused = false;
  if (G.audio) G.audio.setPaused(false);
  G.currentScreen = (G.started && !G.ended) ? 'playing' : 'main';
  const overlay = $('overlay');
  overlay.style.display = 'none';
  overlay.innerHTML = '';
  $('hud').hidden = false;
  $('controls').hidden = G.controlMode === 'tilt';
  if (G.syncControlUi) G.syncControlUi();
  G.lastTime = performance.now();
}

function exitToMenuFromPause() {
  G.paused = false;
  if (G.audio) G.audio.setPaused(false);
  G.bankPoints += creditRun(G.score, G.bankedOrderRun);
  G.bankedOrderRun = 0;
  G.score = 0;
  G.started = false;
  G.ended = false;
  G.speed = 0;
  G.saveGarage();
  saveEco();
  if (G.persistBiome) G.persistBiome();
  const overlay = $('overlay');
  overlay.style.display = 'none';
  overlay.innerHTML = '';
  G.renderMainMenu();
}

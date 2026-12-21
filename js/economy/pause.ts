/* =========================================================================
 * ЭКОНОМИКА: ПАУЗА
 * -------------------------------------------------------------------------
 * Esc / P / кнопка ⏸ замораживают заезд вместе с таймером заказа.
 * Меню: продолжить, настройки, в главное меню (заработанное зачисляется).
 * ========================================================================= */
import { button, pair, sheet, stats } from '@bajajgo/design';
import { creditRun, rubles, runDistance } from '../engine/economy/money.js';
import { G } from '../state.js';
import { showScreen } from '../ui/screen.js';
import { formatClock } from './catalog.js';
import { eco, fuelPercent, saveEco } from './store.js';
import { saveGarage } from '../catalog.js';
import { renderSettings } from '../ui/settings/index.js';
import { syncControlUi } from '../controls/ui.js';
import { renderMainMenu } from '../ui/mainMenu.js';
import { releaseStick } from '../input.js';

const $ = G.$;

export function renderPauseMenu(): void {
  if (G.started && !G.ended) G.currentScreen = 'playing';
  const order = eco.order;

  showScreen(
    'sheet',
    sheet({
      title: 'Пауза',
      kicker: 'Заезд приостановлен · таймеры стоят',
      icon: 'pause-fill',
      body: stats([
        { label: 'Пробег', value: runDistance(G.distance) },
        { label: 'Заработано', value: `+${rubles(creditRun(G.score, G.bankedOrderRun))}`, tone: 'gold' },
        { label: 'Топливо', value: `${Math.round(fuelPercent())}%` },
        ...(order ? [{ label: order.restaurant, value: formatClock(order.timeLeft), tone: 'signal' as const }] : []),
      ]),
      actions:
        button({ id: 'pause-resume', variant: 'primary', icon: 'play-fill', label: 'Продолжить' }) +
        pair(
          button({ id: 'pause-settings', icon: 'gear', label: 'Настройки' }),
          button({ id: 'pause-menu', label: 'В меню' })
        ),
    })
  );

  $('pause-resume').addEventListener('click', resumeGame);
  $('pause-menu').addEventListener('click', exitToMenuFromPause);
  $('pause-settings').addEventListener('click', () => renderSettings('graphics', 'pause'));
}

export function togglePause(): void {
  if (!G.started || G.ended) return;
  if (G.paused) {
    resumeGame();
    return;
  }
  G.paused = true;
  G.audio.setPaused(true);
  G.keys.gas = G.keys.brake = G.keys.left = G.keys.right = false;
  releaseStick();
  syncControlUi();
  renderPauseMenu();
}

export function resumeGame(): void {
  G.paused = false;
  G.audio.setPaused(false);
  G.currentScreen = G.started && !G.ended ? 'playing' : 'main';
  const overlay = $('overlay');
  overlay.style.display = 'none';
  overlay.innerHTML = '';
  $('hud').hidden = false;
  $('controls').hidden = G.controlMode === 'tilt';
  syncControlUi();
  G.lastTime = performance.now();
}

function exitToMenuFromPause(): void {
  G.paused = false;
  G.audio.setPaused(false);
  G.bankPoints += creditRun(G.score, G.bankedOrderRun);
  G.bankedOrderRun = 0;
  G.score = 0;
  G.started = false;
  G.ended = false;
  G.speed = 0;
  saveGarage();
  saveEco();
  G.roads.persist();
  const overlay = $('overlay');
  overlay.style.display = 'none';
  overlay.innerHTML = '';
  renderMainMenu();
}

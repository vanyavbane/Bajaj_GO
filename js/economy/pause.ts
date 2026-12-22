/* =========================================================================
 * ЭКОНОМИКА: ПАУЗА
 * -------------------------------------------------------------------------
 * Esc / P / кнопка ⏸ замораживают заезд вместе с таймером заказа.
 * Меню: продолжить, настройки, в главное меню (заработанное зачисляется).
 * ========================================================================= */
import { button, pair, sheet, stats } from '@bajajgo/design';
import { rubles, runDistance } from '../engine/economy/money.js';
import { G } from '../state.js';
import { hideScreen, showScreen } from '../ui/screen.js';
import { formatClock } from './catalog.js';
import { eco, fuelPercent, saveEco } from './store.js';
import { renderSettings } from '../ui/settings/index.js';
import { syncControlUi } from '../controls/ui.js';
import { renderMainMenu } from '../ui/mainMenu.js';
import { releaseStick } from '../controls/state.js';
import { bankRun, runEarnings } from '../wallet.js';

const $ = G.$;

function renderPauseMenu(): void {
  const order = eco.order;

  showScreen(
    'pause',
    'sheet',
    sheet({
      title: 'Пауза',
      kicker: 'Заезд приостановлен · таймеры стоят',
      icon: 'pause-fill',
      body: stats([
        { label: 'Пробег', value: runDistance(G.distance) },
        { label: 'Заработано', value: `+${rubles(runEarnings())}`, tone: 'gold' },
        { label: 'Топливо', value: `${Math.round(fuelPercent())}%` },
        ...(order ? [{ label: order.restaurant, value: formatClock(order.timeLeft), tone: 'signal' as const }] : []),
      ]),
      actions: [
        button({ variant: 'primary', icon: 'play-fill', label: 'Продолжить', onClick: resumeGame }),
        pair(
          button({ icon: 'gear', label: 'Настройки', onClick: openSettings }),
          button({ label: 'В меню', onClick: exitToMenuFromPause })
        ),
      ],
    }),
    { onBack: resumeGame }
  );
}

const openSettings = () => renderSettings({ crumb: 'Пауза', back: renderPauseMenu, resume: resumeGame });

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

function resumeGame(): void {
  G.paused = false;
  G.audio.setPaused(false);
  hideScreen();
  $('hud').hidden = false;
  $('controls').hidden = G.controlMode === 'tilt';
  syncControlUi();
  G.lastTime = performance.now();
}

function exitToMenuFromPause(): void {
  G.paused = false;
  G.audio.setPaused(false);
  bankRun();
  G.score = 0;
  G.started = false;
  G.ended = false;
  G.speed = 0;
  saveEco();
  G.roads.persist();
  renderMainMenu();
}

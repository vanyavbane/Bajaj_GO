/* =========================================================================
 * ЭКОНОМИКА: ПАУЗА
 * -------------------------------------------------------------------------
 * Esc / P / кнопка ⏸ замораживают заезд вместе с таймером заказа.
 * Меню: продолжить, настройки, в главное меню (заработанное зачисляется).
 * ========================================================================= */

import { button, pair, sheet, stats } from '@bajajgo/design';
import { releaseAll } from '../controls/held.js';
import { syncControlUi } from '../controls/ui.js';
import { rubles, runDistance } from '../engine/economy/money.js';
import { t } from '../i18n/index.js';
import { cancelResume, startResume } from '../resume.js';
import { isRiding } from '../riding.js';
import { G } from '../state.js';
import { renderMainMenu } from '../ui/mainMenu.js';
import { hideScreen, showScreen } from '../ui/screen.js';
import { renderSettings } from '../ui/settings/index.js';
import { keepAwake } from '../wakeLock.js';
import { bankRun, runEarnings } from '../wallet.js';
import { formatClock } from './catalog.js';
import { eco, fuelPercent } from './store.js';

const $ = G.$;

function renderPauseMenu(): void {
  const order = eco.order;

  showScreen(
    'pause',
    'sheet',
    sheet({
      title: t('pauseTitle'),
      kicker: t('pauseKicker'),
      icon: 'pause-fill',
      body: stats([
        { label: t('pauseDistance'), value: runDistance(G.distance) },
        { label: t('pauseEarned'), value: `+${rubles(runEarnings())}`, tone: 'gold' },
        { label: t('pauseFuel'), value: `${Math.round(fuelPercent())}%` },
        ...(order ? [{ label: order.restaurant, value: formatClock(order.timeLeft), tone: 'signal' as const }] : []),
      ]),
      actions: [
        button({ variant: 'primary', icon: 'play-fill', label: t('continue'), onClick: resumeGame }),
        pair(
          button({ icon: 'gear', label: t('settings'), onClick: openSettings }),
          button({ label: t('exitToMenu'), onClick: exitToMenuFromPause })
        ),
      ],
    }),
    { onBack: resumeGame }
  );
}

const openSettings = () => renderSettings({ crumb: t('pauseTitle'), back: renderPauseMenu, resume: resumeGame });

export function togglePause(): void {
  if (!G.started || G.ended) return;
  if (G.paused) {
    resumeGame();
    return;
  }
  G.paused = true;
  cancelResume();
  releaseAll();
  syncControlUi();
  renderPauseMenu();
}

function resumeGame(): void {
  G.paused = false;
  hideScreen();
  $('hud').hidden = false;
  syncControlUi();
  startResume();
  void keepAwake();
}

/** Свернули браузер или погас экран: заезд ждёт, а не едет дальше сам. */
export function initPause(): void {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && isRiding()) togglePause();
  });
}

function exitToMenuFromPause(): void {
  G.paused = false;
  bankRun();
  G.score = 0;
  G.started = false;
  G.ended = false;
  G.speed = 0;
  renderMainMenu();
}

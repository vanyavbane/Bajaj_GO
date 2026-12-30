/* =========================================================================
 * ЭКОНОМИКА: ПАУЗА — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Esc / P / кнопка ⏸ замораживают заезд вместе с таймером заказа.
 * Меню: продолжить, настройки, в главное меню (заработанное зачисляется).
 * ========================================================================= */
import { Clock, Fuel, Home, Pause, Play, Settings, Signpost, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/ui/components/ui/button.js';
import { cn } from '@/ui/lib/cn.js';
import { releaseAll } from '../controls/held.js';
import { syncControlUi } from '../controls/ui.js';
import { rubles, runDistance } from '../engine/economy/money.js';
import { t } from '../i18n/index.js';
import { cancelResume, startResume } from '../resume.js';
import { isRiding } from '../riding.js';
import { G } from '../state.js';
import { renderMainMenu } from '../ui/mainMenu.js';
import { hideScreen, showReactSheet } from '../ui/screen.js';
import { renderSettings } from '../ui/settings/index.js';
import { keepAwake } from '../wakeLock.js';
import { bankRun, runEarnings } from '../wallet.js';
import { formatClock } from './catalog.js';
import { eco, fuelPercent } from './store.js';

const $ = G.$;

function renderPauseMenu(): void {
  const order = eco.order;
  const fuel = Math.round(fuelPercent());
  const rows: { icon: ReactNode; label: string; value: string; tone?: 'gold' | 'signal' | 'danger' }[] = [
    { icon: <Signpost className="size-3.5" />, label: t('pauseDistance'), value: runDistance(G.distance) },
    {
      icon: <Wallet className="size-3.5" />,
      label: t('pauseEarned'),
      value: `+${rubles(runEarnings())}`,
      tone: 'gold',
    },
    {
      icon: <Fuel className="size-3.5" />,
      label: t('pauseFuel'),
      value: `${fuel}%`,
      tone: fuel < 15 ? 'danger' : fuel < 32 ? 'signal' : undefined,
    },
    ...(order
      ? [
          {
            icon: <Clock className="size-3.5" />,
            label: order.restaurant,
            value: formatClock(order.timeLeft),
            tone: 'signal' as const,
          },
        ]
      : []),
  ];

  showReactSheet(
    'pause',
    {
      title: t('pauseTitle'),
      kicker: t('pauseKicker'),
      icon: <Pause className="size-5" />,
      body: (
        <div className="grid grid-cols-2 gap-2.5">
          {rows.map((row) => (
            <div
              key={row.label}
              title={row.label}
              className="flex items-center gap-3 rounded-xl border border-border bg-card/85 px-3.5 py-3"
            >
              <span
                className={cn(
                  'grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-muted-foreground',
                  (row.tone === 'gold' || row.tone === 'signal') && 'border-signal-line/60 bg-signal-dim text-signal',
                  row.tone === 'danger' && 'border-destructive/50 bg-destructive/15 text-destructive'
                )}
                aria-hidden="true"
              >
                {row.icon}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[11px] text-muted-foreground">{row.label}</div>
                <div
                  className={cn(
                    'font-mono text-base font-semibold tabular-nums',
                    row.tone === 'gold' || row.tone === 'signal'
                      ? 'text-signal'
                      : row.tone === 'danger'
                        ? 'text-destructive'
                        : 'text-foreground'
                  )}
                >
                  {row.value}
                </div>
              </div>
            </div>
          ))}
        </div>
      ),
      actions: (
        <>
          <Button variant="default" size="lg" className="w-full" onClick={resumeGame}>
            <Play className="fill-current" />
            <span>{t('continue')}</span>
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={openSettings}>
              <Settings />
              <span>{t('settings')}</span>
            </Button>
            <Button variant="secondary" onClick={exitToMenuFromPause}>
              <Home />
              <span>{t('exitToMenu')}</span>
            </Button>
          </div>
        </>
      ),
    },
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

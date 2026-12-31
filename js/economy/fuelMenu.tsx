/* =========================================================================
 * ЭКОНОМИКА: МЕНЮ АЗС И ПУСТОЙ БАК (ЭВАКУАТОР / СВОИМ ХОДОМ)
 * -------------------------------------------------------------------------
 * Вынесено из js/economy/menus.tsx.
 * ========================================================================= */
import { Fuel, Truck } from 'lucide-react';
import { StatChip } from '@/ui/components/StatChip.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { cn } from '@/ui/lib/cn.js';
import { SettingCallout, SettingNote } from '@/ui/settings/shared.js';
import { playSfx } from '../audio/sfx.js';
import { releaseAll } from '../controls/held.js';
import { reportDailyQuestAction } from '../dailyQuests.js';
import { meters, rubles, shortfall } from '../engine/economy/money.js';
import { t } from '../i18n/index.js';
import { track } from '../playerStats.js';
import { consumeTowToken, getTowTokens } from '../seasonPass.js';
import { G } from '../state.js';
import { pay } from '../wallet.js';
import { FUEL_RANGE_M, LIMP_MAX_SPEED, REFUEL_PRICE, TOW_PRICE } from './catalog.js';
import { closeOverlayToGame, exitButton, openModal, showEcoToast } from './overlay.js';
import { spawnEmergencyFuelStop, stopLane, syncStopTrack } from './stops/index.js';
import { fuelPercent, saveEco } from './store.js';

const bank = () => <StatChip label={t('balance')} value={rubles(G.bankPoints)} />;

function goLimp(message: string): void {
  G.limpMode = true;
  saveEco();
  spawnEmergencyFuelStop();
  closeOverlayToGame();
  showEcoToast(`${LIMP_MAX_SPEED} ${t('unitKmh')}`, true, t('stopLimpToast', { msg: message }));
}

interface FuelMenuOptions {
  viaTow?: boolean;
  message?: string;
}

export function renderFuelMenu(opts: FuelMenuOptions = {}): void {
  const pct = Math.round(fuelPercent());
  const full = pct >= 100;
  const canPay = G.bankPoints >= REFUEL_PRICE;
  const refuel = () => {
    if (full || !pay(REFUEL_PRICE)) return;
    G.fuelM = FUEL_RANGE_M;
    G.limpMode = false;
    playSfx('refuel');
    saveEco();
    reportDailyQuestAction('refuel');
    renderFuelMenu({ message: t('stopFilled') });
  };
  const leave = () => {
    if (G.fuelM > 0) closeOverlayToGame();
    else goLimp(opts.viaTow ? t('stopLimpTow') : t('stopLimpTo'));
  };

  openModal(
    {
      title: t('stopFuel'),
      kicker: opts.viaTow ? t('stopFuelTow') : t('stopFuelExit'),
      icon: <Fuel className="size-5" />,
      aside: bank(),
      body: (
        <>
          {opts.message ? <SettingCallout tone="ok" message={opts.message} /> : null}
          <div className="grid grid-cols-2 gap-2.5">
            <Card className="px-3.5 py-3">
              <div className="text-xs text-muted-foreground">{t('stopTank')}</div>
              <div
                className={cn(
                  'mt-0.5 font-mono text-lg font-semibold tabular-nums',
                  pct < 20 ? 'text-destructive' : 'text-foreground'
                )}
              >
                {pct}%
              </div>
            </Card>
            <Card className="px-3.5 py-3">
              <div className="text-xs text-muted-foreground">{t('stopRange')}</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-foreground">
                {meters(G.fuelM)}
              </div>
            </Card>
          </div>
          {!canPay && !full ? (
            <SettingCallout
              tone="err"
              message={t('notEnough', { amount: rubles(shortfall(REFUEL_PRICE, G.bankPoints)) })}
            />
          ) : null}
        </>
      ),
      actions: (
        <>
          <Button
            variant="default"
            size="lg"
            className="w-full"
            data-silent="1"
            disabled={!canPay || full}
            onClick={refuel}
          >
            {full ? t('stopTankFull') : t('stopFillFull', { price: REFUEL_PRICE })}
          </Button>
          {exitButton(leave)}
        </>
      ),
    },
    { onBack: leave }
  );
}

function towToFuelStop(): void {
  track('fuelTowCalls');
  G.playerS += 120;
  G.roads.step(0);
  G.laneOffset = stopLane(G.playerS);
  G.lateralVelocity = 0;
  syncStopTrack();
  G.speed = 0;
  G.accidentCooldown = 2.0;
  saveEco();
  renderFuelMenu({ viaTow: true });
}

export function openFuelEmpty(): void {
  if (G.uiModal || G.ended) return;
  G.speed = 0;
  releaseAll();
  const canPay = G.bankPoints >= TOW_PRICE;
  const towTokens = getTowTokens();

  openModal({
    title: t('stopEmptyTitle'),
    kicker: t('stopEmptyKicker'),
    icon: <Fuel className="size-5" />,
    aside: bank(),
    body: (
      <>
        <SettingNote>{t('stopRefuelCost', { price: REFUEL_PRICE })}</SettingNote>
        {towTokens > 0 ? <SettingCallout tone="ok" message={t('stopTowTokenCount', { count: towTokens })} /> : null}
        {!canPay ? (
          <SettingCallout
            tone="err"
            message={t('stopTowShort', { amount: rubles(shortfall(TOW_PRICE, G.bankPoints)) })}
          />
        ) : null}
      </>
    ),
    actions: (
      <>
        <Button
          id="fuel-tow"
          variant="default"
          size="lg"
          className="w-full"
          disabled={!canPay}
          onClick={() => {
            if (pay(TOW_PRICE)) towToFuelStop();
          }}
        >
          <Truck />
          <span>{t('stopTowToFuel', { price: TOW_PRICE })}</span>
        </Button>
        {towTokens > 0 ? (
          <Button
            variant="outline"
            className="w-full"
            onClick={() => {
              if (consumeTowToken()) towToFuelStop();
            }}
          >
            <Truck />
            <span>{t('stopTowTokenFree')}</span>
          </Button>
        ) : null}
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => {
            track('fuelTowRefusals');
            goLimp(t('stopLimpTo'));
          }}
        >
          {t('stopRefuseTow', { speed: LIMP_MAX_SPEED })}
        </Button>
      </>
    ),
  });
}

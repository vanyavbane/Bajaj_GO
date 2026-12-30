/* =========================================================================
 * ЭКОНОМИКА: МЕНЮ ОСТАНОВОК И ПУСТОЙ БАК — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * АЗС, СТО (замена деталей), тюнинг на остановке и пустой бак (эвакуатор).
 * ========================================================================= */
import { CircleDot, Droplet, Filter, Fuel, Truck, Wrench, Zap } from 'lucide-react';
import { StatChip } from '@/ui/components/StatChip.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { Progress } from '@/ui/components/ui/progress.js';
import { cn } from '@/ui/lib/cn.js';
import { SettingCallout, SettingNote } from '@/ui/settings/shared.js';
import { playSfx } from '../audio/sfx.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import {
  getBikeEffectiveStats,
  getUpgradePrice,
  getUpgradePurchased,
  hasUpgradeInstalled,
  purchaseUpgrade,
  selectedBike,
} from '../catalog.js';
import { tuningCatalog } from '../catalogData.js';
import { releaseAll } from '../controls/held.js';
import { reportDailyQuestAction } from '../dailyQuests.js';
import { meters, rubles, shortfall } from '../engine/economy/money.js';
import type { BikeStats, TuningUpgrade } from '../game-state.d.ts';
import { t } from '../i18n/index.js';
import { bikeName } from '../i18n/world.js';
import { track } from '../playerStats.js';
import { consumeFreeTuningToken, consumeTowToken, getFreeTuningTokens, getTowTokens } from '../seasonPass.js';
import { G } from '../state.js';
import { pay } from '../wallet.js';
import {
  FUEL_RANGE_M,
  LIMP_MAX_SPEED,
  REFUEL_PRICE,
  TOW_PRICE,
  WEAR_LABELS,
  WEAR_PARTS,
  type WearPart,
} from './catalog.js';
import { closeOverlayToGame, exitButton, openModal, showEcoToast } from './overlay.js';
import { spawnEmergencyFuelStop, stopLane, syncStopTrack } from './stops/index.js';
import { eco, fuelPercent, saveEco, servicePrice, wearLeftPct } from './store.js';

const bank = () => <StatChip label={t('balance')} value={rubles(G.bankPoints)} />;

function WearIcon({ part }: { part: WearPart }) {
  if (part === 'oil') return <Droplet className="size-4 text-muted-foreground" />;
  if (part === 'plugs') return <Zap className="size-4 text-muted-foreground" />;
  if (part === 'filter') return <Filter className="size-4 text-muted-foreground" />;
  return <CircleDot className="size-4 text-muted-foreground" />;
}

export function openStopMenu(exit: { type: string }): void {
  if (exit.type === 'fuel') renderFuelMenu();
  else if (exit.type === 'sto') renderServiceMenu();
  else renderStopTuning();
}

/* ---------- АЗС ---------- */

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

function renderFuelMenu(opts: FuelMenuOptions = {}): void {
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

/* ---------- СТО ---------- */

function renderServiceMenu(message = ''): void {
  const bike = selectedBike();

  openModal(
    {
      title: t('stopSto'),
      kicker: t('stopStoExit', { bike: bikeName(bike) }),
      icon: <Wrench className="size-5" />,
      aside: bank(),
      body: (
        <>
          {message ? <SettingCallout tone="ok" message={message} /> : null}
          <div className="flex flex-col gap-2">
            {WEAR_PARTS.map((part) => {
              const price = servicePrice(part);
              const needed = eco.wear[part] >= 300;
              const canPay = G.bankPoints >= price;
              const pct = wearLeftPct(part);
              return (
                <Card key={part} className="flex flex-col gap-2 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <WearIcon part={part} />
                      <span>{t(WEAR_LABELS[part])}</span>
                    </span>
                    {needed ? (
                      <Button
                        size="sm"
                        variant="default"
                        disabled={!canPay}
                        data-silent="1"
                        onClick={() => replacePart(part)}
                      >
                        {t('stopReplace', { price: rubles(price) })}
                      </Button>
                    ) : (
                      <Badge variant="good">{t('stopNormal')}</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Progress value={pct} tone={pct < 40 ? 'signal' : 'accent'} />
                    <span className="w-9 text-right font-mono text-xs tabular-nums text-muted-foreground">
                      {Math.round(pct)}%
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      ),
      actions: exitButton(),
    },
    { onBack: closeOverlayToGame }
  );
}

function replacePart(part: WearPart): void {
  const price = servicePrice(part);
  if (eco.wear[part] < 300 || !pay(price)) return;
  eco.wear[part] = 0;
  playSfx('repair');
  saveEco();
  track('stoRepairs');
  renderServiceMenu(t('stopPartLikeNew', { part: t(WEAR_LABELS[part]) }));
}

/* ---------- Тюнинг на остановке ---------- */

function renderStopTuning(message = '', tone: 'ok' | 'err' = 'ok'): void {
  const bike = selectedBike();
  const eff = getBikeEffectiveStats(bike.id);
  const freeTokens = getFreeTuningTokens();

  openModal(
    {
      title: t('stopTuningTitle'),
      kicker: t('stopTuningExit', { bike: bikeName(bike), speed: eff.maxSpeed }),
      icon: <Wrench className="size-5" />,
      aside: bank(),
      body: (
        <>
          {message ? <SettingCallout tone={tone} message={message} /> : null}
          {freeTokens > 0 ? (
            <SettingCallout tone="ok" message={t('stopFreeTuningNote', { count: freeTokens })} />
          ) : null}
          <div className="flex flex-col gap-2">
            {tuningCatalog.map((upg) => {
              const price = getUpgradePrice(bike, upg);
              const purchased = getUpgradePurchased(bike.id, upg.id);
              const installed = hasUpgradeInstalled(bike.id, upg.id);
              const ready = purchased >= upg.neededCount;
              return (
                <Card key={upg.id} className={cn('flex flex-col gap-2 p-3.5', installed && 'border-ok/35')}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-foreground">{t(upg.name)}</div>
                      <div className="text-xs text-muted-foreground">
                        {upgradeEffect(upg)} · {rubles(price)}
                      </div>
                    </div>
                    <Badge variant={ready || installed ? 'good' : 'default'}>
                      {ready
                        ? t('garageInstallReady')
                        : installed
                          ? t('stopInstalled')
                          : t('garageBuyCounter', { a: purchased, b: upg.neededCount })}
                    </Badge>
                  </div>
                  <p className="m-0 text-xs text-muted-foreground">{ready ? t('garageInstallHint') : t(upg.desc)}</p>
                  <div>
                    {freeTokens > 0 ? (
                      <Button
                        size="sm"
                        variant="default"
                        disabled={ready}
                        data-silent="1"
                        onClick={() => buyUpgrade(bike, upg)}
                      >
                        {t('stopFree')}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="default"
                        disabled={ready || G.bankPoints < price}
                        data-silent="1"
                        onClick={() => buyUpgrade(bike, upg)}
                      >
                        {t('stopBuyShort')}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      ),
      actions: exitButton(),
    },
    { onBack: closeOverlayToGame }
  );
}

function upgradeEffect({ speedBonus, accelMult, brakeMult }: TuningUpgrade): string {
  const percent = (part: number) => ({ n: Math.round(part * 100) });
  if (accelMult) return t('upgAccel', percent(accelMult));
  if (brakeMult) return t('upgBraking', percent(brakeMult));
  return `${speedBonus < 0 ? '−' : '+'}${Math.abs(speedBonus)} ${t('unitKmh')}`;
}

function buyUpgrade(bike: BikeStats, upg: TuningUpgrade): void {
  const bought = purchaseUpgrade(bike, upg, () => getFreeTuningTokens() > 0 && consumeFreeTuningToken());
  if (!bought.ok) {
    renderStopTuning(
      t('stopNotEnoughFor', { amount: rubles('missing' in bought ? bought.missing : 0), name: t(upg.name) }),
      'err'
    );
    return;
  }
  playSfx('purchase');
  syncVehicleAndCameraVisibility(true);
  const count = getUpgradePurchased(bike.id, upg.id);
  renderStopTuning(t('garageBoughtCounter', { name: t(upg.name), a: count, b: upg.neededCount }));
}

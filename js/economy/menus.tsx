/* =========================================================================
 * ЭКОНОМИКА: МЕНЮ ОСТАНОВОК (СТО И ТЮНИНГ) — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Маршрутизатор openStopMenu + СТО (замена расходников) и тюнинг на съезде.
 * Меню АЗС и пустого бака вынесены в fuelMenu.tsx.
 * ========================================================================= */
import { CircleDot, Droplet, Filter, Wrench, Zap } from 'lucide-react';
import { StatChip } from '@/ui/components/StatChip.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { Progress } from '@/ui/components/ui/progress.js';
import { cn } from '@/ui/lib/cn.js';
import { SettingCallout } from '@/ui/settings/shared.js';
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
import { rubles } from '../engine/economy/money.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import type { BikeStats, TuningUpgrade } from '../game-state.d.ts';
import { t } from '../i18n/index.js';
import { bikeName } from '../i18n/world.js';
import { track } from '../playerStats.js';
import { consumeFreeTuningToken, getFreeTuningTokens } from '../seasonPass.js';
import { G } from '../state.js';
import { pay } from '../wallet.js';
import { WEAR_LABELS, WEAR_PARTS, type WearPart } from './catalog.js';
import { openFuelEmpty, renderFuelMenu } from './fuelMenu.js';
import { closeOverlayToGame, exitButton, openModal } from './overlay.js';
import { eco, saveEco, servicePrice, wearLeftPct } from './store.js';

export { openFuelEmpty };

const bank = () => <StatChip label={t('balance')} value={rubles(G.bankPoints)} />;

function WearIcon({ part }: { part: WearPart }) {
  if (part === 'oil') return <Droplet className="size-4 text-muted-foreground" />;
  if (part === 'plugs') return <Zap className="size-4 text-muted-foreground" />;
  if (part === 'filter') return <Filter className="size-4 text-muted-foreground" />;
  return <CircleDot className="size-4 text-muted-foreground" />;
}

export function openStopMenu(exit: { type: string }): void {
  if (isWalkerBike(selectedBike())) return;
  if (exit.type === 'fuel') renderFuelMenu();
  else if (exit.type === 'sto') renderServiceMenu();
  else renderStopTuning();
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
                    <Badge variant={installed || ready ? 'good' : 'default'}>
                      {installed
                        ? t('stopInstalled')
                        : ready
                          ? t('garageInstallReady')
                          : t('garageBuyCounter', { a: purchased, b: upg.neededCount })}
                    </Badge>
                  </div>
                  <p className="m-0 text-xs text-muted-foreground">
                    {!installed && ready ? t('garageInstallHint') : t(upg.desc)}
                  </p>
                  <div>
                    {installed ? (
                      <Button size="sm" variant="secondary" disabled>
                        {t('stopInstalled')}
                      </Button>
                    ) : freeTokens > 0 ? (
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

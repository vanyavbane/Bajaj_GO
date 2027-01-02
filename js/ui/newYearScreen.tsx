/* =========================================================================
 * UI: НОВОГОДНИЙ МЕШОК И ЗИМНЕЕ НАСТРОЕНИЕ — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Коллекция из 12 российских новогодних вкусностей и зимних находок,
 * переключатель снега/праздничного режима и бонус за полную коллекцию.
 * ========================================================================= */
import { Gift, Snowflake, Sparkles } from 'lucide-react';
import { StatChip } from '@/ui/components/StatChip.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { Progress } from '@/ui/components/ui/progress.js';
import { SettingSwitch } from '@/ui/components/ui/switch.js';
import { cn } from '@/ui/lib/cn.js';
import { playSfx } from '../audio/sfx.js';
import { rubles } from '../engine/economy/money.js';
import {
  canClaimNewYearBonus,
  countUniqueNewYear,
  NEW_YEAR_COLLECTION_BONUS,
  NEW_YEAR_TREATS,
  type NewYearTier,
} from '../engine/world/newYear.js';
import { type Key, t } from '../i18n/index.js';
import { claimNewYearCollectionBonus, getNewYearBag, newYearSignal, setNewYearEnabled } from '../newYear/store.js';
import { G } from '../state.js';
import { walletSignal } from '../wallet.js';
import { registerScreenRedraw, showReactPage } from './screen.js';
import { showToast } from './toast.js';
import { useStoreSnapshot } from './useStore.js';

const TIER_KEY: Record<NewYearTier, Key> = {
  cozy: 'nyTierCozy',
  treat: 'nyTierTreat',
  festive: 'nyTierFestive',
};

function NewYearAside() {
  const balance = useStoreSnapshot(walletSignal, () => G.bankPoints);
  return <StatChip label={t('balance')} value={rubles(balance)} />;
}

function NewYearView() {
  const bag = useStoreSnapshot(newYearSignal, getNewYearBag);
  const unique = countUniqueNewYear(bag);
  const totalTypes = NEW_YEAR_TREATS.length;
  const pct = Math.round((unique / totalTypes) * 100);
  const canClaim = canClaimNewYearBonus(bag);

  const claimBonus = () => {
    if (!claimNewYearCollectionBonus()) return;
    playSfx('purchase');
    showToast({
      kicker: t('nyEventTitle'),
      title: t('nyBonusClaimedToast', { reward: rubles(NEW_YEAR_COLLECTION_BONUS) }),
    });
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <Card className="flex flex-col gap-3.5 border-amber-400/30 bg-card/85 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-amber-400/30 bg-amber-400/10 text-amber-300">
              <Snowflake className="size-5" />
            </span>
            <div>
              <h2 className="m-0 text-base font-bold text-foreground">{t('nyGreetingTitle')}</h2>
              <p className="mt-0.5 mb-0 text-xs text-muted-foreground">{t('nyGreetingSubtitle')}</p>
            </div>
          </div>

          <SettingSwitch
            label={t('nySnowToggle')}
            checked={bag.enabled}
            onCheckedChange={(checked) => {
              setNewYearEnabled(checked);
            }}
            className="py-2"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-foreground">
              {t('nyProgressLabel', { found: unique, total: totalTypes })}
            </span>
            <span className="font-mono text-muted-foreground">
              {t('nyTotalCollected', { count: bag.totalCollected })}
            </span>
          </div>
          <Progress value={pct} tone={unique >= totalTypes ? 'accent' : 'signal'} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/40 px-3 py-2.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Gift className="size-4 shrink-0 text-amber-300" />
            <span>
              {bag.collectionBonusClaimed
                ? t('nyBonusAlreadyClaimed')
                : t('nyBonusHint', { total: totalTypes, reward: rubles(NEW_YEAR_COLLECTION_BONUS) })}
            </span>
          </div>
          {canClaim ? (
            <Button size="sm" variant="default" onClick={claimBonus}>
              <Sparkles className="size-3.5" />
              <span>{t('nyBonusClaimBtn', { reward: rubles(NEW_YEAR_COLLECTION_BONUS) })}</span>
            </Button>
          ) : bag.collectionBonusClaimed ? (
            <Badge variant="good">{t('questsDone')}</Badge>
          ) : null}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {NEW_YEAR_TREATS.map((item) => {
          const count = bag.counts[item.id] ?? 0;
          const found = count > 0;
          return (
            <Card
              key={item.id}
              className={cn(
                'flex flex-col justify-between gap-2.5 p-3.5 transition-colors',
                found ? 'border-amber-400/25 bg-card/85' : 'border-border/60 bg-card/45 opacity-75'
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'grid size-10 shrink-0 place-items-center rounded-xl border border-border/70 bg-muted text-xl',
                      !found && 'grayscale opacity-50'
                    )}
                  >
                    {item.emoji}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-foreground">{t(item.nameKey)}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <Badge variant={item.tier === 'festive' ? 'warn' : found ? 'good' : 'default'}>
                        {t(TIER_KEY[item.tier])}
                      </Badge>
                      {found ? <span className="font-mono text-xs text-muted-foreground">×{count}</span> : null}
                    </div>
                  </div>
                </div>
              </div>

              <p className="m-0 text-xs leading-relaxed text-muted-foreground">{t(item.descKey)}</p>

              <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/50 pt-2 font-mono text-[11px] text-muted-foreground">
                <span className="text-foreground" title={t('money')}>
                  +{rubles(item.rewardRubles)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span>
                    +{item.scoreBonus} {t('unitPts')}
                  </span>
                  {item.fuelBonusFrac > 0 ? (
                    <span title={t('hudFuel')}>· ⛽ +{Math.round(item.fuelBonusFrac * 100)}%</span>
                  ) : null}
                </span>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export function renderNewYearScreen(onBack: () => void): void {
  registerScreenRedraw(() => renderNewYearScreen(onBack));
  showReactPage('newYear', {
    title: t('nyEventTitle'),
    crumb: t('menu'),
    onBack,
    aside: <NewYearAside />,
    body: <NewYearView />,
  });
}

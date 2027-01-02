/* =========================================================================
 * UI: СЕЗОННЫЙ ПРОПУСК — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * 21 уровень за пробег сезона, сетка наград месяца и прогресс до
 * следующего. Достигнутые награды забираются вручную нажатием.
 * ========================================================================= */
import { Truck, Wrench } from 'lucide-react';
import { RichText } from '@/ui/components/RichText.js';
import { StatChip } from '@/ui/components/StatChip.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Card } from '@/ui/components/ui/card.js';
import { Progress } from '@/ui/components/ui/progress.js';
import { cn } from '@/ui/lib/cn.js';
import { stickerName } from '../customization/catalog.js';
import { stickerDataUrl } from '../customization/textures.js';
import { meters, rubles } from '../engine/economy/money.js';
import {
  SEASON_PASS_LEVEL_DISTANCES,
  SEASON_PASS_LEVELS,
  type SeasonRewardItem,
} from '../engine/economy/seasonPass.js';
import { getLocale, localeInfo, t } from '../i18n/index.js';
import { getSeasonSticker } from '../seasonCosmetics.js';
import {
  claimSeasonReward,
  flushSeasonMonthNotice,
  getSeasonPass,
  seasonPassSignal,
  syncSeasonMonth,
} from '../seasonPass.js';
import { registerScreenRedraw, showReactPage } from './screen.js';
import { useStoreSnapshot } from './useStore.js';

function RewardItemRow({ item }: { item: SeasonRewardItem }) {
  if (item.kind === 'money') {
    return (
      <span className="flex items-center gap-2.5 rounded-sm border border-border/60 bg-background/50 px-2.5 py-1.5">
        <span
          className="grid size-8 shrink-0 place-items-center rounded-sm bg-card font-mono text-base font-bold text-signal"
          aria-hidden="true"
        >
          ₽
        </span>
        <span className="flex min-w-0 flex-col">
          <b className="truncate text-xs font-bold text-foreground">{rubles(item.amount)}</b>
          <small className="text-[11px] text-muted-foreground">{t('money')}</small>
        </span>
      </span>
    );
  }
  if (item.kind === 'tuning') {
    return (
      <span className="flex items-center gap-2.5 rounded-sm border border-border/60 bg-background/50 px-2.5 py-1.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-sm bg-card text-primary" aria-hidden="true">
          <Wrench className="size-4" />
        </span>
        <span className="flex min-w-0 flex-col">
          <b className="truncate text-xs font-bold text-foreground">{t('tuning')}</b>
          <small className="text-[11px] text-muted-foreground">{t('freeOfCharge')}</small>
        </span>
      </span>
    );
  }
  if (item.kind === 'tow') {
    return (
      <span className="flex items-center gap-2.5 rounded-sm border border-border/60 bg-background/50 px-2.5 py-1.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-sm bg-card text-ok" aria-hidden="true">
          <Truck className="size-4" />
        </span>
        <span className="flex min-w-0 flex-col">
          <b className="truncate text-xs font-bold text-foreground">{t('towToken')}</b>
          <small className="text-[11px] text-muted-foreground">{t('freeTow')}</small>
        </span>
      </span>
    );
  }
  const src = stickerDataUrl(item.id, 64);
  const sticker = getSeasonSticker(item.id);
  return (
    <span className="flex items-center gap-2.5 rounded-sm border border-border/60 bg-background/50 px-2.5 py-1.5">
      {src ? <img src={src} alt="" className="size-8 shrink-0 rounded-sm bg-card object-contain p-0.5" /> : null}
      <span className="flex min-w-0 flex-col">
        <b className="truncate text-xs font-bold text-foreground">{sticker ? stickerName(sticker) : item.id}</b>
        <small className="text-[11px] text-muted-foreground">{t('sticker')}</small>
      </span>
    </span>
  );
}

const resetLabel = (at: Date | null): string =>
  at?.toLocaleDateString(localeInfo(getLocale()).intl, { day: 'numeric', month: 'long', year: 'numeric' }) ??
  t('seasonMonthEnd');

function seasonPeriodLabel(at: Date | null): string | null {
  if (!at) return null;
  const raw = at.toLocaleDateString(localeInfo(getLocale()).intl, { month: 'long', year: 'numeric' });
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : null;
}

function SeasonPassAside() {
  const data = useStoreSnapshot(seasonPassSignal, getSeasonPass);
  return <StatChip label={t('level')} value={`${data.level} / ${SEASON_PASS_LEVELS}`} />;
}

function SeasonPassView() {
  const data = useStoreSnapshot(seasonPassSignal, getSeasonPass);
  const period = seasonPeriodLabel(data.seasonDate);
  const nextText = data.completed ? t('maxLevel') : `${meters(data.progressM)} / ${meters(data.levelNeedM)}`;
  const leftLabel = String(data.level);
  const rightLabel = data.nextLevel == null ? 'MAX' : String(data.nextLevel);

  const handleClaim = (level: number) => {
    claimSeasonReward(level);
  };

  return (
    <div className="flex flex-col gap-5">
      <Card className="grid gap-4 p-5 sm:grid-cols-[1fr_minmax(220px,300px)] sm:items-center">
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="m-0 text-xs font-medium text-muted-foreground">{t('seasonDistance')}</p>
            {period ? <Badge variant="default">{period}</Badge> : null}
            {data.claimableCount > 0 ? (
              <Badge variant="warn">
                {t('claim')}: {data.claimableCount}
              </Badge>
            ) : null}
          </div>
          <div className="flex items-baseline gap-2">
            <b className="font-mono text-4xl font-semibold leading-none tabular-nums text-foreground">{data.level}</b>
            <span className="text-sm text-muted-foreground">{t('seasonOf', { n: SEASON_PASS_LEVELS })}</span>
          </div>
          <p className="m-0 font-mono text-sm font-medium tabular-nums text-foreground">{nextText}</p>
          <div className="flex items-center gap-2.5">
            <span className="w-7 font-mono text-xs font-medium text-muted-foreground">{leftLabel}</span>
            <Progress value={data.progressPct} tone="signal" ariaLabel={t('seasonProgressAria')} />
            <span className="w-8 text-right font-mono text-xs font-medium text-muted-foreground">{rightLabel}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-muted-foreground">
            <span>
              <RichText k="seasonReset" params={{ label: resetLabel(data.resetAt) }} />
            </span>
            {data.freeTuningTokens > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                <Badge variant="good">{t('tuning')}</Badge>
                <span>
                  {t('seasonFreeTuning')}: <b className="text-foreground">{data.freeTuningTokens}</b>
                </span>
              </span>
            ) : null}
            {data.towTokens > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                <Badge variant="good">{t('seasonTow')}</Badge>
                <span>
                  {t('seasonTowTokens')}: <b className="text-foreground">{data.towTokens}</b>
                </span>
              </span>
            ) : null}
          </div>
        </div>
        <p className="m-0 rounded-md border border-border bg-muted px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
          {t('seasonNote')}
        </p>
      </Card>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(235px,1fr))] gap-3">
        {data.rewards.map((reward) => {
          const { claimable, claimed } = reward;
          const status = claimed
            ? t('received')
            : claimable
              ? t('claim')
              : meters(SEASON_PASS_LEVEL_DISTANCES[reward.level - 1]);

          return (
            <Card
              key={reward.level}
              role={claimable ? 'button' : undefined}
              tabIndex={claimable ? 0 : undefined}
              title={claimable ? t('claimTooltip') : undefined}
              onClick={claimable ? () => handleClaim(reward.level) : undefined}
              onKeyDown={
                claimable
                  ? (event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      handleClaim(reward.level);
                    }
                  : undefined
              }
              className={cn(
                'sp-card flex flex-col gap-2.5 p-3.5 transition-colors',
                claimed && 'border-signal-line/60 bg-signal-dim/70',
                claimable &&
                  'cursor-pointer border-signal bg-signal-dim hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                !claimed && !claimable && 'opacity-65 saturate-75'
              )}
            >
              <header className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-medium text-muted-foreground">
                  {t('levelN', { n: reward.level })}
                </span>
                <Badge variant={claimable ? 'warn' : claimed ? 'good' : 'default'}>{status}</Badge>
              </header>
              <div className="flex flex-col gap-1.5">
                {reward.items.map((item) => {
                  const itemKey =
                    item.kind === 'sticker'
                      ? `sticker-${item.id}`
                      : item.kind === 'money'
                        ? `money-${item.amount}`
                        : item.kind;
                  return <RewardItemRow key={`${reward.level}-${itemKey}`} item={item} />;
                })}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export function renderSeasonPass(onBack: () => void): void {
  syncSeasonMonth();
  flushSeasonMonthNotice();
  registerScreenRedraw(() => renderSeasonPass(onBack));
  showReactPage('seasonPass', {
    title: t('seasonPass'),
    crumb: t('season'),
    onBack,
    aside: <SeasonPassAside />,
    body: <SeasonPassView />,
  });
}

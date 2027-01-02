/* =========================================================================
 * UI: ДОСТИЖЕНИЯ — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Сетка достижений с уровнями I–V и прогрессом до следующего.
 * Расчёт уровней и процентов берётся из js/engine/progress/achievements.ts.
 * ========================================================================= */
import { StatChip } from '@/ui/components/StatChip.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Card } from '@/ui/components/ui/card.js';
import { Progress } from '@/ui/components/ui/progress.js';
import { cn } from '@/ui/lib/cn.js';
import { runDistance } from '../engine/economy/money.js';
import { type AchievementSnapshot, type AchievementUnit, achievementRoman } from '../engine/progress/achievements.js';
import { ACHIEVEMENT_KEYS } from '../i18n/achievementKeys.js';
import { t } from '../i18n/index.js';
import { getAchievementSnapshots, getAchievementsSummary, playerStatsSignal } from '../playerStats.js';
import { registerScreenRedraw, showReactPage } from './screen.js';
import { useStoreSnapshot } from './useStore.js';

function valueText(unit: AchievementUnit | undefined, value: number): string {
  if (unit === 'm') return runDistance(value / 1000);
  if (unit === 'kmh') return `${Math.round(value)} ${t('hudSpeedUnit')}`;
  if (unit === 's') return `${Math.floor(value)} ${t('unitSec')}`;
  return `${Math.floor(value)}`;
}

function AchievementProgress({ item }: { item: AchievementSnapshot }) {
  if (item.singleStep) {
    return (
      <div className="mt-auto pt-1">
        <Badge variant={item.done ? 'good' : 'default'}>{item.done ? t('opened') : t('notOpened')}</Badge>
      </div>
    );
  }

  const text =
    item.done || item.nextThreshold === null
      ? `${valueText(item.unit, item.value)} · ${t('achMax')}`
      : `${valueText(item.unit, item.value)} / ${valueText(item.unit, item.nextThreshold)}`;

  return (
    <div className="mt-auto flex flex-col gap-1.5 pt-1.5">
      {item.level > 0 ? (
        <span className="text-xs font-medium text-signal">
          {t('levelRoman', { roman: achievementRoman(item.level) })}
        </span>
      ) : null}
      <Progress value={item.progressPct} tone={item.done || item.level > 0 ? 'signal' : 'accent'} />
      <div className="font-mono text-xs tabular-nums text-muted-foreground">{text}</div>
    </div>
  );
}

function AchievementsAside() {
  const summary = useStoreSnapshot(playerStatsSignal, getAchievementsSummary);
  return <StatChip label={t('achOpened')} value={`${summary.opened} / ${summary.total}`} />;
}

function AchievementsView() {
  const items = useStoreSnapshot(playerStatsSignal, getAchievementSnapshots);
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
      {items.map((item) => {
        const keys = ACHIEVEMENT_KEYS[item.id];
        return (
          <Card
            key={item.id}
            className={cn(
              'ach-card flex min-w-0 gap-3.5 p-4 transition-colors',
              (item.done || item.inProgress) && 'border-signal-line bg-signal-dim',
              item.locked && 'opacity-65 saturate-75'
            )}
          >
            <div
              className="grid size-11 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-xl leading-none"
              aria-hidden="true"
            >
              {item.icon}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h3 className="m-0 text-sm font-semibold tracking-tight text-foreground">{t(keys.title)}</h3>
              <p className="m-0 text-xs leading-relaxed text-muted-foreground">{t(keys.description)}</p>
              <AchievementProgress item={item} />
            </div>
          </Card>
        );
      })}
    </div>
  );
}

export function renderAchievements(onBack: () => void): void {
  registerScreenRedraw(() => renderAchievements(onBack));
  showReactPage('achievements', {
    title: t('achTitle'),
    onBack,
    aside: <AchievementsAside />,
    body: <AchievementsView />,
  });
}

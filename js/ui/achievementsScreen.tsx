/* =========================================================================
 * UI: ДОСТИЖЕНИЯ — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Сетка достижений с уровнями I–V и прогрессом до следующего.
 * ========================================================================= */
import { StatChip } from '@/ui/components/StatChip.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Card } from '@/ui/components/ui/card.js';
import { Progress } from '@/ui/components/ui/progress.js';
import { cn } from '@/ui/lib/cn.js';
import { runDistance } from '../engine/economy/money.js';
import { ACHIEVEMENTS, type Achievement } from '../engine/progress/achievements.js';
import { ACHIEVEMENT_KEYS } from '../i18n/achievementKeys.js';
import { t } from '../i18n/index.js';
import { levelOf, openAchievements, playerStats } from '../playerStats.js';
import { registerScreenRedraw, showReactPage } from './screen.js';

export const achievementRoman = (level: number): string => ['—', 'I', 'II', 'III', 'IV', 'V'][level];

function valueText({ unit }: Achievement, value: number): string {
  if (unit === 'm') return runDistance(value / 1000);
  if (unit === 'kmh') return `${Math.round(value)} ${t('hudSpeedUnit')}`;
  if (unit === 's') return `${Math.floor(value)} ${t('unitSec')}`;
  return `${Math.floor(value)}`;
}

function AchievementProgress({ def, level }: { def: Achievement; level: number }) {
  const { levels } = def;
  if (levels.length === 1) {
    return (
      <div className="mt-auto pt-1">
        <Badge variant={level ? 'good' : 'default'}>{level ? t('opened') : t('notOpened')}</Badge>
      </div>
    );
  }
  const value = def.value(playerStats);
  const done = level === levels.length;
  const from = levels[level - 1] ?? 0;
  const pct = done ? 100 : ((value - from) / (levels[level] - from)) * 100;
  const text = done
    ? `${valueText(def, value)} · ${t('achMax')}`
    : `${valueText(def, value)} / ${valueText(def, levels[level])}`;

  return (
    <div className="mt-auto flex flex-col gap-1.5 pt-1.5">
      {level > 0 ? (
        <span className="text-xs font-medium text-signal">{t('levelRoman', { roman: achievementRoman(level) })}</span>
      ) : null}
      <Progress value={pct} tone={done || level > 0 ? 'signal' : 'accent'} />
      <div className="font-mono text-xs tabular-nums text-muted-foreground">{text}</div>
    </div>
  );
}

function AchievementsView() {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
      {ACHIEVEMENTS.map((def) => {
        const level = levelOf(def.id);
        const done = level === def.levels.length;
        const inProgress = level > 0 && !done;
        const locked = level === 0;
        const keys = ACHIEVEMENT_KEYS[def.id];
        return (
          <Card
            key={def.id}
            className={cn(
              'ach-card flex min-w-0 gap-3.5 p-4 transition-colors',
              (done || inProgress) && 'border-signal-line bg-signal-dim',
              locked && 'opacity-65 saturate-75'
            )}
          >
            <div
              className="grid size-11 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-xl leading-none"
              aria-hidden="true"
            >
              {def.icon}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h3 className="m-0 text-sm font-semibold tracking-tight text-foreground">
                {keys ? t(keys.title) : def.title}
              </h3>
              <p className="m-0 text-xs leading-relaxed text-muted-foreground">
                {keys ? t(keys.description) : def.description}
              </p>
              <AchievementProgress def={def} level={level} />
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
    aside: <StatChip label={t('achOpened')} value={`${openAchievements()} / ${ACHIEVEMENTS.length}`} />,
    body: <AchievementsView />,
  });
}

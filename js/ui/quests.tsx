/* =========================================================================
 * UI: ЕЖЕДНЕВНЫЕ ЗАДАНИЯ — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Серия дней, живой таймер до 00:00, три карточки заданий с прогресс-барами
 * и кнопками получения награды, недельный прогресс и бонус за вход.
 * ========================================================================= */
import { Calendar, Clock, Gift, Info, ScrollText, Wrench } from 'lucide-react';
import { useEffect, useState } from 'react';
import { StatChip } from '@/ui/components/StatChip.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { Progress } from '@/ui/components/ui/progress.js';
import { claimDailyLoginBonus, claimDailyQuest, dailyQuestsSignal, getDailyQuestsState } from '../dailyQuests.js';
import { rubles } from '../engine/economy/money.js';
import { type Key, t } from '../i18n/index.js';
import { registerScreenRedraw, showReactPage } from './screen.js';
import { showToast } from './toast.js';
import { useStoreSnapshot } from './useStore.js';

/** Время до ближайшей полночи в ЧЧ:ММ:СС. */
export function timeToMidnight(): string {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const ms = Math.max(0, end.getTime() - now.getTime());
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function CategoryIcon({ category }: { category: 'road' | 'garage' | 'surprise' }) {
  if (category === 'garage') return <Wrench className="size-4 text-muted-foreground" />;
  if (category === 'surprise') return <Info className="size-4 text-muted-foreground" />;
  return <ScrollText className="size-4 text-muted-foreground" />;
}

function QuestsAside() {
  const state = useStoreSnapshot(dailyQuestsSignal, getDailyQuestsState);
  const done = state.quests.filter((q) => q.completed).length;
  return (
    <>
      <StatChip label={t('questsStreak')} value={String(state.streak)} />
      <StatChip label={t('questsDone')} value={`${done}/3`} />
    </>
  );
}

function QuestsNote() {
  const state = useStoreSnapshot(dailyQuestsSignal, getDailyQuestsState);
  const claimable = state.quests.filter((q) => q.completed && !q.claimed).length;
  const rewardTotal = state.quests.reduce((sum, q) => sum + (q.claimed ? 0 : q.def.reward), 0);
  return <>{claimable > 0 ? t('questsClaimableNote', { n: claimable }) : t('questsRewardTotal', { n: rewardTotal })}</>;
}

function QuestsView() {
  const [clockText, setClockText] = useState(timeToMidnight);
  useEffect(() => {
    const id = window.setInterval(() => setClockText(timeToMidnight()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const state = useStoreSnapshot(dailyQuestsSignal, getDailyQuestsState);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-sm font-semibold tracking-tight text-muted-foreground">{t('questsToday')}</h2>
        <Badge variant="default" className="gap-1.5 font-mono">
          <Clock className="size-3.5 text-muted-foreground" />
          <span>{t('questsUntil')}</span>
          <span id="quests-timer">{clockText}</span>
        </Badge>
      </div>

      <div className="flex flex-col gap-3">
        {state.quests.map((entry) => {
          const { def, progress, completed, claimed } = entry;
          const pct = Math.min(100, Math.round((progress / def.target) * 100));
          return (
            <Card key={def.id} className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-secondary">
                    <CategoryIcon category={def.category} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="m-0 text-sm font-semibold text-foreground">{t(def.title as Key)}</h3>
                    <p className="m-0 mt-0.5 text-xs text-muted-foreground">{t(def.desc as Key)}</p>
                  </div>
                </div>
                {completed && !claimed ? (
                  <Button
                    size="sm"
                    variant="default"
                    data-silent="1"
                    onClick={() => {
                      if (claimDailyQuest(def.id)) {
                        showToast({ kicker: t('questsTitle'), title: t('questsRewardToast', { n: def.reward }) });
                      }
                    }}
                  >
                    {t('claim')} · {rubles(def.reward)}
                  </Button>
                ) : (
                  <Badge variant={claimed ? 'good' : 'default'}>
                    {claimed ? t('received') : t('questsInProgress')}
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-3">
                <Progress value={pct} tone={completed ? 'signal' : 'accent'} />
                <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{pct}%</span>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Calendar className="size-4 text-muted-foreground" />
              {t('questsTomorrow')}
            </span>
            <Badge variant={state.weeklyChestAvailable ? 'good' : 'default'}>
              {t('questsWeekProgress', { n: state.weekDays.length })}/7
            </Badge>
          </div>
          <p className="m-0 text-xs leading-relaxed text-muted-foreground">{t('questsTomorrowNote')}</p>
        </Card>

        <Card className="flex flex-col justify-between gap-3 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Gift className="size-4 text-signal" />
            {t('questsLoginBonus')}
          </div>
          {state.loginBonusClaimed ? (
            <p className="m-0 text-xs text-muted-foreground">{t('questsBonusClaimed')}</p>
          ) : (
            <Button
              variant="default"
              size="sm"
              className="self-start"
              onClick={() => {
                if (claimDailyLoginBonus()) {
                  showToast({
                    kicker: t('questsLoginBonus'),
                    title: t('questsRewardToast', { n: state.loginBonusToday }),
                  });
                }
              }}
            >
              {t('questsBonusClaim')} · {rubles(state.loginBonusToday)}
            </Button>
          )}
        </Card>
      </div>
    </div>
  );
}

export function renderQuests(onBack: () => void): void {
  registerScreenRedraw(() => renderQuests(onBack));

  showReactPage('quests', {
    title: t('questsTitle'),
    crumb: t('menu'),
    onBack,
    aside: <QuestsAside />,
    body: <QuestsView />,
    note: <QuestsNote />,
  });
}

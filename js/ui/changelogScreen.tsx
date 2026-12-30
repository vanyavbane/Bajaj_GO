/* =========================================================================
 * UI: ЛОГ ОБНОВЛЕНИЙ (ИЗ КОММИТОВ GIT) — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Показывает реальную историю коммитов, вшитую на этапе сборки (__CHANGELOG__),
 * с группировкой по дням, короткими хешами, деталями и авторами.
 * ========================================================================= */
import { StatChip } from '@/ui/components/StatChip.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Card } from '@/ui/components/ui/card.js';
import { cn } from '@/ui/lib/cn.js';
import { getChangelog, getLatestCommit, markChangelogSeen } from '../changelog.js';
import { type CommitLogEntry, groupChangelogByDate } from '../engine/changelog.js';
import { getLocale, localeInfo, t } from '../i18n/index.js';
import { registerScreenRedraw, showReactPage } from './screen.js';

function formatDay(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  try {
    return new Intl.DateTimeFormat(localeInfo(getLocale()).intl, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(Date.UTC(y, m - 1, d)));
  } catch {
    return isoDate;
  }
}

function CommitCard({ entry }: { entry: CommitLogEntry }) {
  const badge = entry.pr !== undefined ? `PR #${entry.pr}` : `#${entry.hash}`;
  const hasDiff = typeof entry.added === 'number' || typeof entry.removed === 'number';
  const added = entry.added ?? 0;
  const removed = entry.removed ?? 0;

  return (
    <Card className="changelog-card flex flex-col gap-2.5 p-4 transition-colors hover:border-border-strong">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <code
            className={cn(
              'rounded-md border px-2 py-0.5 font-mono text-xs font-medium',
              entry.pr !== undefined
                ? 'border-signal-line bg-signal-dim text-signal'
                : 'border-border bg-secondary text-foreground'
            )}
          >
            {badge}
          </code>
          {entry.time ? (
            <span className="font-mono text-xs text-muted-foreground">
              {entry.time} {t('changelogMsk')}
            </span>
          ) : null}
          {hasDiff ? (
            <span className="flex items-center gap-1.5 font-mono text-xs font-semibold" dir="ltr">
              <span className="text-ok">+{added}</span>
              <span className="text-destructive">−{removed}</span>
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="good">{entry.author}</Badge>
          {entry.coAuthors.map((co) => (
            <Badge key={co} variant="warm">
              {co}
            </Badge>
          ))}
        </div>
      </div>

      <h3 className="m-0 text-sm font-bold leading-snug text-foreground sm:text-base">{entry.subject}</h3>

      {entry.bullets.length > 0 ? (
        <ul className="m-0 flex list-disc flex-col gap-1 pl-4 text-xs leading-relaxed text-muted-foreground">
          {entry.bullets.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

function ChangelogView() {
  const entries = getChangelog();
  const groups = groupChangelogByDate(entries);

  if (entries.length === 0) {
    return (
      <p className="m-0 rounded-md border border-border bg-muted px-3.5 py-2.5 text-xs text-muted-foreground">
        {t('changelogEmpty')}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {groups.map((group) => (
        <section key={group.date} className="flex flex-col gap-2.5">
          <h2 className="m-0 text-sm font-semibold tracking-tight text-muted-foreground">{formatDay(group.date)}</h2>
          <div className="flex flex-col gap-2.5">
            {group.entries.map((entry) => (
              <CommitCard key={entry.hash} entry={entry} />
            ))}
          </div>
        </section>
      ))}
      <p className="m-0 rounded-xl border border-border bg-muted/70 px-4 py-3 text-xs text-muted-foreground">
        {t('changelogCommitsCount', { count: entries.length })}
      </p>
    </div>
  );
}

export function renderChangelog(onBack: () => void): void {
  registerScreenRedraw(() => renderChangelog(onBack));
  markChangelogSeen();
  const latest = getLatestCommit();
  showReactPage('changelog', {
    title: t('changelogTitle'),
    onBack,
    aside: <StatChip label={t('changelogBuild')} value={latest ? `#${latest.hash}` : '—'} />,
    body: <ChangelogView />,
  });
}

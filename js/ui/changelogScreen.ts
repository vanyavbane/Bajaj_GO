/* =========================================================================
 * UI: ЛОГ ОБНОВЛЕНИЙ (ИЗ КОММИТОВ GIT)
 * -------------------------------------------------------------------------
 * Показывает реальную историю коммитов, вшитую на этапе сборки (__CHANGELOG__),
 * с группировкой по дням, короткими хешами, деталями и авторами.
 * ========================================================================= */
import { chip, type Html, html, note, nothing, tag } from '@bajajgo/design';
import { getChangelog, getLatestCommit, markChangelogSeen } from '../changelog.js';
import { type CommitLogEntry, groupChangelogByDate } from '../engine/changelog.js';
import { getLocale, localeInfo, t } from '../i18n/index.js';
import { registerScreenRedraw, showPage } from './screen.js';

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

function commitCard(entry: CommitLogEntry): Html {
  const badge = entry.pr !== undefined ? `PR #${entry.pr}` : `#${entry.hash}`;
  const hasDiff = typeof entry.added === 'number' || typeof entry.removed === 'number';
  const added = entry.added ?? 0;
  const removed = entry.removed ?? 0;
  return html`
    <article class="changelog-card">
      <div class="changelog-head">
        <div class="changelog-meta">
          <code class="changelog-hash ${entry.pr !== undefined ? 'is-pr' : ''}">${badge}</code>
          ${entry.time ? html`<span class="changelog-time">${entry.time} ${t('changelogMsk')}</span>` : nothing}
          ${
            hasDiff
              ? html`<span class="changelog-diff" dir="ltr">
                  <span class="changelog-diff-add">+${added}</span>
                  <span class="changelog-diff-del">−${removed}</span>
                </span>`
              : nothing
          }
        </div>
        <div class="changelog-authors">
          ${tag(entry.author, 'good')}
          ${entry.coAuthors.map((co) => tag(co, 'warm'))}
        </div>
      </div>
      <h3 class="changelog-subject">${entry.subject}</h3>
      ${
        entry.bullets.length > 0
          ? html`<ul class="changelog-bullets">
              ${entry.bullets.map((line) => html`<li>${line}</li>`)}
            </ul>`
          : nothing
      }
    </article>`;
}

export function renderChangelog(onBack: () => void): void {
  registerScreenRedraw(() => renderChangelog(onBack));
  markChangelogSeen();

  const entries = getChangelog();
  const latest = getLatestCommit();
  const groups = groupChangelogByDate(entries);

  const body =
    entries.length === 0
      ? note(t('changelogEmpty'))
      : html`
          <div class="changelog-wrap">
            ${groups.map(
              (group) => html`
                <section class="changelog-day">
                  <h2 class="changelog-day-head">${formatDay(group.date)}</h2>
                  <div class="changelog-list">${group.entries.map(commitCard)}</div>
                </section>`
            )}
            ${note(t('changelogCommitsCount', { count: entries.length }))}
          </div>`;

  showPage('changelog', {
    title: t('changelogTitle'),
    onBack,
    aside: chip({ label: t('changelogBuild'), value: latest ? `#${latest.hash}` : '—' }),
    body,
  });
}

/* =========================================================================
 * ENGINE: ЛОГ ОБНОВЛЕНИЙ ПО КОММИТАМ GIT
 * -------------------------------------------------------------------------
 * Чистые функции (без DOM и Three.js): группировка коммитов по дате
 * и подсчёт новых коммитов с последнего просмотра.
 * ========================================================================= */

export interface CommitLogEntry {
  readonly hash: string;
  readonly pr?: number;
  /** Дата по Москве (YYYY-MM-DD). */
  readonly date: string;
  /** Время по Москве (HH:MM). */
  readonly time?: string;
  /** Добавлено строк в коммите/PR. */
  readonly added?: number;
  /** Удалено строк в коммите/PR. */
  readonly removed?: number;
  readonly author: string;
  readonly coAuthors: readonly string[];
  readonly subject: string;
  readonly bullets: readonly string[];
}

export interface ChangelogDayGroup {
  readonly date: string;
  readonly entries: readonly CommitLogEntry[];
}

/** Группирует коммиты по календарной дате (YYYY-MM-DD), сохраняя порядок от новых к старым. */
export function groupChangelogByDate(entries: readonly CommitLogEntry[]): ChangelogDayGroup[] {
  const groups: { date: string; entries: CommitLogEntry[] }[] = [];
  for (const entry of entries) {
    const last = groups[groups.length - 1];
    if (last && last.date === entry.date) {
      last.entries.push(entry);
    } else {
      groups.push({ date: entry.date, entries: [entry] });
    }
  }
  return groups;
}

/**
 * Сколько новых коммитов вышло после `lastSeenHash`.
 * На первом запуске (`lastSeenHash === null`) возвращает 0, чтобы не шуметь бейджем;
 * после следующего обновления покажет точное число свежих коммитов.
 */
export function countUnreadCommits(entries: readonly CommitLogEntry[], lastSeenHash: string | null): number {
  if (entries.length === 0 || !lastSeenHash) return 0;
  const idx = entries.findIndex((e) => e.hash === lastSeenHash);
  return idx < 0 ? entries.length : idx;
}

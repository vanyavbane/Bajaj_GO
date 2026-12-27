/* =========================================================================
 * ЛОГ ОБНОВЛЕНИЙ: ЧТЕНИЕ ВШИТОЙ ИСТОРИИ КОММИТОВ И ОТМЕТКА ПРОСМОТРА
 * -------------------------------------------------------------------------
 * Список коммитов вшивается на этапе сборки через `__CHANGELOG__`
 * (vite.config.js) — работает полностью офлайн без сетевых запросов.
 * ========================================================================= */
import { type CommitLogEntry, countUnreadCommits } from './engine/changelog.js';
import { readStorage, writeStorage } from './storage.js';

declare const __CHANGELOG__: readonly CommitLogEntry[] | undefined;

const SEEN_KEY = 'bajajGO_seenCommit';

const entries: readonly CommitLogEntry[] =
  typeof __CHANGELOG__ !== 'undefined' && Array.isArray(__CHANGELOG__) ? __CHANGELOG__ : [];

let initialized = false;

/** Все вшитые в сборку коммиты (от новых к старым). */
export function getChangelog(): readonly CommitLogEntry[] {
  return entries;
}

/** Самый свежий коммит текущей сборки (null, если собрано без .git). */
export function getLatestCommit(): CommitLogEntry | null {
  return entries[0] ?? null;
}

/** Сколько новых коммитов вышло с последнего визита (на самом первом визите — 0, запоминает текущий хеш). */
export function getUnreadCommitCount(): number {
  const latest = entries[0];
  if (!latest) return 0;
  const seen = readStorage(SEEN_KEY);
  if (seen === null) {
    if (!initialized) {
      initialized = true;
      writeStorage(SEEN_KEY, latest.hash);
    }
    return 0;
  }
  initialized = true;
  return countUnreadCommits(entries, seen);
}

/** Пометить все текущие коммиты прочитанными. */
export function markChangelogSeen(): void {
  const latest = entries[0];
  if (!latest) return;
  initialized = true;
  writeStorage(SEEN_KEY, latest.hash);
}

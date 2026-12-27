/** Проверки группировки коммитов по дате и подсчёта новых обновлений. */
import { assert, log } from './check.ts';
import { type CommitLogEntry, countUnreadCommits, groupChangelogByDate } from './changelog.ts';

const sample: CommitLogEntry[] = [
  { hash: 'aaa1111', date: '2026-12-27', author: 'impressa', coAuthors: [], subject: 'A', bullets: [] },
  { hash: 'bbb2222', date: '2026-12-27', author: 'vanyavbane', coAuthors: [], subject: 'B', bullets: [] },
  { hash: 'ccc3333', date: '2026-12-26', author: 'impressa', coAuthors: ['Gemini'], subject: 'C', bullets: ['item'] },
];

// 1. Группировка по дате сохраняет порядок от новых к старым.
const groups = groupChangelogByDate(sample);
assert(groups.length === 2, `ожидалось 2 дня, получено ${groups.length}`);
assert(groups[0].date === '2026-12-27' && groups[0].entries.length === 2, 'за 27 декабря должно быть 2 коммита');
assert(groups[1].date === '2026-12-26' && groups[1].entries.length === 1, 'за 26 декабря должен быть 1 коммит');

// 2. Подсчёт непрочитанных коммитов.
assert(countUnreadCommits(sample, null) === 0, 'при первом запуске (null) непрочитанных 0');
assert(countUnreadCommits(sample, 'aaa1111') === 0, 'если видели последний коммит — 0');
assert(countUnreadCommits(sample, 'bbb2222') === 1, 'один новый коммит сверху');
assert(countUnreadCommits(sample, 'ccc3333') === 2, 'два новых коммита сверху');
assert(countUnreadCommits(sample, 'old9999') === 3, 'если старый коммит ушёл из окна — все новые');
assert(countUnreadCommits([], 'aaa1111') === 0, 'пустой список даёт 0');

log('Проверка пройдена: лог обновлений по коммитам');

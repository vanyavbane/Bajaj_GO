/* =========================================================================
 * ВЕРСИЯ СОХРАНЕНИЯ И МИГРАЦИИ
 * -------------------------------------------------------------------------
 * Сохранение помнит свою версию (`bajajGO_saveVersion`). При загрузке игры,
 * до чтения данных, по порядку выполняются миграции от сохранённой версии до
 * текущей. Ребаланс или переименование поля — новая миграция здесь, а не
 * тихо сломанные старые сохранения.
 *
 * Чистый модуль: хранилище передаётся снаружи (js/storage.ts в игре,
 * словарь в schemas.check.ts).
 * ========================================================================= */

export const SAVE_VERSION_KEY = 'bajajGO_saveVersion';

/** Доступ к хранилищу: в игре — обёртка над localStorage. */
export interface SaveStore {
  read(key: string): string | null;
  write(key: string, value: string): boolean;
  remove(key: string): boolean;
}

export interface Migration {
  /** Версия, к которой приводит миграция. */
  to: number;
  /** Что делает — для журнала. */
  what: string;
  run(store: SaveStore): void;
}

/**
 * Миграции по порядку. Версия 1 — точка отсчёта: сохранения до неё уже в
 * текущем формате, менять нечего. Новая миграция: { to: 2, what, run }.
 */
export const MIGRATIONS: Migration[] = [
  { to: 1, what: 'точка отсчёта: версия сохранения появилась', run: () => {} },
];

export const CURRENT_SAVE_VERSION = MIGRATIONS[MIGRATIONS.length - 1].to;

/** Выполняет недостающие миграции. Возвращает список выполненных (для журнала). */
export function migrateSave(store: SaveStore, migrations: Migration[] = MIGRATIONS): string[] {
  const stored = Number(store.read(SAVE_VERSION_KEY));
  const from = Number.isFinite(stored) && stored > 0 ? stored : 0;
  const done: string[] = [];
  for (const m of migrations) {
    if (m.to <= from) continue;
    m.run(store);
    store.write(SAVE_VERSION_KEY, String(m.to));
    done.push(`v${m.to}: ${m.what}`);
  }
  return done;
}

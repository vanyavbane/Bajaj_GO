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

/** Доступ к хранилищу: в игре — обёртка над хранилищем браузера. */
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

type Dict = Record<string, unknown>;

function readDict(store: SaveStore, key: string): Dict {
  try {
    const value: unknown = JSON.parse(store.read(key) ?? '{}');
    return value && typeof value === 'object' ? (value as Dict) : {};
  } catch {
    return {};
  }
}

/**
 * Цвет лежал и в bajajGO_colors, и в кастомизации. Гараж красил Qute только в
 * первом, экран кастомизации мотоциклы — только во втором: у каждого берём свой.
 */
function moveColors(store: SaveStore): void {
  const saved = readDict(store, 'bajajGO_customization');
  const bikes = { ...(saved.bikeCustomization as Record<string, Dict> | undefined) };
  for (const [id, color] of Object.entries(readDict(store, 'bajajGO_colors'))) {
    if (typeof color !== 'number') continue;
    if (id.startsWith('qute') || typeof bikes[id]?.color !== 'number') bikes[id] = { ...bikes[id], color };
  }
  store.write('bajajGO_customization', JSON.stringify({ placeVersion: 2, ...saved, bikeCustomization: bikes }));
  store.remove('bajajGO_colors');
}

/**
 * Статистика до графа дорог: съезды назывались левыми поворотами, а покупок не
 * считали — их видно по гаражу. Чтобы достижения не потеряли прогресс.
 */
function fillOldStats(store: SaveStore): void {
  if (store.read('bajajGO_playerStats') == null) return;
  const { forkLeftChoices, ...stats } = readDict(store, 'bajajGO_playerStats');
  const owned = Object.keys(readDict(store, 'bajajGO_owned')).length;
  stats.rampChoices ??= forkLeftChoices;
  stats.bikesBought ??= Math.max(0, owned - 1);
  store.write('bajajGO_playerStats', JSON.stringify(stats));
}

/**
 * Миграции по порядку. Версия 1 — точка отсчёта: сохранения до неё уже в
 * текущем формате, менять нечего. Новая миграция: { to: N, what, run }.
 */
const MIGRATIONS: Migration[] = [
  { to: 1, what: 'точка отсчёта: версия сохранения появилась', run: () => {} },
  { to: 2, what: 'цвет мотоцикла — только в кастомизации', run: moveColors },
  { to: 3, what: 'статистика: съезды и покупки из старых полей', run: fillOldStats },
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

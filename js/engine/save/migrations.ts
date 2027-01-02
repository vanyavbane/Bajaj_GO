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

import { SAVE_KEYS } from './keys.ts';

export const SAVE_VERSION_KEY = SAVE_KEYS.version;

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
  const saved = readDict(store, SAVE_KEYS.customization);
  const bikes = { ...(saved.bikeCustomization as Record<string, Dict> | undefined) };
  for (const [id, color] of Object.entries(readDict(store, SAVE_KEYS.legacyColors))) {
    if (typeof color !== 'number') continue;
    if (id.startsWith('qute') || typeof bikes[id]?.color !== 'number') bikes[id] = { ...bikes[id], color };
  }
  store.write(SAVE_KEYS.customization, JSON.stringify({ ...saved, bikeCustomization: bikes }));
  store.remove(SAVE_KEYS.legacyColors);
}

/**
 * Статистика до графа дорог: съезды назывались левыми поворотами, а покупок не
 * считали — их видно по гаражу. Чтобы достижения не потеряли прогресс.
 */
function fillOldStats(store: SaveStore): void {
  if (store.read(SAVE_KEYS.playerStats) == null) return;
  const { forkLeftChoices, ...stats } = readDict(store, SAVE_KEYS.playerStats);
  const owned = Object.keys(readDict(store, SAVE_KEYS.owned)).length;
  stats.rampChoices ??= forkLeftChoices;
  stats.bikesBought ??= Math.max(0, owned - 1);
  store.write(SAVE_KEYS.playerStats, JSON.stringify(stats));
}

/** Первые сезонные пороги считали весь пробег разом: 5000 м — первый уровень, дальше по одному на 500 м. */
const firstSeasonLevel = (distanceM: number): number =>
  distanceM < 5000 ? 0 : Math.min(21, 1 + Math.floor((distanceM - 5000) / 500));

/**
 * Наклейки сезона лежали в двух списках: у пропуска и среди купленных. Остаётся
 * один, купленные. В него же попадает всё, что уже наклеено: сначала наклейки
 * были бесплатными.
 */
function mergeStickers(store: SaveStore): void {
  const { version, distanceM, unlockedCosmetics, ...season } = readDict(store, SAVE_KEYS.seasonPass);
  const saved = readDict(store, SAVE_KEYS.customization);
  const bikes = Object.values((saved.bikeCustomization ?? {}) as Record<string, Dict | null>);
  const glued = bikes.flatMap((bike) =>
    Array.isArray(bike?.stickers) ? bike.stickers.map((s: Dict | null) => s?.id) : [bike?.sticker]
  );
  const lists = [saved.ownedStickers, unlockedCosmetics, glued].flatMap((x) => (Array.isArray(x) ? x : []));
  const owned = [...new Set(lists)].filter((id) => typeof id === 'string' && id !== 'none');
  if (owned.length) store.write(SAVE_KEYS.customization, JSON.stringify({ ...saved, ownedStickers: owned }));

  if (store.read(SAVE_KEYS.seasonPass) == null) return;
  if (version !== 2) Object.assign(season, { level: firstSeasonLevel(Number(distanceM) || 0), progressM: 0 });
  if (Array.isArray(season.claimed)) season.claimed = Object.fromEntries(season.claimed.map((key) => [key, true]));
  store.write(SAVE_KEYS.seasonPass, JSON.stringify(season));
}

/**
 * Тюнинг раньше хранил списки owned/installed и ставил деталь сразу при покупке.
 * Теперь покупки накапливаются по счётчику, а установка происходит в гараже:
 * установленные детали переносим как установленные, купленные — как 1 покупку.
 */
function migrateTuning(store: SaveStore): void {
  const raw = store.read(SAVE_KEYS.tuning);
  if (raw == null) return;
  const old = readDict(store, SAVE_KEYS.tuning);
  const next: Dict = {};
  for (const [bikeId, value] of Object.entries(old)) {
    if (!value || typeof value !== 'object') continue;
    const rec = value as Dict;
    // Идемпотентность: если запись уже в формате v5 (объекты purchased/installed), сохраняем как есть.
    if (
      rec.purchased &&
      typeof rec.purchased === 'object' &&
      !Array.isArray(rec.purchased) &&
      rec.installed &&
      typeof rec.installed === 'object' &&
      !Array.isArray(rec.installed)
    ) {
      next[bikeId] = { purchased: rec.purchased, installed: rec.installed };
      continue;
    }
    const owned = Array.isArray(rec.owned) ? rec.owned.filter((id): id is string => typeof id === 'string') : [];
    const installed = Array.isArray(rec.installed)
      ? rec.installed.filter((id): id is string => typeof id === 'string')
      : [];
    const purchased: Dict = {};
    const installedMap: Dict = {};
    for (const id of owned) purchased[id] = 1;
    for (const id of installed) {
      purchased[id] = 0;
      installedMap[id] = 1;
    }
    next[bikeId] = { purchased, installed: installedMap };
  }
  store.write(SAVE_KEYS.tuning, JSON.stringify(next));
}

/**
 * Ежедневные задания появились позже остальных сохранений: ключа нет вообще.
 * Засеваем пустое сохранение v1, чтобы readSave() в js/dailyQuests.ts не
 * ловил «битый» ключ на первом запуске.
 */
function seedDailyQuests(store: SaveStore): void {
  const raw = store.read(SAVE_KEYS.dailyQuests);
  if (raw != null) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return;
    } catch {
      // Битый ключ — перезаписываем чистым v1.
    }
  }
  store.write(
    SAVE_KEYS.dailyQuests,
    JSON.stringify({
      progress: {},
      claimed: {},
      streak: 0,
      streakDate: '',
      loginStreak: 0,
      lastLoginDate: '',
      loginBonusClaimed: '',
      weekDays: [],
      weeklyKey: '',
      maxSpeedToday: 0,
      distanceToday: 0,
      bestDistanceM: 0,
      bestSpeedKmh: 0,
      bestRampHeightM: 0,
      bestRampDistanceM: 0,
    })
  );
}

/**
 * Миграции по порядку. Версия 1 — точка отсчёта: сохранения до неё уже в
 * текущем формате, менять нечего. Новая миграция: { to: N, what, run }.
 */
const MIGRATIONS: Migration[] = [
  { to: 1, what: 'точка отсчёта: версия сохранения появилась', run: () => {} },
  { to: 2, what: 'цвет мотоцикла — только в кастомизации', run: moveColors },
  { to: 3, what: 'статистика: съезды и покупки из старых полей', run: fillOldStats },
  { to: 4, what: 'наклейки: один список купленных, сезон без старых полей', run: mergeStickers },
  { to: 5, what: 'тюнинг: счётчики покупок и отдельная установка в гараже', run: migrateTuning },
  { to: 6, what: 'ежедневные задания: пустое сохранение bajajGO_dailyQuests v1', run: seedDailyQuests },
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

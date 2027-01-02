/* =========================================================================
 * REPLAY: ПОСТОЯННОЕ ХРАНИЛИЩЕ В БРАУЗЕРЕ (IndexedDB)
 * -------------------------------------------------------------------------
 * Сохраняет последние MAX_SAVED_REPLAYS заездов локально в IndexedDB, чтобы
 * их можно было посмотреть после перезагрузки страницы.
 * - Отдельный стор `meta` позволяет мгновенно показывать список в меню/UI,
 *   не читая тяжёлые массивы кадров.
 * - Стор `runs` читается лениво, только при открытии конкретного реплея.
 * - При отказе IndexedDB (инкогнито / WebView / нехватка квоты) модуль
 *   тихо деградирует без падений игры; при QuotaExceeded пробует удалить
 *   самый старый реплей и повторить запись.
 * ========================================================================= */
import { createStoreSignal } from '../engine/store.js';
import type { ReplayRun } from './types.js';

const DB_NAME = 'bajajGO_replays';
/** Растёт вместе с форматом записи: заезды в старом формате проиграть нельзя, они удаляются. */
const DB_VERSION = 2;
const STORE_META = 'meta';
const STORE_RUNS = 'runs';

/** Сколько последних заездов хранить в браузере (старые вытесняются автоматически). */
const MAX_SAVED_REPLAYS = 5;
/** Заезды короче этой длительности не сохраняются в архив (защита от случайных рестартов). */
const MIN_SAVE_DURATION_S = 1.0;

export interface SavedReplayMeta {
  id: string;
  savedAt: number;
  runSeed: string;
  bikeId: string;
  durationS: number;
  frameCount: number;
  endedInCrash: boolean;
  distanceM: number;
  maxSpeedKmh: number;
}

interface StoredReplayRow {
  id: string;
  run: ReplayRun;
}

export const replayStoreSignal = createStoreSignal();

let dbPromise: Promise<IDBDatabase | null> | null = null;
let cachedMeta: SavedReplayMeta[] = [];

function notify(): void {
  try {
    replayStoreSignal.notify();
  } catch {
    // Слушатель UI не должен ломать запись в хранилище.
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === 'undefined') {
    dbPromise = Promise.resolve(null);
    return dbPromise;
  }
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const store of [STORE_META, STORE_RUNS]) {
          if (db.objectStoreNames.contains(store)) db.deleteObjectStore(store);
          db.createObjectStore(store, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function refreshMeta(db: IDBDatabase): Promise<SavedReplayMeta[]> {
  const tx = db.transaction(STORE_META, 'readonly');
  const all = (await idbReq(tx.objectStore(STORE_META).getAll())) as SavedReplayMeta[];
  cachedMeta = all.sort((a, b) => b.savedAt - a.savedAt);
  notify();
  return cachedMeta;
}

async function pruneOverflow(db: IDBDatabase, keepCount: number): Promise<void> {
  if (cachedMeta.length <= keepCount) return;
  const toDrop = cachedMeta.slice(keepCount);
  const tx = db.transaction([STORE_META, STORE_RUNS], 'readwrite');
  const metaStore = tx.objectStore(STORE_META);
  const runsStore = tx.objectStore(STORE_RUNS);
  for (const item of toDrop) {
    metaStore.delete(item.id);
    runsStore.delete(item.id);
  }
  await txDone(tx);
  cachedMeta = cachedMeta.slice(0, keepCount);
}

/** Ленивая инициализация кэша сохранённых реплеев при старте игры. */
export function initReplayStore(): void {
  void openDb().then((db) => {
    if (!db) return;
    return refreshMeta(db).catch(() => {});
  });
}

/** Подписка на обновление списка сохранённых реплеев (меню, экран реплея). */
export function onReplayStoreChange(fn: () => void): () => void {
  return replayStoreSignal.subscribe(fn);
}

/** Синхронный доступ к кэшированному списку метаданных (от новых к старым). */
export function listSavedReplays(): readonly SavedReplayMeta[] {
  return cachedMeta;
}

/** Автоматически сохраняет заезд в IndexedDB, вытесняя самые старые сверх лимита. */
export async function saveReplayRun(run: ReplayRun): Promise<SavedReplayMeta | null> {
  if (run.frameCount === 0 || run.durationS < MIN_SAVE_DURATION_S) return null;
  const db = await openDb();
  if (!db) return null;

  const savedAt = Date.now();
  const id = `${savedAt}-${run.runSeed || 'run'}`;
  const meta: SavedReplayMeta = {
    id,
    savedAt,
    runSeed: run.runSeed,
    bikeId: run.bikeId,
    durationS: Math.round(run.durationS * 10) / 10,
    frameCount: run.frameCount,
    endedInCrash: run.endedInCrash,
    distanceM: Math.round(run.distanceM),
    maxSpeedKmh: Math.round(run.maxSpeedKmh),
  };

  const write = async (): Promise<void> => {
    const tx = db.transaction([STORE_META, STORE_RUNS], 'readwrite');
    tx.objectStore(STORE_META).put(meta);
    tx.objectStore(STORE_RUNS).put({ id, run } satisfies StoredReplayRow);
    await txDone(tx);
  };

  try {
    await write();
  } catch (err) {
    // При нехватке квоты удаляем самый старый реплей и пробуем записать ещё раз.
    const isQuota = err instanceof DOMException && err.name === 'QuotaExceededError';
    if (!isQuota || cachedMeta.length === 0) return null;
    try {
      await pruneOverflow(db, Math.max(0, cachedMeta.length - 1));
      await write();
    } catch {
      return null;
    }
  }

  try {
    await refreshMeta(db);
    if (cachedMeta.length > MAX_SAVED_REPLAYS) {
      await pruneOverflow(db, MAX_SAVED_REPLAYS);
      notify();
    }
  } catch {
    // Кэш обновится при следующем чтении.
  }
  return meta;
}

/** Загружает полный трек сохранённого реплея по id. */
export async function loadSavedReplay(id: string): Promise<ReplayRun | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    const tx = db.transaction(STORE_RUNS, 'readonly');
    const row = (await idbReq(tx.objectStore(STORE_RUNS).get(id))) as StoredReplayRow | undefined;
    return row ? row.run : null;
  } catch {
    return null;
  }
}

/** Удаляет один сохранённый реплей из IndexedDB. */
export async function deleteSavedReplay(id: string): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  try {
    const tx = db.transaction([STORE_META, STORE_RUNS], 'readwrite');
    tx.objectStore(STORE_META).delete(id);
    tx.objectStore(STORE_RUNS).delete(id);
    await txDone(tx);
    cachedMeta = cachedMeta.filter((item) => item.id !== id);
    notify();
    return true;
  } catch {
    return false;
  }
}

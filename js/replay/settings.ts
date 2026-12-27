/* =========================================================================
 * REPLAY: НАСТРОЙКИ АВТОСОХРАНЕНИЯ
 * -------------------------------------------------------------------------
 * По умолчанию реплеи записываются и автоматически сохраняются в IndexedDB.
 * Игрок может выключить это в «Настройки → Камера», чтобы не тратить память
 * и диск. Хранение флага — строго через js/storage.ts.
 * ========================================================================= */
import { readStorage, writeStorage } from '../storage.js';

const KEY_AUTO_SAVE = 'bajajGO_replayAutoSave';

let autoSaveCache: boolean | null = null;

/** Включена ли автоматическая запись и сохранение реплеев (по умолчанию — да). */
export function isReplayAutoSaveEnabled(): boolean {
  if (autoSaveCache === null) {
    const raw = readStorage(KEY_AUTO_SAVE);
    autoSaveCache = raw === null ? true : raw !== '0' && raw !== 'false';
  }
  return autoSaveCache;
}

/** Включить или выключить автосохранение реплеев. */
export function setReplayAutoSaveEnabled(enabled: boolean): void {
  autoSaveCache = !!enabled;
  writeStorage(KEY_AUTO_SAVE, autoSaveCache ? '1' : '0');
}

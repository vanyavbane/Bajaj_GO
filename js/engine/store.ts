/* =========================================================================
 * ДВИЖОК: РЕАКТИВНЫЙ СИГНАЛ ХРАНИЛИЩА
 * -------------------------------------------------------------------------
 * Лёгкий источник уведомлений (версия + подписчики) для синхронизации
 * императивных хранилищ с React через useSyncExternalStore.
 * Чистый модуль: без DOM и React — проверяется в store.check.ts.
 * ========================================================================= */

export interface StoreSignal {
  getVersion(): number;
  subscribe(listener: () => void): () => void;
  notify(): void;
}

export function createStoreSignal(): StoreSignal {
  let version = 0;
  const listeners = new Set<() => void>();

  return {
    getVersion: () => version,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    notify() {
      version += 1;
      for (const listener of listeners) listener();
    },
  };
}

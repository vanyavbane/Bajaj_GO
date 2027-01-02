/* =========================================================================
 * UI: РЕАКТИВНАЯ ПОДПИСКА НА ХРАНИЛИЩА (React 19 useSyncExternalStore)
 * -------------------------------------------------------------------------
 * Кэширует снимок по номеру версии StoreSignal, поэтому getSnapshot
 * возвращает стабильную ссылку между уведомлениями и не вызывает лишних
 * перерисовок или предупреждений React 19.
 * ========================================================================= */
import { useRef, useSyncExternalStore } from 'react';
import type { StoreSignal } from '../engine/store.js';

export function useStoreSnapshot<T>(signal: StoreSignal, read: () => T): T {
  const cache = useRef<{ version: number; value: T } | null>(null);
  return useSyncExternalStore(signal.subscribe, () => {
    const version = signal.getVersion();
    if (cache.current && cache.current.version === version) return cache.current.value;
    const value = read();
    cache.current = { version, value };
    return value;
  });
}

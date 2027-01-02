/* =========================================================================
 * ДВИЖОК: РЕЕСТР ЖИЗНЕННОГО ЦИКЛА
 * -------------------------------------------------------------------------
 * Единая точка подписки подсистем на ключевые переходы игры (вход в меню,
 * старт заезда). Устраняет ручные списки из десятков reset*()-вызовов в UI.
 * Чистый модуль: без DOM и G — проверяется в lifecycle.check.ts.
 * ========================================================================= */

type Listener = () => void;

interface Entry {
  key?: string;
  fn: Listener;
}

export interface Lifecycle<Phase extends string> {
  /** Регистрирует обработчик фазы. При заданном key повторная регистрация заменяет прежний. */
  on(phase: Phase, fn: Listener, key?: string): () => void;
  /** Запускает обработчики фазы в порядке регистрации. */
  emit(phase: Phase): void;
  /** Число активных обработчиков фазы. */
  count(phase: Phase): number;
}

export function createLifecycle<Phase extends string>(): Lifecycle<Phase> {
  const buckets = new Map<Phase, Entry[]>();

  const listOf = (phase: Phase): Entry[] => {
    let list = buckets.get(phase);
    if (!list) {
      list = [];
      buckets.set(phase, list);
    }
    return list;
  };

  return {
    on(phase, fn, key) {
      const list = listOf(phase);
      if (key !== undefined) {
        const idx = list.findIndex((item) => item.key === key);
        if (idx >= 0) {
          list[idx] = { key, fn };
          return () => {
            const cur = list.findIndex((item) => item.key === key && item.fn === fn);
            if (cur >= 0) list.splice(cur, 1);
          };
        }
      }
      const entry: Entry = { key, fn };
      list.push(entry);
      return () => {
        const idx = list.indexOf(entry);
        if (idx >= 0) list.splice(idx, 1);
      };
    },

    emit(phase) {
      const list = buckets.get(phase);
      if (!list || list.length === 0) return;
      for (const entry of list.slice()) entry.fn();
    },

    count(phase) {
      return buckets.get(phase)?.length ?? 0;
    },
  };
}

/* =========================================================================
 * БЕЗОПАСНОЕ ХРАНИЛИЩЕ (localStorage)
 * -------------------------------------------------------------------------
 * Единая обёртка над localStorage: не роняет игру в приватном режиме,
 * при запрете хранилища в WebView или при переполнении квоты.
 * ========================================================================= */
import type * as v from 'valibot';
import { migrateSave } from './engine/save/migrations.ts';
import { checkSave } from './engine/save/schemas.ts';

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeStorage(key: string): boolean {
  try {
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function readJsonStorage<T>(key: string, fallback: T): T {
  const raw = readStorage(key);
  if (raw === null) return fallback;
  try {
    const parsed = JSON.parse(raw) as T | null | undefined;
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch {
    return fallback;
  }
}

export function writeJsonStorage(key: string, value: unknown): boolean {
  try {
    return writeStorage(key, JSON.stringify(value));
  } catch {
    return false;
  }
}

/** Сохранения, которые не подошли под схему при этой загрузке (для отладки и баг-репортов). */
const saveIssues: string[] = [];

/**
 * Читает сохранение и проверяет его по схеме (js/engine/save/schemas.ts).
 * Нет записи — fallback. Запись битая или старого формата — fallback, а
 * исходник копируется в `bajajGO_bad_<ключ>`: прогресс не пропадает молча,
 * его можно восстановить миграцией.
 */
export function readSave<S extends v.GenericSchema>(
  key: string,
  schema: S,
  fallback: v.InferOutput<S>
): v.InferOutput<S> {
  const raw = readStorage(key);
  if (raw === null) return fallback;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    reportBadSave(key, raw, 'не JSON');
    return fallback;
  }
  const r = checkSave(schema, parsed);
  if (r.ok) return r.value as v.InferOutput<S>;
  reportBadSave(key, raw, r.reason ?? 'не подошло');
  return fallback;
}

function reportBadSave(key: string, raw: string, reason: string): void {
  writeStorage(`bajajGO_bad_${key.replace(/^bajajGO_/, '')}`, raw);
  saveIssues.push(`${key}: ${reason}`);
  console.warn(`[сохранение] ${key} не подошло под схему (${reason}); исходник в bajajGO_bad_*`);
}

/** Миграции сохранения до текущей версии. Вызывается при загрузке, до чтения данных. */
export function runSaveMigrations(): string[] {
  return migrateSave({ read: readStorage, write: writeStorage, remove: removeStorage });
}

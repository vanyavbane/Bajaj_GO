/* =========================================================================
 * ЛОКАЛИЗАЦИЯ: ЯДРО
 * -------------------------------------------------------------------------
 * Словари по кодам локалей, t(key, params) и подписка на смену языка.
 * Без DOM и хранилища, чтобы этот модуль могли импортировать общие компоненты
 * оформления (packages/design) и проверки без сайд-эффектов.
 * ========================================================================= */
import { de } from './locales/de.js';
import { en } from './locales/en.js';
import { es } from './locales/es.js';
import { he } from './locales/he.js';
import { hi } from './locales/hi.js';
import { ja } from './locales/ja.js';
import { ko } from './locales/ko.js';
import { zhCN } from './locales/zhCN.js';
import { ru } from './ru.js';
import { type Dict, type Key, type LocaleCode, localeInfo } from './types.js';

export { LOCALES, localeInfo } from './types.js';
export type { Key, LocaleCode, LocaleInfo } from './types.js';

export const DICTS: Record<LocaleCode, Dict> = { ru, he, hi, en, 'zh-CN': zhCN, de, es, ko, ja };

let current: LocaleCode = 'ru';
const listeners = new Set<(code: LocaleCode) => void>();

export function getLocale(): LocaleCode {
  return current;
}

export function setLocale(code: LocaleCode): void {
  if (!DICTS[code] || code === current) return;
  current = code;
  for (const fn of listeners) fn(current);
}

export function onLocaleChange(fn: (code: LocaleCode) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Подстановка `{param}` и базовая защита от отсутствующего ключа. */
export function t(key: Key, params?: Record<string, string | number>): string {
  const text = DICTS[current]?.[key] ?? DICTS.ru[key] ?? String(key);
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match
  );
}

/** Если строка — ключ словаря, переводит; иначе оставляет как есть (числа, бренды, акронимы). */
export function maybeT(value: string): string {
  return Object.hasOwn(DICTS[current], value) ? t(value as Key) : value;
}

export function localeIntl(): string {
  return localeInfo(current).intl;
}

export function localeDir(): 'ltr' | 'rtl' {
  return localeInfo(current).dir;
}

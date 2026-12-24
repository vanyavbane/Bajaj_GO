/* =========================================================================
 * ЛОКАЛИЗАЦИЯ: ТИПЫ И СПИСОК ЯЗЫКОВ
 * ========================================================================= */
import type { ru } from './ru.js';

export type Key = keyof typeof ru;
export type Dict = Record<Key, string>;

export type LocaleCode = 'ru' | 'he' | 'hi' | 'en' | 'zh-CN' | 'de' | 'es' | 'ko' | 'ja';

export interface LocaleInfo {
  code: LocaleCode;
  /** Флаг локали: показывается в главном меню и списке языков. */
  flag: string;
  /** Название языка на самом языке. */
  endonym: string;
  /** Направление письма: иврит — справа налево. */
  dir: 'ltr' | 'rtl';
  /** Локаль для format/toLocaleString. */
  intl: string;
}

export const LOCALES: readonly LocaleInfo[] = [
  { code: 'ru', flag: '🇷🇺', endonym: 'Русский', dir: 'ltr', intl: 'ru-RU' },
  { code: 'he', flag: '🇮🇱', endonym: 'עברית', dir: 'rtl', intl: 'he-IL' },
  { code: 'hi', flag: '🇮🇳', endonym: 'हिन्दी', dir: 'ltr', intl: 'hi-IN' },
  { code: 'en', flag: '🇬🇧', endonym: 'English', dir: 'ltr', intl: 'en-GB' },
  { code: 'zh-CN', flag: '🇨🇳', endonym: '简体中文', dir: 'ltr', intl: 'zh-CN' },
  { code: 'de', flag: '🇩🇪', endonym: 'Deutsch', dir: 'ltr', intl: 'de-DE' },
  { code: 'es', flag: '🇪🇸', endonym: 'Español', dir: 'ltr', intl: 'es-ES' },
  { code: 'ko', flag: '🇰🇷', endonym: '한국어', dir: 'ltr', intl: 'ko-KR' },
  { code: 'ja', flag: '🇯🇵', endonym: '日本語', dir: 'ltr', intl: 'ja-JP' },
];

export const LOCALE_CODES = new Set<string>(LOCALES.map((l) => l.code));

export function localeInfo(code: LocaleCode): LocaleInfo {
  return LOCALES.find((l) => l.code === code) ?? LOCALES[0];
}

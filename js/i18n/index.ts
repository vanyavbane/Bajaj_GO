/* =========================================================================
 * ЛОКАЛИЗАЦИЯ: ИНТЕРФЕЙС И СОХРАНЕНИЕ
 * -------------------------------------------------------------------------
 * Выбранный язык хранится через js/storage.ts. initI18n вызывается при
 * запуске; setAppLocale применяет язык без перезапуска, а экраны
 * перерисовываются через подписку в js/ui/screen.ts.
 * ========================================================================= */
import { setUnits } from '../engine/economy/money.js';
import { readStorage, writeStorage } from '../storage.js';
import { DICTS, getLocale, localeInfo, setLocale, t } from './core.js';
import type { Key, LocaleCode } from './types.js';

export { getLocale, LOCALES, localeInfo, onLocaleChange, t } from './core.js';
export type { Key, LocaleCode } from './types.js';

const STORAGE_KEY = 'bajajGO_locale';

/** Читает сохранённый язык (по умолчанию русский) и проставляет lang/dir. */
export function initI18n(): void {
  const saved = readStorage(STORAGE_KEY);
  if (saved && Object.hasOwn(DICTS, saved)) setLocale(saved as LocaleCode);
  applyDocument();
}

/** Меняет язык, сохраняет выбор и сразу обновляет статическую разметку. */
export function setAppLocale(code: LocaleCode): void {
  if (!Object.hasOwn(DICTS, code)) return;
  writeStorage(STORAGE_KEY, code);
  setLocale(code);
  applyDocument();
}

function applyDocument(): void {
  const info = localeInfo(getLocale());
  document.documentElement.lang = info.intl;
  document.documentElement.dir = info.dir;
  setUnits({ intl: info.intl, m: t('unitM'), km: t('unitKm') });
  applyStaticText();
}

/** Подписи статической разметки index.html: data-i18n, data-i18n-title, data-i18n-aria. */
function applyStaticText(root: ParentNode = document): void {
  const put = (el: HTMLElement, attr: string, target: 'text' | 'title' | 'aria'): void => {
    const key = el.getAttribute(attr) as Key | null;
    if (!key || !Object.hasOwn(DICTS[getLocale()], key)) return;
    const value = t(key);
    if (target === 'text') el.textContent = value;
    else if (target === 'title') el.setAttribute('title', value);
    else el.setAttribute('aria-label', value);
  };
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) put(el, 'data-i18n', 'text');
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-title]')) put(el, 'data-i18n-title', 'title');
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria]')) put(el, 'data-i18n-aria', 'aria');
}

/** Дата сборки в текущей локали. */
export function formatBuildDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return t('buildDev');
  return t('buildAt', {
    date: date.toLocaleString(localeInfo(getLocale()).intl, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }),
  });
}

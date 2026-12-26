/* =========================================================================
 * UI: НАСТРОЙКИ — ЯЗЫК
 * -------------------------------------------------------------------------
 * Девять локалей: флаг + название на самом языке + отметка активного.
 * Выбор применяется сразу (подписка на смену языка перерисовывает экран).
 * ========================================================================= */
import { type Html, html, selectRow } from '@bajajgo/design';
import { getLocale, LOCALES, setAppLocale, t } from '../../i18n/index.js';

export function languageTab(): Html {
  const current = getLocale();
  return [
    html`<p class="ds-note">${t('langNote')}</p>`,
    html`<ul class="ds-select-list" aria-label=${t('selectLanguage')}>
      ${LOCALES.map((l) =>
        selectRow({
          on: current === l.code,
          locked: false,
          title: `${l.flag}  ${l.endonym}`,
          sub: l.dir === 'rtl' ? 'RTL' : l.intl,
          side: current === l.code ? html`<span class="ds-chip" aria-label="selected">✓</span>` : '',
          onClick: () => setAppLocale(l.code),
        })
      )}
    </ul>`,
  ];
}

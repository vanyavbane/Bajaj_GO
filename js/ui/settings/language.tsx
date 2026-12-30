/* =========================================================================
 * UI: НАСТРОЙКИ — ЯЗЫК (REACT + SHADCN/UI)
 * -------------------------------------------------------------------------
 * Девять локалей: флаг + название на самом языке + отметка активного.
 * ========================================================================= */
import { Check } from 'lucide-react';
import { Badge } from '@/ui/components/ui/badge.js';
import { cn } from '@/ui/lib/cn.js';
import { getLocale, LOCALES, setAppLocale, t } from '../../i18n/index.js';
import { SettingNote } from './shared.js';

export function LanguageTabView() {
  const current = getLocale();
  return (
    <div className="flex flex-col gap-3">
      <SettingNote>{t('langNote')}</SettingNote>
      <section className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2" aria-label={t('selectLanguage')}>
        {LOCALES.map((loc) => {
          const active = current === loc.code;
          return (
            <button
              key={loc.code}
              type="button"
              aria-current={active ? 'true' : undefined}
              onClick={() => setAppLocale(loc.code)}
              className={cn(
                'flex cursor-pointer items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'border-primary bg-accent text-foreground'
                  : 'border-border bg-secondary/70 text-foreground hover:border-border-strong hover:bg-card'
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="text-lg leading-none" aria-hidden="true">
                  {loc.flag}
                </span>
                <span className="flex min-w-0 flex-col">
                  <b className="truncate text-sm font-bold text-foreground">{loc.endonym}</b>
                  <small className="font-mono text-[11px] text-muted-foreground">
                    {loc.dir === 'rtl' ? 'RTL' : loc.intl}
                  </small>
                </span>
              </span>
              {active ? (
                <Badge variant="warm" aria-label="selected">
                  <Check className="size-3.5" />
                </Badge>
              ) : null}
            </button>
          );
        })}
      </section>
    </div>
  );
}

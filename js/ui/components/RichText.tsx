import { Fragment } from 'react';
import { t } from '@/i18n/core.js';
import type { Key } from '@/i18n/types.js';

/** Перевод с выделением `<b>…</b>` для React (безопасный аналог js/i18n/rich.ts без innerHTML). */
export function RichText({ k, params }: { k: Key; params: Record<string, string | number> }) {
  const parts = t(k).split(/<b>(.*?)<\/b>/);
  return (
    <>
      {parts.map((part, i) => {
        const text = part.replace(/\{(\w+)\}/g, (match, name: string) => String(params[name] ?? match));
        const key = `${i}-${text}`;
        return i % 2 ? (
          <b key={key} className="font-bold text-foreground">
            {text}
          </b>
        ) : (
          <Fragment key={key}>{text}</Fragment>
        );
      })}
    </>
  );
}

/** Перевод с выделением: `<b>…</b>` в словаре становится разметкой, параметры остаются текстом. */
import { type Html, html } from '@bajajgo/design';
import { type Key, t } from './core.js';

export function rich(key: Key, params: Record<string, string | number>): Html {
  return t(key)
    .split(/<b>(.*?)<\/b>/)
    .map((part, i) => {
      const text = part.replace(/\{(\w+)\}/g, (match, name: string) => String(params[name] ?? match));
      return i % 2 ? html`<b>${text}</b>` : text;
    });
}

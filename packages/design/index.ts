/* =========================================================================
 * ОФОРМЛЕНИЕ: ШРИФТ, КОНТУРЫ ИКОНОК ДЛЯ CANVAS И ХЕЛПЕРЫ ДЛЯ PHYSICS LAB
 * -------------------------------------------------------------------------
 * Основной UI игры живёт на React 19 + shadcn/ui (js/ui/components/ui/*).
 * Этот пакет держит общие дизайн-токены (design.css), шрифт для 2D-canvas
 * (приборка, указатели, остановки) и SVG-контуры для Path2D.
 * ========================================================================= */
import { live } from 'lit/directives/live.js';
import { iconPaths } from './icons.js';

export { html, render } from 'lit';
export { iconPaths, live };

/* ---------- Шрифт: интерфейс и надписи на канвасе ---------- */

/** Семейство интерфейса (то же, что --ds-font в design.css). Есть 400, 600 и 700. */
const UI_FONT = '"Fira Sans Condensed", "Roboto Condensed", "Arial Narrow", sans-serif';

/**
 * `ctx.font` для надписей в мире и на приборной панели: тот же шрифт, что и в
 * интерфейсе. Вес выше 700 сводится к 700 — других начертаний в сборке нет.
 */
export function canvasFont(weight: number, px: number): string {
  return `${Math.min(700, Math.round(weight / 100) * 100)} ${px}px ${UI_FONT}`;
}

/**
 * Ждёт, пока загрузятся начертания интерфейса: текстуры с надписями рисуются один
 * раз при старте, и без шрифта они остались бы с запасным. Не дольше maxMs.
 */
export function fontsReady(maxMs = 1500): Promise<void> {
  const fonts = typeof document !== 'undefined' ? document.fonts : null;
  if (!fonts) return Promise.resolve();
  const load = Promise.all([400, 600, 700].map((w) => fonts.load(`${w} 16px "Fira Sans Condensed"`, 'Аа Zz 09')));
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, maxMs));
  return Promise.race([load.then(() => undefined), timeout]).catch(() => undefined);
}

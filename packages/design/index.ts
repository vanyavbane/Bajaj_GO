/* =========================================================================
 * ОФОРМЛЕНИЕ: ЭЛЕМЕНТЫ ИНТЕРФЕЙСА
 * -------------------------------------------------------------------------
 * Функции возвращают шаблоны lit. Текст экранируется сам, обработчик
 * передаётся сразу в элемент (onClick, onInput): искать его в DOM по id не нужно.
 * Экран перерисовывается целиком той же функцией — lit меняет только отличия,
 * прокрутка и фокус остаются на месте.
 * ========================================================================= */
import '@awesome.me/webawesome/dist/components/badge/badge.js';
import '@awesome.me/webawesome/dist/components/button/button.js';
import '@awesome.me/webawesome/dist/components/callout/callout.js';
import WaCheckbox from '@awesome.me/webawesome/dist/components/checkbox/checkbox.js';
import WaSlider from '@awesome.me/webawesome/dist/components/slider/slider.js';
import '@awesome.me/webawesome/dist/components/tab-group/tab-group.js';
import '@awesome.me/webawesome/dist/components/tab-panel/tab-panel.js';
import '@awesome.me/webawesome/dist/components/tab/tab.js';
import { html, nothing, type TemplateResult } from 'lit';
import type { DirectiveResult } from 'lit/directive.js';
import { keyed } from 'lit/directives/keyed.js';
import { live } from 'lit/directives/live.js';
import { icon, iconPaths } from './icons.js';

export { html, nothing, render } from 'lit';
export { icon, iconPaths, live };

/** Всё, что можно вложить в шаблон. Пустая строка и undefined ничего не рисуют. */
export type Html = TemplateResult | DirectiveResult | string | typeof nothing | undefined | readonly Html[];

type Click = (event: MouseEvent) => void;

export interface ButtonOptions {
  id?: string;
  variant?: 'primary' | 'ghost' | 'choice' | 'compact' | 'danger';
  icon?: string;
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  title?: string;
  /** Без общего щелчка: у действия свой звук (покупка, ремонт). */
  silent?: boolean;
  onClick?: Click;
}

export function button(o: ButtonOptions): TemplateResult {
  const variant = o.variant ?? 'ghost';
  const solid = o.pressed || variant === 'primary';
  return html`<wa-button
    variant=${solid ? 'brand' : variant === 'danger' ? 'danger' : 'neutral'}
    appearance=${solid ? 'accent' : 'outlined'}
    size=${variant === 'compact' || variant === 'choice' ? 's' : 'm'}
    class="ds-button ds-button-${variant}"
    id=${o.id ?? nothing}
    title=${o.title ?? nothing}
    aria-pressed=${o.pressed === undefined ? nothing : String(o.pressed)}
    ?disabled=${!!o.disabled}
    ?data-silent=${!!o.silent}
    @click=${o.onClick}
    >${o.icon ? html`<span slot="start" class="ds-button-icon">${icon(o.icon)}</span>` : nothing}${o.label}</wa-button
  >`;
}

export function iconButton(o: { id?: string; icon: string; title: string; onClick: Click }): TemplateResult {
  return html`<wa-button
    variant="neutral"
    appearance="filled-outlined"
    size="m"
    class="ds-icon-button"
    id=${o.id ?? nothing}
    title=${o.title}
    aria-label=${o.title}
    @click=${o.onClick}
    >${icon(o.icon)}</wa-button
  >`;
}

export function field(label: string, body: Html): TemplateResult {
  return html`<div class="ds-field" role="group" aria-label=${label}>
    <span>${label}</span>
    <div class="ds-seg">${body}</div>
  </div>`;
}

/** Свёрнутый блок: редкие настройки не мешают частым. */
export function more(label: string, body: Html): TemplateResult {
  return html`<details class="ds-more">
    <summary>${label}${icon('chevron-down')}</summary>
    ${body}
  </details>`;
}

/** Вкладки: `bodies` — тело каждой по id, `onShow` — игрок открыл другую. */
export function tabs<Id extends string>(
  items: readonly (readonly [Id, string])[],
  active: Id,
  bodies: Record<Id, Html>,
  onShow: (id: Id) => void
): TemplateResult {
  const shown = (event: CustomEvent<{ name: string }>) => {
    const item = items.find(([id]) => id === event.detail.name);
    if (item) onShow(item[0]);
  };
  return html`<wa-tab-group class="ds-tabs" .withoutScrollControls=${true} active=${active} @wa-tab-show=${shown}>
    ${items.map(([id, label]) => html`<wa-tab slot="nav" class="ds-tab" panel=${id} data-tab=${id}>${label}</wa-tab>`)}
    ${items.map(([id]) => html`<wa-tab-panel name=${id}><div class="ds-tab-body">${bodies[id]}</div></wa-tab-panel>`)}
  </wa-tab-group>`;
}

export interface SliderOptions {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  suffix?: string;
  hint?: string;
  /** Двойное нажатие на число возвращает это значение. */
  reset?: number;
  format?: (value: number) => string;
  onInput: (value: number) => void;
}

export function slider(o: SliderOptions): TemplateResult {
  const text = o.format ?? ((value: number) => String(Math.round(value)));
  const apply = (range: WaSlider, value: number) => {
    const label = range.parentElement?.querySelector('.ds-slider-value');
    if (label) label.textContent = text(value);
    o.onInput(value);
  };
  const input = (event: Event) => {
    if (event.currentTarget instanceof WaSlider) apply(event.currentTarget, event.currentTarget.value);
  };
  const reset = (event: Event) => {
    const range =
      event.currentTarget instanceof Element && event.currentTarget.closest('.ds-slider')?.querySelector('wa-slider');
    if (o.reset === undefined || !(range instanceof WaSlider)) return;
    range.value = o.reset;
    apply(range, o.reset);
  };
  return html`<div class="ds-slider">
    <div class="ds-slider-head">
      <span>${o.label}</span>
      <b @dblclick=${reset}><span class="ds-slider-value" .textContent=${live(text(o.value))}></span>${o.suffix}</b>
    </div>
    <wa-slider
      class="ds-range"
      aria-label=${o.label}
      indicator-offset=${o.min < 0 ? 0 : nothing}
      min=${o.min}
      max=${o.max}
      step=${o.step ?? 1}
      .value=${live(o.value)}
      @input=${input}
    ></wa-slider>
    ${o.hint ? html`<p class="ds-slider-hint">${o.hint}</p>` : nothing}
  </div>`;
}

export function check(o: { label: string; checked: boolean; onChange: (checked: boolean) => void }): TemplateResult {
  const change = (event: Event) => {
    if (event.currentTarget instanceof WaCheckbox) o.onChange(event.currentTarget.checked);
  };
  return html`<wa-checkbox class="ds-check" .checked=${live(o.checked)} @change=${change}>${o.label}</wa-checkbox>`;
}

export interface ChoiceCard {
  on?: boolean;
  disabled?: boolean;
  preview?: Html;
  label: string;
  detail: string;
  onClick: Click;
}

export function choiceGrid(title: string, cards: ChoiceCard[]): TemplateResult {
  return html`<fieldset class="ds-choices">
    <legend class="ds-choice-title">${title}</legend>
    <div class="ds-choice-grid" role="radiogroup" aria-label=${title}>
      ${cards.map(
        (card) => html`<wa-button
          variant=${card.on ? 'brand' : 'neutral'}
          appearance=${card.on ? 'accent' : 'outlined'}
          size="m"
          class="ds-choice ${card.on ? 'ds-choice-on' : ''}"
          aria-pressed=${String(!!card.on)}
          ?disabled=${!!card.disabled}
          @click=${card.onClick}
        >
          <span class="ds-choice-preview">${card.preview}</span>
          <span class="ds-choice-copy">
            <span class="ds-choice-label">${card.label}</span>
            <span class="ds-choice-desc">${card.detail}</span>
          </span>
        </wa-button>`
      )}
    </div>
  </fieldset>`;
}

export function note(message: Html): TemplateResult {
  return html`<p class="ds-note">${message}</p>`;
}

export function callout(message: Html, tone: 'ok' | 'err'): TemplateResult {
  return html`<wa-callout
    class="ds-callout ds-callout-${tone}"
    variant=${tone === 'ok' ? 'success' : 'danger'}
    appearance="filled-outlined"
    >${message}</wa-callout
  >`;
}

export function inline(label: string, control: Html): TemplateResult {
  return html`<div class="ds-inline"><span>${label}</span>${control}</div>`;
}

export function stats(
  rows: { label: string; value: string; tone?: 'text' | 'gold' | 'signal' | 'good' | 'bad' }[]
): TemplateResult {
  return html`<dl class="ds-stats">
    ${rows.map((row) => html`<div><dt>${row.label}</dt><dd class="ds-stat-${row.tone ?? 'text'}">${row.value}</dd></div>`)}
  </dl>`;
}

/** Карточка показателя: иконка, значение и как он набирался. `points` — от начала заезда до конца. */
export interface Trend {
  icon: string;
  label: string;
  value: string;
  points: number[];
}

/**
 * Мини-графики с общей осью времени, каждый в своём масштабе от нуля. `at` — отмеченный
 * момент (0…1) или null; `onScrub` зовётся, пока палец или мышь ведёт по графику.
 */
export function trends(o: {
  items: Trend[];
  from: string;
  to: string;
  at: number | null;
  onScrub: (at: number | null) => void;
}): TemplateResult {
  const scrub = (event: PointerEvent) => {
    const plot = event.target instanceof Element ? event.target.closest('.ds-trend-plot') : null;
    if (!plot) return;
    const box = plot.getBoundingClientRect();
    o.onScrub(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)));
  };
  const card = (item: Trend) => {
    const max = Math.max(...item.points, 0) || 1;
    const last = Math.max(1, item.points.length - 1);
    const line = item.points
      .map((v, i) => `${((i / last) * 100).toFixed(2)},${(30 - (v / max) * 27).toFixed(2)}`)
      .join(' ');
    return html`<figure class="ds-trend" aria-label="${item.label}: ${item.value}">
      <figcaption>${icon(item.icon)}${item.label}</figcaption>
      <b>${item.value}</b>
      <div class="ds-trend-plot">
        <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
          <polygon points="0,30 ${line} 100,30"></polygon>
          <polyline points=${line}></polyline>
        </svg>
        <i></i>
      </div>
    </figure>`;
  };
  return html`<div
    class="ds-trends ${o.at === null ? '' : 'scrub'}"
    style="--at:${(o.at ?? 1) * 100}%"
    @pointerdown=${scrub}
    @pointermove=${scrub}
    @pointerleave=${() => o.onScrub(null)}
  >
    ${o.items.map(card)}
    <p class="ds-trends-axis"><span>${o.from}</span><span>${o.to}</span></p>
  </div>`;
}

export function tag(label: string, tone: 'plain' | 'warm' | 'warn' | 'good' = 'plain'): TemplateResult {
  const variant = { plain: 'neutral', warm: 'warning', warn: 'danger', good: 'success' }[tone];
  return html`<wa-badge class="ds-tag ds-tag-${tone}" variant=${variant} appearance="outlined">${label}</wa-badge>`;
}

export function swatch(o: {
  color: string;
  title: string;
  on?: boolean;
  locked?: boolean;
  onClick: Click;
}): TemplateResult {
  return html`<button
    type="button"
    class="ds-swatch ${o.on ? 'ds-swatch-on' : ''}"
    style="background:${o.color}"
    title=${o.title}
    aria-label=${o.title}
    ?disabled=${!!o.locked}
    @click=${o.onClick}
  >
    ${o.locked ? icon('lock-fill') : ''}
  </button>`;
}

export function swatchRow(label: string, items: Html): TemplateResult {
  return html`<div class="ds-swatches"><span>${label}</span>${items}</div>`;
}

/* ---------- Каркасы экранов: хаб, страница, шторка ---------- */

/**
 * Главное меню. `start` и `items` — из hubStart/hubItem, `status` — плашки
 * справа сверху (локация, баланс), `bike` — карточка выбранного мотоцикла.
 */
export function hubScreen(o: {
  start: Html;
  items: Html;
  status: Html;
  bike: Html;
  footer: string;
  tools: Html;
}): Html {
  return keyed(
    'hub',
    html`<div class="ds-hub">
      <div class="ds-hub-brand">
        <div class="ds-logo-wrap">
          <div class="ds-speed" aria-hidden="true"><span></span><span></span><span></span></div>
          <div class="ds-logo" dir="ltr"><span class="ds-logo-left">bajaj</span><span class="ds-logo-right">GO</span></div>
        </div>
      </div>
      <div class="ds-hub-status">${o.status}</div>
      <nav class="ds-hub-nav">${o.start}${o.items}</nav>
      <section class="ds-hub-bike">${o.bike}</section>
      <div class="ds-hub-foot"><small>${o.footer}</small>${o.tools}</div>
    </div>`
  );
}

/** Главная кнопка хаба. */
export function hubStart(o: { id: string; label: string; sub: string; onClick: Click }): TemplateResult {
  return html`<button type="button" class="ds-hub-go" id=${o.id} @click=${o.onClick}>
    ${icon('play-fill')}<b>${o.label}</b><span>${o.sub}</span>
  </button>`;
}

/** Пункт навигации хаба: номер, подпись, подсказка справа. */
export function hubItem(o: {
  id: string;
  index: number;
  label: string;
  meta?: string;
  onClick: Click;
}): TemplateResult {
  return html`<button type="button" class="ds-hub-item" id=${o.id} @click=${o.onClick}>
    <span class="idx">${String(o.index).padStart(2, '0')}</span><span class="lbl">${o.label}</span>
    <span class=${o.meta ? 'meta' : nothing}>${o.meta}</span>
  </button>`;
}

/** Карточка выбранного мотоцикла в хабе. */
export function hubBike(o: {
  title: string;
  name: string;
  change: string;
  linkId: string;
  facts: [string, string][];
  onChange: Click;
}): TemplateResult {
  return html`<p class="ds-kicker">${o.title}</p>
    <div class="ds-hub-bike-name">
      <b>${o.name}</b><button type="button" class="ds-link" id=${o.linkId} @click=${o.onChange}>${o.change}</button>
    </div>
    <div class="ds-hub-facts">${o.facts.map(([k, v]) => html`<div>${k}<b>${v}</b></div>`)}</div>`;
}

/** Плашка «подпись — значение» (баланс). */
export function chip(o: { label: string; value: string }): TemplateResult {
  return html`<span class="ds-chip"><span>${o.label}</span><b>${o.value}</b></span>`;
}

/**
 * Страница раздела на весь экран. `body` — содержимое (прокручивается),
 * `actions` — кнопки панели снизу (главная — последней), `note` — пояснение
 * слева от них, `aside` — справа в верхней панели (баланс, кнопки).
 * `pad: false` — тело без отступов (у страницы своя сетка во всю ширину).
 */
export interface PageOptions {
  title: string;
  /** Раздел, куда ведёт кнопка назад, и подпись самой кнопки. */
  crumb: string;
  back: string;
  onBack: () => void;
  aside?: Html;
  body: Html;
  actions?: Html;
  note?: Html;
  pad?: boolean;
  className?: string;
}

/** Другой заголовок — другой экран: он строится заново, а не из остатков прошлого. */
export function page(o: PageOptions): Html {
  return keyed(
    o.title,
    html`<section class="ds-page ${o.className ?? ''}" aria-label=${o.title}>
      <header class="ds-topbar">
        <button type="button" class="ds-back" title="${o.back} (Esc)" @click=${() => o.onBack()}>
          ${icon('arrow-left')}<span>${o.back}</span>
        </button>
        <div class="ds-crumbs"><span class="up">${o.crumb} /</span><h2 class="here">${o.title}</h2></div>
        <span class="ds-grow"></span>
        ${o.aside ? html`<div class="ds-topbar-aside">${o.aside}</div>` : nothing}
      </header>
      <div class="ds-page-body ${o.pad === false ? '' : 'ds-page-pad'}">${o.body}</div>
      ${
        o.actions || o.note
          ? html`<footer class="ds-actions"><p class="ds-actions-note">${o.note}</p>${o.actions}</footer>`
          : nothing
      }
    </section>`
  );
}

/**
 * Окно поверх заезда: справа во всю высоту, на телефоне — снизу.
 * `body` прокручивается, `actions` закреплены внизу (главная — первой).
 * `aside` — справа в шапке (баланс, chip()).
 */
export interface SheetOptions {
  title: string;
  kicker: string;
  icon: string;
  tone?: 'danger';
  aside?: Html;
  body: Html;
  actions: Html;
}

export function sheet(o: SheetOptions): Html {
  return keyed(
    o.title,
    html`<aside
      class="ds-sheet ${o.tone ? `ds-sheet-${o.tone}` : ''}"
      role="dialog"
      aria-modal="true"
      aria-label=${o.title}
    >
      <div class="ds-sheet-grab" aria-hidden="true"></div>
      <header class="ds-sheet-head">
        <div>
          <p class="ds-kicker">${o.kicker}</p>
          <h2 class="ds-title">${icon(o.icon)}${o.title}</h2>
        </div>
        ${o.aside ? html`<div class="ds-sheet-aside">${o.aside}</div>` : nothing}
      </header>
      <div class="ds-sheet-body">${o.body}</div>
      <footer class="ds-sheet-foot">${o.actions}</footer>
    </aside>`
  );
}

/**
 * Строка выбираемого списка (мотоциклы в гараже): название, подпись, справа —
 * метки. Отмеченная строка — с акцентной полосой слева.
 */
export function selectRow(o: {
  on: boolean;
  locked: boolean;
  title: string;
  sub: string;
  side: Html;
  onClick: Click;
}): TemplateResult {
  return html`<li>
    <button
      type="button"
      class="ds-select ${o.on ? 'on' : ''} ${o.locked ? 'locked' : ''}"
      aria-current=${o.on ? 'true' : nothing}
      @click=${o.onClick}
    >
      <span class="ds-select-main"><b>${o.title}</b><small>${o.sub}</small></span>
      <span class="ds-select-side">${o.side}</span>
    </button>
  </li>`;
}

/**
 * Строка-шкала (износ деталей): иконка, название, полоса с процентом и
 * действие справа. Цвет полосы — по запасу: < 25% красный, < 50% жёлтый.
 */
export function meterRow(o: { icon: string; label: string; pct: number; action: Html }): TemplateResult {
  const pct = Math.max(0, Math.min(100, Math.round(o.pct)));
  return html`<li class="ds-meter ${pct < 25 ? 'bad' : pct < 50 ? 'warn' : ''}">
    <span class="ds-meter-icon">${icon(o.icon)}</span>
    <span class="ds-meter-main">
      <span class="ds-meter-head"><b>${o.label}</b><span>${pct}%</span></span><i style="--v:${pct}%"></i>
    </span>
    <span class="ds-meter-act">${o.action}</span>
  </li>`;
}

/**
 * Строка с действием (детали тюнинга): иконка, название и короткая подпись,
 * справа метка (цена, статус) и кнопка. `hint` — подсказка при наведении.
 */
export function actionRow(o: {
  icon: string;
  title: string;
  sub: string;
  side: Html;
  action: Html;
  on: boolean;
  hint: string;
}): TemplateResult {
  return html`<li class="ds-act ${o.on ? 'on' : ''}" title=${o.hint}>
    <span class="ds-act-icon">${icon(o.icon)}</span>
    <span class="ds-act-main"><b>${o.title}</b><small>${o.sub}</small></span>
    <span class="ds-act-side">${o.side}</span>
    <span class="ds-act-btn">${o.action}</span>
  </li>`;
}

/** Две кнопки в ряд (второстепенные действия шторки). */
export function pair(a: Html, b: Html): TemplateResult {
  return html`<div class="ds-pair">${a}${b}</div>`;
}

/* ---------- Шрифт: интерфейс и надписи на канвасе ---------- */

/** Семейство интерфейса (то же, что --ds-font в design.css). Есть 400, 600 и 700. */
export const UI_FONT = '"Fira Sans Condensed", "Roboto Condensed", "Arial Narrow", sans-serif';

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

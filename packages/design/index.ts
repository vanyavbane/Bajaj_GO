import { esc, icon, iconPaths } from './icons.js';

export { icon, iconPaths };
import '@awesome.me/webawesome/dist/components/badge/badge.js';
import '@awesome.me/webawesome/dist/components/button/button.js';
import '@awesome.me/webawesome/dist/components/callout/callout.js';
import '@awesome.me/webawesome/dist/components/card/card.js';
import '@awesome.me/webawesome/dist/components/checkbox/checkbox.js';
import '@awesome.me/webawesome/dist/components/slider/slider.js';
import '@awesome.me/webawesome/dist/components/tab-group/tab-group.js';
import '@awesome.me/webawesome/dist/components/tab-panel/tab-panel.js';
import '@awesome.me/webawesome/dist/components/tab/tab.js';

type Data = Record<string, string | number | boolean>;

function dataAttrs(data: Data | undefined): string {
  if (!data) return '';
  return Object.entries(data)
    .map(([key, value]) => ` data-${key}="${esc(value)}"`)
    .join('');
}

export interface ButtonOptions {
  id?: string;
  variant?: 'primary' | 'ghost' | 'choice' | 'compact' | 'danger';
  icon?: string;
  label: string;
  trail?: string;
  trailOn?: boolean;
  pressed?: boolean;
  disabled?: boolean;
  title?: string;
  data?: Data;
}

export function button(options: ButtonOptions): string {
  const variant = options.variant || 'ghost';
  const solid = options.pressed || variant === 'primary';
  const waVariant = solid ? 'brand' : variant === 'danger' ? 'danger' : 'neutral';
  const appearance = solid ? 'accent' : 'outlined';
  const size = variant === 'compact' || variant === 'choice' ? 's' : 'm';
  const id = options.id ? ` id="${esc(options.id)}"` : '';
  const title = options.title ? ` title="${esc(options.title)}"` : '';
  const disabled = options.disabled ? ' disabled' : '';
  const pressed = options.pressed === undefined ? '' : ` aria-pressed="${options.pressed ? 'true' : 'false'}"`;
  const glyph = options.icon ? `<span slot="start" class="ds-button-icon">${icon(options.icon)}</span>` : '';
  const trail = options.trail
    ? `<wa-badge slot="end" variant="${options.trailOn ? 'brand' : 'neutral'}" appearance="outlined">${esc(options.trail)}</wa-badge>`
    : '';
  return `<wa-button variant="${waVariant}" appearance="${appearance}" size="${size}" class="ds-button ds-button-${variant}"${id}${title}${disabled}${pressed}${dataAttrs(options.data)}>${glyph}${esc(options.label)}${trail}</wa-button>`;
}

export function iconButton(options: { id?: string; icon: string; title: string }): string {
  return `<wa-button variant="neutral" appearance="filled-outlined" size="m" class="ds-icon-button" id="${esc(options.id)}" title="${esc(options.title)}" aria-label="${esc(options.title)}">${icon(options.icon)}</wa-button>`;
}

export function field(label: string, body: string): string {
  return `<div class="ds-field" role="group" aria-label="${esc(label)}"><span>${esc(label)}</span><div class="ds-seg">${body}</div></div>`;
}

/** `body` — текст активной вкладки или тела всех вкладок по id. */
export function tabs(items: [string, string][], active: string, body: string | Record<string, string> = ''): string {
  const bodyFor =
    typeof body === 'string' ? (id: string) => (id === active ? body : '') : (id: string) => body[id] || '';
  const nav = items
    .map(([id, label]) => {
      return `<wa-tab slot="nav" class="ds-tab" panel="${esc(id)}" data-tab="${esc(id)}">${esc(label)}</wa-tab>`;
    })
    .join('');
  const panels = items
    .map(([id]) => {
      const content = bodyFor(id);
      const inner = content ? `<div class="ds-tab-body">${content}</div>` : '';
      return `<wa-tab-panel name="${esc(id)}">${inner}</wa-tab-panel>`;
    })
    .join('');
  return `<wa-tab-group class="ds-tabs" active="${esc(active)}">${nav}${panels}</wa-tab-group>`;
}

export interface SliderOptions {
  id?: string;
  valueId?: string;
  label: string;
  min: number;
  max: number;
  step?: number;
  value: string | number;
  suffix?: string;
  hint?: string;
}

export function slider(options: SliderOptions): string {
  const id = options.id ? ` id="${esc(options.id)}"` : '';
  const valueId = options.valueId ? ` id="${esc(options.valueId)}"` : '';
  const suffix = options.suffix ? esc(options.suffix) : '';
  const step = options.step == null ? '' : ` step="${esc(options.step)}"`;
  const hint = options.hint ? `<p class="ds-slider-hint">${esc(options.hint)}</p>` : '';
  return `<div class="ds-slider">
    <div class="ds-slider-head">
      <span>${esc(options.label)}</span>
      <b><span${valueId}>${esc(options.value)}</span>${suffix}</b>
    </div>
    <wa-slider class="ds-range"${id}${Number(options.min) < 0 ? ' indicator-offset="0"' : ''} min="${esc(options.min)}" max="${esc(options.max)}"${step} value="${esc(options.value)}"></wa-slider>
    ${hint}
  </div>`;
}

export function check(options: { id: string; label: string; checked?: boolean }): string {
  const checked = options.checked ? ' checked' : '';
  return `<wa-checkbox class="ds-check" id="${esc(options.id)}"${checked}>${esc(options.label)}</wa-checkbox>`;
}

export interface ChoiceCard {
  on?: boolean;
  disabled?: boolean;
  preview?: string;
  label: string;
  detail: string;
  data?: Data;
}

export function choiceGrid(title: string, cards: ChoiceCard[]): string {
  const items = cards
    .map((card) => {
      const on = card.on ? ' ds-choice-on' : '';
      const disabled = card.disabled ? ' disabled' : '';
      const pressed = card.on ? 'true' : 'false';
      const face = card.on ? 'variant="brand" appearance="accent"' : 'variant="neutral" appearance="outlined"';
      return `<wa-button ${face} size="m" class="ds-choice${on}" aria-pressed="${pressed}"${disabled}${dataAttrs(card.data)}>
      <span class="ds-choice-preview">${card.preview || ''}</span>
      <span class="ds-choice-copy">
        <span class="ds-choice-label">${esc(card.label)}</span>
        <span class="ds-choice-desc">${esc(card.detail)}</span>
      </span>
    </wa-button>`;
    })
    .join('');
  const legend = title ? `<legend class="ds-choice-title">${esc(title)}</legend>` : '';
  return `<fieldset class="ds-choices">${legend}<div class="ds-choice-grid" role="radiogroup"${title ? ` aria-label="${esc(title)}"` : ''}>${items}</div></fieldset>`;
}

export function note(message: string): string {
  return `<p class="ds-note">${esc(message)}</p>`;
}

export function callout(message: string, tone?: 'ok' | 'err' | ''): string {
  const name = tone ? ` ds-callout-${tone}` : '';
  const variant = tone === 'ok' ? 'success' : tone === 'err' ? 'danger' : 'brand';
  return `<wa-callout class="ds-callout${name}" variant="${variant}" appearance="filled-outlined">${message}</wa-callout>`;
}

export function balance(label: string, value: string): string {
  return `<div class="ds-balance"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
}

export function inline(label: string, control: string): string {
  return `<div class="ds-inline"><span>${esc(label)}</span>${control}</div>`;
}

export function stats(
  rows: { label: string; value: string; tone?: 'text' | 'gold' | 'signal' | 'good' | 'bad' }[]
): string {
  return `<dl class="ds-stats">${rows
    .map((row) => {
      const tone = row.tone || 'text';
      return `<div><dt>${esc(row.label)}</dt><dd class="ds-stat-${tone}">${esc(row.value)}</dd></div>`;
    })
    .join('')}</dl>`;
}

/** Карточка показателя: иконка, итог и как он набирался. `points` — от начала заезда до конца. */
export interface Trend {
  id: string;
  icon: string;
  label: string;
  value: string;
  points: number[];
}

/** Мини-графики одного цвета с общей осью времени. Каждый — в своём масштабе от нуля. */
export function trends(items: Trend[], from: string, to: string): string {
  const cards = items.map((item) => {
    const max = Math.max(...item.points, 0) || 1;
    const last = Math.max(1, item.points.length - 1);
    const line = item.points
      .map((v, i) => `${((i / last) * 100).toFixed(2)},${(30 - (v / max) * 27).toFixed(2)}`)
      .join(' ');
    return `<figure class="ds-trend" data-trend="${esc(item.id)}" aria-label="${esc(item.label)}: ${esc(item.value)}">
      <figcaption>${icon(item.icon)}${esc(item.label)}</figcaption>
      <b>${esc(item.value)}</b>
      <div class="ds-trend-plot"><svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
        <polygon points="0,30 ${line} 100,30"></polygon><polyline points="${line}"></polyline>
      </svg><i></i></div>
    </figure>`;
  });
  return `<div class="ds-trends">${cards.join('')}<p class="ds-trends-axis"><span>${esc(from)}</span><span>${esc(to)}</span></p></div>`;
}

export function logo(options: { left?: string; right?: string; compact?: boolean } = {}): string {
  const left = options.left || 'bajaj';
  const right = options.right || 'GO';
  const compact = options.compact ? ' ds-logo-compact' : '';
  return `<div class="ds-logo-wrap${compact}">
    <div class="ds-speed" aria-hidden="true"><span></span><span></span><span></span></div>
    <div class="ds-logo"><span class="ds-logo-left">${esc(left)}</span><span class="ds-logo-right">${esc(right)}</span></div>
  </div>`;
}

export function tag(label: string, tone?: 'plain' | 'warm' | 'warn' | 'good'): string {
  const name = tone && tone !== 'plain' ? ` ds-tag-${tone}` : '';
  const variant = tone === 'good' ? 'success' : tone === 'warn' ? 'danger' : tone === 'warm' ? 'warning' : 'neutral';
  return `<wa-badge class="ds-tag${name}" variant="${variant}" appearance="outlined">${esc(label)}</wa-badge>`;
}

export function swatch(options: { color: string; title: string; on?: boolean; data?: Data }): string {
  const on = options.on ? ' ds-swatch-on' : '';
  return `<button type="button" class="ds-swatch${on}" style="background:${esc(options.color)}" title="${esc(options.title)}"${dataAttrs(options.data)}></button>`;
}

export function swatchRow(label: string, items: string): string {
  return `<div class="ds-swatches"><span>${esc(label)}</span>${items}</div>`;
}

export interface CardOptions {
  on?: boolean;
  mark?: string;
  title: string;
  meta?: string;
  detail?: string;
  extra?: string;
  footer?: string;
  aside?: string;
}

export function card(options: CardOptions): string {
  const on = options.on ? ' ds-card-on' : '';
  const mark = options.mark ? `<div class="ds-card-mark">${icon(options.mark)}</div>` : '';
  const meta = options.meta ? `<span class="ds-card-meta">${options.meta}</span>` : '';
  const detail = options.detail ? `<small>${esc(options.detail)}</small>` : '';
  const aside = options.aside ? `<div class="ds-card-aside">${options.aside}</div>` : '';
  const footer = options.footer ? `<div class="ds-card-footer">${options.footer}</div>` : '';
  return `<li><wa-card class="ds-card${on}">${mark}<div class="ds-card-main"><header><b>${esc(options.title)}</b>${meta}</header>${detail}${options.extra || ''}${footer}</div>${aside}</wa-card></li>`;
}

export function rows(inner: string): string {
  return `<ul class="ds-rows">${inner}</ul>`;
}

export function listItem(options: {
  icon: string;
  title: string;
  detail: string;
  price: string;
  disabled?: boolean;
  data?: Data;
}): string {
  const disabled = options.disabled ? ' disabled' : '';
  return `<li><wa-button variant="neutral" appearance="outlined" class="ds-list"${disabled}${dataAttrs(options.data)}>
    <span slot="start" class="ds-list-icon">${icon(options.icon)}</span>
    <span class="ds-list-body"><b>${esc(options.title)}</b><small>${esc(options.detail)}</small></span>
    <span slot="end" class="ds-list-price">${esc(options.price)}</span>
  </wa-button></li>`;
}

/* ---------- Каркасы экранов: хаб, страница, шторка ---------- */

/**
 * Главное меню. `start` и `items` — из hubStart/hubItem, `status` — плашки
 * справа сверху (локация, баланс), `bike` — карточка выбранного мотоцикла.
 */
export function hubScreen(parts: {
  start: string;
  items: string;
  status: string;
  bike?: string;
  footer: string;
  tools: string;
}): string {
  return `<div class="ds-hub">
    <div class="ds-hub-brand">${logo()}</div>
    <div class="ds-hub-status">${parts.status}</div>
    <nav class="ds-hub-nav" aria-label="Главное меню">${parts.start}${parts.items}</nav>
    ${parts.bike ? `<section class="ds-hub-bike" aria-label="Выбранный мотоцикл">${parts.bike}</section>` : ''}
    <div class="ds-hub-foot"><small>${esc(parts.footer)}</small>${parts.tools}</div>
  </div>`;
}

/** Главная кнопка хаба. */
export function hubStart(o: { id: string; label: string; sub?: string; icon?: string }): string {
  return `<button type="button" class="ds-hub-go" id="${esc(o.id)}">${icon(o.icon || 'play-fill')}<b>${esc(o.label)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</button>`;
}

/** Пункт навигации хаба: номер, подпись, подсказка справа. */
export function hubItem(o: { id: string; index: number; label: string; meta?: string; metaOn?: boolean }): string {
  const idx = String(o.index).padStart(2, '0');
  const meta = o.meta ? `<span class="meta${o.metaOn ? ' on' : ''}">${esc(o.meta)}</span>` : '<span></span>';
  return `<button type="button" class="ds-hub-item" id="${esc(o.id)}"><span class="idx">${idx}</span><span class="lbl">${esc(o.label)}</span>${meta}</button>`;
}

/** Карточка выбранного мотоцикла в хабе. */
export function hubBike(o: { name: string; linkId?: string; link?: string; facts: [string, string][] }): string {
  const link = o.linkId
    ? `<button type="button" class="ds-link" id="${esc(o.linkId)}">${esc(o.link || 'Сменить')} ›</button>`
    : '';
  return `<p class="ds-kicker">Выбранный мотоцикл</p>
    <div class="ds-hub-bike-name"><b>${esc(o.name)}</b>${link}</div>
    <div class="ds-hub-facts">${o.facts.map(([k, v]) => `<div>${esc(k)}<b>${esc(v)}</b></div>`).join('')}</div>`;
}

/** Плашка «подпись — значение» (баланс). */
export function chip(o: { id?: string; label: string; value: string }): string {
  const id = o.id ? ` id="${esc(o.id)}"` : '';
  return `<span class="ds-chip"><span>${esc(o.label)}</span><b${id}>${esc(o.value)}</b></span>`;
}

/**
 * Страница раздела на весь экран. `body` — содержимое (прокручивается),
 * `actions` — кнопки панели снизу (главная — последней), `note` — пояснение
 * слева от них, `aside` — справа в верхней панели (баланс, кнопки).
 * `pad: false` — тело без отступов (у страницы своя сетка во всю ширину).
 */
export interface PageOptions {
  title: string;
  crumb?: string;
  backId: string;
  aside?: string;
  body: string;
  actions?: string;
  note?: string;
  pad?: boolean;
  className?: string;
}

export function page(o: PageOptions): string {
  const crumb = o.crumb === '' ? '' : `<span class="up">${esc(o.crumb || 'Меню')} /</span>`;
  const aside = o.aside ? `<div class="ds-topbar-aside">${o.aside}</div>` : '';
  const foot =
    o.actions || o.note
      ? `<footer class="ds-actions"><p class="ds-actions-note">${o.note || ''}</p>${o.actions || ''}</footer>`
      : '';
  const pad = o.pad === false ? '' : ' ds-page-pad';
  return `<section class="ds-page${o.className ? ' ' + o.className : ''}" aria-label="${esc(o.title)}">
    <header class="ds-topbar">
      <button type="button" class="ds-back" id="${esc(o.backId)}" title="Назад (Esc)">${icon('arrow-left')}<span>Назад</span></button>
      <div class="ds-crumbs">${crumb}<h2 class="here">${esc(o.title)}</h2></div>
      <span class="ds-grow"></span>${aside}
    </header>
    <div class="ds-page-body${pad}">${o.body}</div>
    ${foot}
  </section>`;
}

/**
 * Окно поверх заезда: справа во всю высоту, на телефоне — снизу.
 * `body` прокручивается, `actions` закреплены внизу (главная — первой).
 * `aside` — справа в шапке (баланс, chip()).
 */
export interface SheetOptions {
  title: string;
  kicker?: string;
  icon?: string;
  tone?: 'danger';
  aside?: string;
  body: string;
  actions?: string;
}

export function sheet(o: SheetOptions): string {
  const mark = o.icon ? icon(o.icon) : '';
  const tone = o.tone === 'danger' ? ' ds-sheet-danger' : '';
  const aside = o.aside ? `<div class="ds-sheet-aside">${o.aside}</div>` : '';
  return `<aside class="ds-sheet${tone}" role="dialog" aria-modal="true" aria-label="${esc(o.title)}">
    <div class="ds-sheet-grab" aria-hidden="true"></div>
    <header class="ds-sheet-head"><div>${o.kicker ? `<p class="ds-kicker">${esc(o.kicker)}</p>` : ''}<h2 class="ds-title">${mark}${esc(o.title)}</h2></div>${aside}</header>
    <div class="ds-sheet-body">${o.body}</div>
    ${o.actions ? `<footer class="ds-sheet-foot">${o.actions}</footer>` : ''}
  </aside>`;
}

/**
 * Строка выбираемого списка (мотоциклы в гараже): название, подпись, справа —
 * метки. Отмеченная строка — с акцентной полосой слева.
 */
export function selectRow(o: {
  on?: boolean;
  locked?: boolean;
  title: string;
  sub?: string;
  side?: string;
  data?: Data;
}): string {
  const cls = `ds-select${o.on ? ' on' : ''}${o.locked ? ' locked' : ''}`;
  const cur = o.on ? ' aria-current="true"' : '';
  return `<li><button type="button" class="${cls}"${cur}${dataAttrs(o.data)}>
    <span class="ds-select-main"><b>${esc(o.title)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span>
    ${o.side ? `<span class="ds-select-side">${o.side}</span>` : ''}
  </button></li>`;
}

/**
 * Строка-шкала (износ деталей): иконка, название, полоса с процентом и
 * действие справа. Цвет полосы — по запасу: < 25% красный, < 50% жёлтый.
 */
export function meterRow(o: { icon?: string; label: string; pct: number; action?: string }): string {
  const pct = Math.max(0, Math.min(100, Math.round(o.pct)));
  const tone = pct < 25 ? ' bad' : pct < 50 ? ' warn' : '';
  return `<li class="ds-meter${tone}">
    ${o.icon ? `<span class="ds-meter-icon">${icon(o.icon)}</span>` : ''}
    <span class="ds-meter-main"><span class="ds-meter-head"><b>${esc(o.label)}</b><span>${pct}%</span></span><i style="--v:${pct}%"></i></span>
    <span class="ds-meter-act">${o.action || ''}</span>
  </li>`;
}

/**
 * Строка с действием (детали тюнинга): иконка, название и короткая подпись,
 * справа метка (цена, статус) и кнопка. `title` — подсказка при наведении.
 */
export function actionRow(o: {
  icon?: string;
  title: string;
  sub?: string;
  side?: string;
  action?: string;
  on?: boolean;
  hint?: string;
}): string {
  const hint = o.hint ? ` title="${esc(o.hint)}"` : '';
  return `<li class="ds-act${o.on ? ' on' : ''}"${hint}>
    ${o.icon ? `<span class="ds-act-icon">${icon(o.icon)}</span>` : ''}
    <span class="ds-act-main"><b>${esc(o.title)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span>
    <span class="ds-act-side">${o.side || ''}</span>
    <span class="ds-act-btn">${o.action || ''}</span>
  </li>`;
}

/** Две кнопки в ряд (второстепенные действия шторки). */
export function pair(a: string, b: string): string {
  return `<div class="ds-pair">${a}${b}</div>`;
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

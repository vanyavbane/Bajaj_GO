import { icon, iconPaths } from './icons.js';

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

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function dataAttrs(data) {
  if (!data) return '';
  return Object.entries(data).map(([key, value]) => ` data-${key}="${esc(value)}"`).join('');
}

/** @param {{ id?: string, variant?: 'primary'|'ghost'|'choice'|'compact'|'danger', icon?: string, label: string, trail?: string, trailOn?: boolean, pressed?: boolean, disabled?: boolean, title?: string, data?: Record<string, string|number|boolean> }} options */
export function button(options) {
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

/** @param {{ id?: string, icon: string, title: string }} options */
export function iconButton(options) {
  return `<wa-button variant="neutral" appearance="filled-outlined" size="m" class="ds-icon-button" id="${esc(options.id)}" title="${esc(options.title)}" aria-label="${esc(options.title)}">${icon(options.icon)}</wa-button>`;
}

/** @param {string} label @param {string} body */
export function field(label, body) {
  return `<div class="ds-field" role="group" aria-label="${esc(label)}"><span>${esc(label)}</span><div class="ds-seg">${body}</div></div>`;
}

/**
 * @param {[string, string][]} items
 * @param {string} active
 * @param {string | Record<string, string>} [body] текст активной вкладки или тела всех вкладок
 */
export function tabs(items, active, body = '') {
  const bodyFor = typeof body === 'string'
    ? (id) => (id === active ? body : '')
    : (id) => (body && body[id]) || '';
  const nav = items.map(([id, label]) => {
    return `<wa-tab slot="nav" class="ds-tab" panel="${esc(id)}" data-tab="${esc(id)}">${esc(label)}</wa-tab>`;
  }).join('');
  const panels = items.map(([id]) => {
    const content = bodyFor(id);
    const inner = content ? `<div class="ds-tab-body">${content}</div>` : '';
    return `<wa-tab-panel name="${esc(id)}">${inner}</wa-tab-panel>`;
  }).join('');
  return `<wa-tab-group class="ds-tabs" active="${esc(active)}">${nav}${panels}</wa-tab-group>`;
}

/**
 * @param {{ id?: string, valueId?: string, label: string, min: number, max: number, step?: number, value: string|number, suffix?: string, hint?: string }} options
 */
export function slider(options) {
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

/** @param {{ id: string, label: string, checked?: boolean }} options */
export function check(options) {
  const checked = options.checked ? ' checked' : '';
  return `<wa-checkbox class="ds-check" id="${esc(options.id)}"${checked}>${esc(options.label)}</wa-checkbox>`;
}

/**
 * @param {string} title
 * @param {{ on?: boolean, disabled?: boolean, preview?: string, label: string, detail: string, data?: Record<string, string|number|boolean> }[]} cards
 */
export function choiceGrid(title, cards) {
  const items = cards.map((card) => {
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
  }).join('');
  const legend = title ? `<legend class="ds-choice-title">${esc(title)}</legend>` : '';
  return `<fieldset class="ds-choices">${legend}<div class="ds-choice-grid" role="radiogroup"${title ? ` aria-label="${esc(title)}"` : ''}>${items}</div></fieldset>`;
}

/** @param {string} message */
export function note(message) {
  return `<p class="ds-note">${esc(message)}</p>`;
}

/** @param {string} message @param {'ok'|'err'|''} [tone] */
export function callout(message, tone) {
  const name = tone ? ` ds-callout-${tone}` : '';
  const variant = tone === 'ok' ? 'success' : tone === 'err' ? 'danger' : 'brand';
  return `<wa-callout class="ds-callout${name}" variant="${variant}" appearance="filled-outlined">${message}</wa-callout>`;
}

/** @param {string} label @param {string} value */
export function balance(label, value) {
  return `<div class="ds-balance"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
}

/** @param {string} label @param {string} control */
export function inline(label, control) {
  return `<div class="ds-inline"><span>${esc(label)}</span>${control}</div>`;
}

/** @param {{ label: string, value: string, tone?: string }[]} rows  tone: text | gold | signal | good | bad */
export function stats(rows) {
  return `<dl class="ds-stats">${rows.map((row) => {
    const tone = row.tone || 'text';
    return `<div><dt>${esc(row.label)}</dt><dd class="ds-stat-${tone}">${esc(row.value)}</dd></div>`;
  }).join('')}</dl>`;
}

/** @param {{ left?: string, right?: string, compact?: boolean }} [options] */
export function logo(options = {}) {
  const left = options.left || 'bajaj';
  const right = options.right || 'GO';
  const compact = options.compact ? ' ds-logo-compact' : '';
  return `<div class="ds-logo-wrap${compact}">
    <div class="ds-speed" aria-hidden="true"><span></span><span></span><span></span></div>
    <div class="ds-logo"><span class="ds-logo-left">${esc(left)}</span><span class="ds-logo-right">${esc(right)}</span></div>
  </div>`;
}

/** @param {string} label @param {'plain'|'warm'|'warn'|'good'} [tone] */
export function tag(label, tone) {
  const name = tone && tone !== 'plain' ? ` ds-tag-${tone}` : '';
  const variant = tone === 'good' ? 'success' : tone === 'warn' ? 'danger' : tone === 'warm' ? 'warning' : 'neutral';
  return `<wa-badge class="ds-tag${name}" variant="${variant}" appearance="outlined">${esc(label)}</wa-badge>`;
}

/** @param {{ color: string, title: string, on?: boolean, data?: Record<string, string|number> }} options */
export function swatch(options) {
  const on = options.on ? ' ds-swatch-on' : '';
  return `<button type="button" class="ds-swatch${on}" style="background:${esc(options.color)}" title="${esc(options.title)}"${dataAttrs(options.data)}></button>`;
}

/** @param {string} label @param {string} items */
export function swatchRow(label, items) {
  return `<div class="ds-swatches"><span>${esc(label)}</span>${items}</div>`;
}

/**
 * @param {{ on?: boolean, mark?: string, title: string, meta?: string, detail?: string, extra?: string, footer?: string, aside?: string }} options
 */
export function card(options) {
  const on = options.on ? ' ds-card-on' : '';
  const mark = options.mark ? `<div class="ds-card-mark">${icon(options.mark)}</div>` : '';
  const meta = options.meta ? `<span class="ds-card-meta">${options.meta}</span>` : '';
  const detail = options.detail ? `<small>${esc(options.detail)}</small>` : '';
  const aside = options.aside ? `<div class="ds-card-aside">${options.aside}</div>` : '';
  const footer = options.footer ? `<div class="ds-card-footer">${options.footer}</div>` : '';
  return `<li><wa-card class="ds-card${on}">${mark}<div class="ds-card-main"><header><b>${esc(options.title)}</b>${meta}</header>${detail}${options.extra || ''}${footer}</div>${aside}</wa-card></li>`;
}

/** @param {string} inner */
export function rows(inner) {
  return `<ul class="ds-rows">${inner}</ul>`;
}

/** @param {{ icon: string, title: string, detail: string, price: string, disabled?: boolean, data?: Record<string, string|number> }} options */
export function listItem(options) {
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
 * @param {{ start: string, items: string, status: string, bike?: string, footer: string, tools: string }} parts
 */
export function hubScreen(parts) {
  return `<div class="ds-hub">
    <div class="ds-hub-brand">${logo()}</div>
    <div class="ds-hub-status">${parts.status}</div>
    <nav class="ds-hub-nav" aria-label="Главное меню">${parts.start}${parts.items}</nav>
    ${parts.bike ? `<section class="ds-hub-bike" aria-label="Выбранный мотоцикл">${parts.bike}</section>` : ''}
    <div class="ds-hub-foot"><small>${esc(parts.footer)}</small>${parts.tools}</div>
  </div>`;
}

/** Главная кнопка хаба. @param {{ id: string, label: string, sub?: string, icon?: string }} o */
export function hubStart(o) {
  return `<button type="button" class="ds-hub-go" id="${esc(o.id)}">${icon(o.icon || 'play-fill')}<b>${esc(o.label)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</button>`;
}

/** Пункт навигации хаба: номер, подпись, подсказка справа. @param {{ id: string, index: number, label: string, meta?: string, metaOn?: boolean }} o */
export function hubItem(o) {
  const idx = String(o.index).padStart(2, '0');
  const meta = o.meta ? `<span class="meta${o.metaOn ? ' on' : ''}">${esc(o.meta)}</span>` : '<span></span>';
  return `<button type="button" class="ds-hub-item" id="${esc(o.id)}"><span class="idx">${idx}</span><span class="lbl">${esc(o.label)}</span>${meta}</button>`;
}

/** Карточка выбранного мотоцикла в хабе. @param {{ name: string, linkId?: string, link?: string, facts: [string, string][] }} o */
export function hubBike(o) {
  const link = o.linkId ? `<button type="button" class="ds-link" id="${esc(o.linkId)}">${esc(o.link || 'Сменить')} ›</button>` : '';
  return `<p class="ds-kicker">Выбранный мотоцикл</p>
    <div class="ds-hub-bike-name"><b>${esc(o.name)}</b>${link}</div>
    <div class="ds-hub-facts">${o.facts.map(([k, v]) => `<div>${esc(k)}<b>${esc(v)}</b></div>`).join('')}</div>`;
}

/** Плашка «подпись — значение» (баланс). @param {{ id?: string, label: string, value: string }} o */
export function chip(o) {
  const id = o.id ? ` id="${esc(o.id)}"` : '';
  return `<span class="ds-chip"><span>${esc(o.label)}</span><b${id}>${esc(o.value)}</b></span>`;
}

/**
 * Страница раздела на весь экран. `body` — содержимое (прокручивается),
 * `actions` — кнопки панели снизу (главная — последней), `note` — пояснение
 * слева от них, `aside` — справа в верхней панели (баланс, кнопки).
 * `pad: false` — тело без отступов (у страницы своя сетка во всю ширину).
 * @param {{ title: string, crumb?: string, backId: string, aside?: string, body: string, actions?: string, note?: string, pad?: boolean, className?: string }} o
 */
export function page(o) {
  const crumb = o.crumb === '' ? '' : `<span class="up">${esc(o.crumb || 'Меню')} /</span>`;
  const aside = o.aside ? `<div class="ds-topbar-aside">${o.aside}</div>` : '';
  const foot = o.actions || o.note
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
 * @param {{ title: string, kicker?: string, icon?: string, tone?: 'danger', aside?: string, body: string, actions?: string }} o
 */
export function sheet(o) {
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
 * @param {{ on?: boolean, locked?: boolean, title: string, sub?: string, side?: string, data?: Record<string, string|number|boolean>, label?: string }} o
 */
export function selectRow(o) {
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
 * @param {{ icon?: string, label: string, pct: number, action?: string }} o
 */
export function meterRow(o) {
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
 * @param {{ icon?: string, title: string, sub?: string, side?: string, action?: string, on?: boolean, hint?: string }} o
 */
export function actionRow(o) {
  const hint = o.hint ? ` title="${esc(o.hint)}"` : '';
  return `<li class="ds-act${o.on ? ' on' : ''}"${hint}>
    ${o.icon ? `<span class="ds-act-icon">${icon(o.icon)}</span>` : ''}
    <span class="ds-act-main"><b>${esc(o.title)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span>
    <span class="ds-act-side">${o.side || ''}</span>
    <span class="ds-act-btn">${o.action || ''}</span>
  </li>`;
}

/** Две кнопки в ряд (второстепенные действия шторки). @param {string} a @param {string} b */
export function pair(a, b) {
  return `<div class="ds-pair">${a}${b}</div>`;
}

/* ---------- Шрифт: интерфейс и надписи на канвасе ---------- */

/** Семейство интерфейса (то же, что --ds-font в design.css). Есть 400, 600 и 700. */
export const UI_FONT = '"Fira Sans Condensed", "Roboto Condensed", "Arial Narrow", sans-serif';

/**
 * `ctx.font` для надписей в мире и на приборной панели: тот же шрифт, что и в
 * интерфейсе. Вес выше 700 сводится к 700 — других начертаний в сборке нет.
 * @param {number} weight @param {number} px
 */
export function canvasFont(weight, px) {
  return `${Math.min(700, Math.round(weight / 100) * 100)} ${px}px ${UI_FONT}`;
}

/**
 * Ждёт, пока загрузятся начертания интерфейса: текстуры с надписями рисуются один
 * раз при старте, и без шрифта они остались бы с запасным. Не дольше maxMs.
 */
export function fontsReady(maxMs = 1500) {
  const fonts = typeof document !== 'undefined' ? document.fonts : null;
  if (!fonts) return Promise.resolve();
  const load = Promise.all([400, 600, 700].map((w) => fonts.load(`${w} 16px "Fira Sans Condensed"`, 'Аа Zz 09')));
  return Promise.race([load, new Promise((r) => setTimeout(r, maxMs))]).catch(() => {});
}

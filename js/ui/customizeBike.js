/* =========================================================================
 * UI: КАСТОМИЗАЦИЯ МОТОЦИКЛА
 * -------------------------------------------------------------------------
 * Экран с вращающимся превью и вкладками: цвет, наклейки, выхлоп, фары,
 * шины. Изменение сохраняется сразу и перестраивает только превью.
 * Заблокированные варианты показываются с замком и условием открытия.
 * ========================================================================= */
import { button, choiceGrid, icon, page, tabs, tag } from '@bajajgo/design';
import {
  CUSTOM_COLORS,
  EXHAUST_OPTIONS,
  HEADLIGHT_OPTIONS,
  SMOKE_COLORS,
  STICKERS,
  TIRE_OPTIONS,
  isCustomizationUnlocked,
  stickerDataUrl,
  unlockLabel
} from '../customization.js';
import { G } from '../state.js';
import { showScreen } from './screen.js';

const $ = G.$;

const TAB_ITEMS = /** @type {[string, string][]} */ ([
  ['color', 'Цвет'],
  ['sticker', 'Наклейки'],
  ['exhaust', 'Выхлоп'],
  ['headlight', 'Фары'],
  ['tires', 'Шины']
]);

let activeTab = 'color';

function colorCss(hex) {
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
}

function lockBadge(unlocked) {
  return unlocked ? '' : `<span class="customize-lock" aria-hidden="true">${icon('lock-fill')}</span>`;
}

function colorPreview(option, unlocked) {
  const fill = option.hex === null
    ? 'linear-gradient(135deg,#2a3038 0 50%,#48505c 50% 100%)'
    : colorCss(option.hex);
  return `<span class="customize-chip" style="background:${fill}">${lockBadge(unlocked)}</span>`;
}

function stickerPreview(option, unlocked) {
  const src = option.id === 'none' ? '' : stickerDataUrl(option.id, 96);
  const inner = src
    ? `<img class="customize-sticker" src="${src}" alt="">`
    : `<span class="customize-glyph">${icon('x-lg')}</span>`;
  return `<span class="customize-art">${inner}${lockBadge(unlocked)}</span>`;
}

function glyphPreview(glyph, tone, unlocked) {
  const style = tone ? ` style="color:${tone}"` : '';
  return `<span class="customize-art"><span class="customize-glyph"${style}>${icon(glyph)}</span>${lockBadge(unlocked)}</span>`;
}

function smokePreview(option, unlocked) {
  return `<span class="customize-art"><span class="customize-chip customize-chip-sm" style="background:${colorCss(option.hex)}"></span>${lockBadge(unlocked)}</span>`;
}

function cards(list, activeId, kind, preview) {
  return list.map(option => {
    const unlocked = isCustomizationUnlocked(option);
    return {
      on: option.id === activeId,
      disabled: !unlocked,
      label: option.name,
      detail: unlocked ? (option.desc || '') : unlockLabel(option),
      preview: preview(option, unlocked),
      // Ключи с дефисом: HTML опускает регистр атрибутов, dataset читает camelCase.
      data: { 'customize-kind': kind, 'customize-option': option.id }
    };
  });
}

/**
 * @param {string} [bikeId]
 * @param {string} [tab]
 */
export function renderBikeCustomization(bikeId = G.shopPreviewId || G.selectedBikeId, tab = activeTab) {
  const bike = (G.bikeCatalog || []).find(b => b.id === bikeId);
  if (!bike) {
    if (G.renderShop) G.renderShop();
    return;
  }
  activeTab = tab;
  G.currentScreen = 'customize';
  G.shopPreviewId = bike.id;

  const cfg = G.getBikeCustomization ? G.getBikeCustomization(bike.id) : null;
  const current = cfg || { color: null, sticker: 'none', exhaust: 'stock', headlight: 'halogen', tires: 'road', smokeColor: 'gray' };
  const owned = G.ownedBikes.includes(bike.id);

  const activeColorId = (() => {
    if (current.color === null) return 'default';
    const found = CUSTOM_COLORS.find(c => c.hex === current.color);
    return found ? found.id : 'default';
  })();

  const bodies = {
    color: choiceGrid('Цвет кузова', cards(CUSTOM_COLORS, activeColorId, 'color', colorPreview)),
    sticker: choiceGrid('Наклейки', cards(STICKERS, current.sticker, 'sticker', stickerPreview)),
    exhaust: choiceGrid('Выхлоп', cards(EXHAUST_OPTIONS, current.exhaust, 'exhaust', (o, u) => glyphPreview('wind', null, u)))
      + choiceGrid('Цвет дыма', cards(SMOKE_COLORS, current.smokeColor, 'smokeColor', smokePreview))
      + `<p class="customize-hint">${G.seasonPassActive
        ? 'Цветной дым активен: сезонный пропуск получен.'
        : 'Цвет дыма открывается с сезонным пропуском.'}</p>
        ${G.seasonPassActive ? '' : tag('Сезонный пропуск', 'warm')}`,
    headlight: choiceGrid('Фары', cards(HEADLIGHT_OPTIONS, current.headlight, 'headlight',
      (o, u) => glyphPreview('lightbulb-fill', o.id === 'diode' ? '#dff4ff' : '#ffd98a', u))),
    tires: choiceGrid('Шины', cards(TIRE_OPTIONS, current.tires, 'tires',
      (o, u) => glyphPreview('circle', o.id === 'offroad' ? '#a9c46c' : (o.id === 'sport' ? '#7fc4e8' : null), u)))
  };

  const overlay = showScreen('page', page({
    title: 'Кастомизация',
    crumb: 'Гараж',
    backId: 'customize-back',
    pad: false,
    className: 'customize-page',
    body: `<div class="customize-grid">
      <div class="customize-stage">
        <div id="shop-preview" class="shop-preview" role="img" aria-label="3D-модель ${bike.name}"></div>
        <p class="customize-stage-note">${bike.name}${owned ? '' : ' · не куплен'}</p>
      </div>
      <div class="customize-panel">${tabs(TAB_ITEMS, activeTab, bodies)}</div>
    </div>`,
    actions: button({ variant: 'primary', icon: 'check-lg', label: 'Готово', data: { 'customize-done': '1' } })
  }));

  const tabGroup = overlay.querySelector('wa-tab-group.ds-tabs');
  if (tabGroup) {
    tabGroup.addEventListener('wa-tab-show', (event) => {
      const name = /** @type {any} */ (event).detail && /** @type {any} */ (event).detail.name;
      if (name) activeTab = name;
    });
  }

  overlay.querySelectorAll('[data-customize-kind]').forEach(el => {
    if (!(el instanceof HTMLElement)) return;
    el.addEventListener('click', () => {
      if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return;
      const kind = el.dataset.customizeKind;
      const value = el.dataset.customizeOption;
      if (!kind || value == null) return;
      const patch = {};
      if (kind === 'color') {
        const option = CUSTOM_COLORS.find(c => c.id === value);
        patch.color = option ? option.hex : null;
      } else {
        patch[kind] = value;
      }
      if (G.setBikeCustomization) G.setBikeCustomization(bike.id, patch);
      if (G.saveBikeCustomization) G.saveBikeCustomization();
      if (bike.id === G.selectedBikeId) {
        if (G.applyBikeCustomization) G.applyBikeCustomization(bike.id);
        if (G.syncVehicleAndCameraVisibility) G.syncVehicleAndCameraVisibility(true);
      }
      renderBikeCustomization(bike.id, activeTab);
    });
  });

  const back = () => {
    if (G.renderShop) G.renderShop();
    else if (G.renderMainMenu) G.renderMainMenu();
  };
  $('customize-back').addEventListener('click', back);
  const done = overlay.querySelector('[data-customize-done]');
  if (done) done.addEventListener('click', back);

  if (G.openShopPreview) G.openShopPreview(bike.id);
}

G.renderBikeCustomization = renderBikeCustomization;

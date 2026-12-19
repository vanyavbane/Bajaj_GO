/* =========================================================================
 * UI: КАСТОМИЗАЦИЯ МОТОЦИКЛА
 * -------------------------------------------------------------------------
 * Экран с вращающимся превью и вкладками: цвет, наклейки, выхлоп, фары,
 * шины. Цвет и остальные настройки сохраняются сразу. Наклейки живут в
 * pending-состоянии: их можно добавлять, двигать и удалять, а «Сохранить»
 * фиксирует расстановку. «Отмена»/Escape/уход возвращают прежнюю.
 * ========================================================================= */
import { button, choiceGrid, chip, icon, page, tabs, tag } from '@bajajgo/design';
import { rubles } from '../engine/economy/money.js';
import {
  CUSTOM_COLORS,
  EXHAUST_OPTIONS,
  HEADLIGHT_OPTIONS,
  SEASON_COLORS,
  SMOKE_COLORS,
  STICKERS,
  STICKER_LIMIT,
  STICKER_PRICE,
  TIRE_OPTIONS,
  isCustomizationUnlocked,
  isStickerOwned,
  purchaseSticker,
  stickerDataUrl,
  unlockLabel
} from '../customization/index.js';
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

function parseHex(value) {
  const parsed = parseInt(String(value || '').replace('#', ''), 16);
  return Number.isFinite(parsed) ? (parsed & 0xffffff) : null;
}

/** Сезонная палитра: свотчи и пипетка. Без пропуска всё показывается закрытым. */
function seasonPalette(currentHex) {
  const unlocked = !!G.seasonPassActive;
  const activeHex = currentHex === null ? null : (currentHex & 0xffffff);
  const swatches = SEASON_COLORS.map(option => {
    const on = activeHex === option.hex;
    const lock = unlocked
      ? ''
      : `<span class="customize-swatch-lock" aria-hidden="true">${icon('lock-fill')}</span>`;
    return `<button type="button" class="customize-swatch${on ? ' is-on' : ''}${unlocked ? '' : ' is-locked'}"
      style="background:${colorCss(option.hex)}"
      title="${option.name}${unlocked ? '' : ' · Сезонный пропуск'}"
      data-customize-color="${colorCss(option.hex)}"${unlocked ? '' : ' aria-disabled="true"'}>${lock}</button>`;
  }).join('');
  const isCustom = activeHex !== null
    && !CUSTOM_COLORS.some(c => c.hex === activeHex)
    && !SEASON_COLORS.some(c => c.hex === activeHex);
  const pickerValue = isCustom ? colorCss(/** @type {number} */ (activeHex)) : '#7a5cff';
  const pickerLabel = isCustom ? `Свой цвет: ${colorCss(/** @type {number} */ (activeHex))}` : 'Выбрать любой цвет';
  return `<fieldset class="ds-choices customize-palette">
    <legend class="ds-choice-title">Своя палитра</legend>
    <p class="customize-palette-status">${tag('Сезонный пропуск', 'warm')}
      <span>${unlocked ? 'Любой оттенок и расширенный набор цветов.' : 'Палитра откроется вместе с пропуском.'}</span>
    </p>
    <div class="customize-swatches" role="group" aria-label="Сезонная палитра">${swatches}</div>
    <label class="customize-picker${unlocked ? '' : ' is-locked'}">
      <input type="color" value="${pickerValue}" data-customize-picker${unlocked ? '' : ' disabled'} aria-label="Выбрать любой цвет">
      <span class="customize-picker-label">${pickerLabel}</span>
    </label>
  </fieldset>`;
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
 * Наклейки, которые вообще можно показать: заблокированные достижением или
 * ещё не полученной наградой пропуска скрыты, а не висят серыми с замком.
 * Магазинные наклейки без условия видны всегда — их можно купить.
 */
function visibleStickerOptions(list) {
  return list.filter(option => option.id !== 'none'
    && (isCustomizationUnlocked(option) || !option.unlock));
}

/**
 * Карточки наклеек: цена у некупленных, «Куплено» у приобретённых.
 */
function stickerCards(list, placements, selectedId) {
  return visibleStickerOptions(list).map(option => {
    const unlocked = isCustomizationUnlocked(option);
    const owned = isStickerOwned(option.id);
    const count = placements.filter(item => item.id === option.id).length;
    let detail = '';
    if (!unlocked) detail = unlockLabel(option);
    else if (!owned) detail = `Купить за ${rubles(STICKER_PRICE)}`;
    else detail = count ? `На мотоцикле: ${count}` : 'Куплено';
    return {
      on: owned && option.id === selectedId,
      disabled: !unlocked,
      label: option.name,
      detail,
      preview: stickerPreview(option, unlocked),
      data: { 'customize-kind': 'sticker', 'customize-option': option.id }
    };
  });
}

function selectedStickerPanel(placements, selected) {
  const name = selected
    ? ((STICKERS.find(item => item.id === selected.id) || {}).name || selected.id)
    : '';
  const actions = selected
    ? `<div class="customize-sticker-actions">
        ${button({ variant: 'danger', icon: 'x-lg', label: 'Удалить', data: { 'customize-remove-sticker': selected.uid } })}
        ${button({ variant: 'ghost', label: 'Снять выделение', data: { 'customize-deselect': '1' } })}
      </div>`
    : '';
  return `<div class="customize-sticker-panel">
    <div class="customize-sticker-head">
      <span>Наклеек: <b>${placements.length}</b> / ${STICKER_LIMIT}</span>
      <span>${selected ? `Выбрана: <b>${name}</b>` : 'Нажмите на наклейку на мотоцикле'}</span>
    </div>
    <p class="customize-hint">Выберите наклейку — она появится на мотоцикле. Затем перетащите её мышью или пальцем.</p>
    ${actions}
    <p class="customize-message" id="customize-message" role="status"></p>
  </div>`;
}

function showMessage(text) {
  const node = document.getElementById('customize-message');
  if (node) node.textContent = text;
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

  // Расстановка наклеек редактируется отдельно от сохранения: уход без
  // «Сохранить» вернёт прежнюю.
  if (G.beginStickerEdit) G.beginStickerEdit(bike.id);

  const cfg = G.getBikeCustomization ? G.getBikeCustomization(bike.id) : null;
  const current = cfg || { color: null, sticker: 'none', stickers: [], exhaust: 'stock', headlight: 'halogen', tires: 'road', smokeColor: 'gray' };
  const placements = G.getStickerPlacements ? G.getStickerPlacements(bike.id) : current.stickers;
  const selectedUid = G.getSelectedStickerUid ? G.getSelectedStickerUid() : null;
  const selected = placements.find(item => item.uid === selectedUid) || null;
  const owned = G.ownedBikes.includes(bike.id);

  const activeColorId = (() => {
    if (current.color === null) return 'default';
    const found = CUSTOM_COLORS.find(c => c.hex === current.color);
    // Свой/сезонный цвет не должен подсвечивать «Заводской».
    return found ? found.id : '__custom__';
  })();

  const stickerGroups = /** @type {[string, typeof STICKERS][]} */ ([
    ['Наклейки', STICKERS.filter(s => (s.group || 'basic') === 'basic')],
    ['Биомы', STICKERS.filter(s => s.group === 'biome')],
    ['Слоганы', STICKERS.filter(s => s.group === 'slogan')],
    ['Сезонные', STICKERS.filter(s => s.group === 'season')]
  ]);

  const bodies = {
    color: choiceGrid('Цвет кузова', cards(CUSTOM_COLORS, activeColorId, 'color', colorPreview))
      + seasonPalette(current.color),
    sticker: selectedStickerPanel(placements, selected)
      + stickerGroups
        .map(([title, list]) => {
          const visible = visibleStickerOptions(list);
          return visible.length
            ? choiceGrid(title, stickerCards(visible, placements, selected ? selected.id : ''))
            : '';
        })
        .join(''),
    exhaust: choiceGrid('Выхлоп', cards(EXHAUST_OPTIONS, current.exhaust, 'exhaust', (_o, u) => glyphPreview('wind', null, u)))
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
    aside: chip({ id: 'customize-bank', label: 'Баланс', value: rubles(G.bankPoints) }),
    body: `<div class="customize-grid">
      <div class="customize-stage">
        <div id="shop-preview" class="shop-preview" role="img" aria-label="3D-модель ${bike.name}"></div>
        <p class="customize-stage-note">${bike.name}${owned ? '' : ' · не куплен'}</p>
      </div>
      <div class="customize-panel">${tabs(TAB_ITEMS, activeTab, bodies)}</div>
    </div>`,
    actions: button({ variant: 'ghost', label: 'Отмена', data: { 'customize-cancel': '1' } })
      + button({ variant: 'primary', icon: 'check-lg', label: 'Сохранить', data: { 'customize-save': '1' } })
  }));

  const tabGroup = overlay.querySelector('wa-tab-group.ds-tabs');
  if (tabGroup) {
    tabGroup.addEventListener('wa-tab-show', (event) => {
      const name = event instanceof CustomEvent && event.detail && typeof event.detail.name === 'string'
        ? event.detail.name
        : '';
      if (name) activeTab = name;
    });
  }

  const rerender = () => renderBikeCustomization(bike.id, activeTab);

  const commit = (patch) => {
    if (G.setBikeCustomization) G.setBikeCustomization(bike.id, patch);
    if (G.saveBikeCustomization) G.saveBikeCustomization();
    if (bike.id === G.selectedBikeId) {
      if (G.applyBikeCustomization) G.applyBikeCustomization(bike.id);
      if (G.syncVehicleAndCameraVisibility) G.syncVehicleAndCameraVisibility(true);
    }
    rerender();
  };

  const addSticker = (stickerId) => {
    const option = STICKERS.find(item => item.id === stickerId);
    if (!option || option.id === 'none') return;
    if (!isCustomizationUnlocked(option)) {
      showMessage(unlockLabel(option));
      return;
    }
    const list = G.getStickerPlacements ? G.getStickerPlacements(bike.id) : placements;
    if (list.length >= STICKER_LIMIT) {
      showMessage(`Лимит: ${STICKER_LIMIT} наклеек на мотоцикл.`);
      return;
    }
    if (!isStickerOwned(option.id)) {
      const purchase = purchaseSticker(option.id);
      if (!purchase.ok) {
        showMessage(purchase.reason === 'money'
          ? `Недостаточно средств. Нужно ${rubles(STICKER_PRICE)}.`
          : 'Наклейка пока недоступна.');
        return;
      }
    }
    const added = G.addBikeSticker ? G.addBikeSticker(option.id) : { ok: false, reason: 'api' };
    if (!added.ok) {
      showMessage(added.reason === 'limit'
        ? `Лимит: ${STICKER_LIMIT} наклеек на мотоцикл.`
        : 'Не удалось добавить наклейку.');
      return;
    }
    rerender();
  };

  overlay.querySelectorAll('[data-customize-kind]').forEach(el => {
    if (!(el instanceof HTMLElement)) return;
    el.addEventListener('click', () => {
      if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return;
      const kind = el.dataset.customizeKind;
      const value = el.dataset.customizeOption;
      if (!kind || value == null) return;
      if (kind === 'sticker') {
        addSticker(value);
        return;
      }
      const patch = {};
      if (kind === 'color') {
        const option = CUSTOM_COLORS.find(c => c.id === value);
        patch.color = option ? option.hex : null;
      } else {
        patch[kind] = value;
      }
      commit(patch);
    });
  });

  overlay.querySelectorAll('[data-customize-remove-sticker]').forEach(el => {
    if (!(el instanceof HTMLElement)) return;
    el.addEventListener('click', () => {
      const uid = el.dataset.customizeRemoveSticker;
      if (uid && G.removeBikeSticker) G.removeBikeSticker(uid);
      rerender();
    });
  });

  overlay.querySelectorAll('[data-customize-deselect]').forEach(el => {
    if (!(el instanceof HTMLElement)) return;
    el.addEventListener('click', () => {
      if (G.selectBikeSticker) G.selectBikeSticker(null);
      rerender();
    });
  });

  // Свотчи сезонной палитры.
  overlay.querySelectorAll('[data-customize-color]').forEach(el => {
    if (!(el instanceof HTMLElement)) return;
    el.addEventListener('click', () => {
      if (!G.seasonPassActive || el.getAttribute('aria-disabled') === 'true') return;
      const hex = parseHex(el.dataset.customizeColor);
      if (hex !== null) commit({ color: hex });
    });
  });

  // Пипетка: change срабатывает после закрытия системного палитра, поэтому
  // перерисовка экрана не рвёт выбор.
  const picker = overlay.querySelector('[data-customize-picker]');
  if (picker instanceof HTMLInputElement) {
    picker.addEventListener('change', () => {
      if (!G.seasonPassActive) return;
      const hex = parseHex(picker.value);
      if (hex !== null) commit({ color: hex });
    });
  }

  const finish = (save) => {
    if (save) {
      if (G.saveStickerEdit) G.saveStickerEdit();
    } else if (G.cancelStickerEdit) {
      G.cancelStickerEdit();
    }
    if (G.renderShop) G.renderShop();
    else if (G.renderMainMenu) G.renderMainMenu();
  };

  // Escape и системная кнопка «Назад» работают как «Отмена».
  G.leaveBikeCustomization = () => finish(false);

  const back = () => finish(false);
  $('customize-back').addEventListener('click', back);
  const cancel = overlay.querySelector('[data-customize-cancel]');
  if (cancel) cancel.addEventListener('click', back);
  const save = overlay.querySelector('[data-customize-save]');
  if (save) save.addEventListener('click', () => finish(true));

  if (G.openShopPreview) G.openShopPreview(bike.id);
}

G.renderBikeCustomization = renderBikeCustomization;

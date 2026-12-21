/* =========================================================================
 * UI: КАСТОМИЗАЦИЯ МОТОЦИКЛА
 * -------------------------------------------------------------------------
 * Экран с вращающимся превью и вкладками: цвет, наклейки, выхлоп, фары,
 * шины. Наклейки живут в pending-состоянии: «Сохранить» фиксирует, «Отмена»
 * и уход возвращают прежнюю расстановку.
 * ========================================================================= */
import { button, choiceGrid, chip, icon, page, tabs, tag } from '@bajajgo/design';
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
  addBikeSticker,
  applyBikeCustomization,
  beginStickerEdit,
  cancelStickerEdit,
  getSelectedStickerUid,
  getStickerPlacements,
  isCustomizationUnlocked,
  isStickerOwned,
  purchaseSticker,
  removeBikeSticker,
  saveStickerEdit,
  selectBikeSticker,
  stickerDataUrl,
  unlockLabel,
} from '../customization/index.js';
import { rubles } from '../engine/economy/money.js';
import type { BikeCustomization, StickerPlacement } from '../game-state.d.ts';
import { G } from '../state.js';
import { showScreen } from './screen.js';
import { renderShop } from './shop.js';
import { getBikeCustomization, saveBikeCustomization, setBikeCustomization } from '../customization/store.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { openShopPreview } from '../shopPreview.js';
import { bikeCatalog, ownedBikes } from '../catalog.js';

const TAB_ITEMS: [string, string][] = [
  ['color', 'Цвет'],
  ['sticker', 'Наклейки'],
  ['exhaust', 'Выхлоп'],
  ['headlight', 'Фары'],
  ['tires', 'Шины'],
];

const STICKER_GROUPS: readonly [string, string][] = [
  ['Наклейки', 'basic'],
  ['Биомы', 'biome'],
  ['Слоганы', 'slogan'],
  ['Сезонные', 'season'],
];

let activeTab = 'color';
/** Выход с открытого экрана: сохранить или отменить правку наклеек. */
let leaveOpen: (() => void) | null = null;

/** Escape на экране кастомизации: тот же выход, что и кнопка «Назад». */
export function leaveBikeCustomization(): void {
  if (leaveOpen) leaveOpen();
  else renderShop();
}

const colorCss = (hex: number) => `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
const lockBadge = (unlocked: boolean) =>
  unlocked ? '' : `<span class="customize-lock" aria-hidden="true">${icon('lock-fill')}</span>`;
const parseHex = (value: string | undefined) => {
  const n = Number.parseInt(String(value || '').replace('#', ''), 16);
  return Number.isFinite(n) ? n & 0xffffff : null;
};

const glyphPreview = (glyph: string, tone: string | null, unlocked: boolean) =>
  `<span class="customize-art"><span class="customize-glyph"${tone ? ` style="color:${tone}"` : ''}>${icon(glyph)}</span>${lockBadge(unlocked)}</span>`;

function showMessage(text: string): void {
  const node = document.getElementById('customize-message');
  if (node) node.textContent = text;
}

/** Сезонная палитра: свотчи и пипетка. Без пропуска всё показывается закрытым. */
function seasonPalette(currentHex: number | null): string {
  const unlocked = !!G.seasonPassActive;
  const activeHex = currentHex === null ? null : currentHex & 0xffffff;
  const lockIcon = unlocked ? '' : `<span class="customize-swatch-lock" aria-hidden="true">${icon('lock-fill')}</span>`;
  const swatches = SEASON_COLORS.map((opt) => {
    const css = colorCss(opt.hex ?? 0);
    return `<button type="button" class="customize-swatch${activeHex === opt.hex ? ' is-on' : ''}${unlocked ? '' : ' is-locked'}"
      style="background:${css}" title="${opt.name}${unlocked ? '' : ' · Сезонный пропуск'}"
      data-customize-color="${css}"${unlocked ? '' : ' aria-disabled="true"'}>${lockIcon}</button>`;
  }).join('');
  const customHex =
    activeHex !== null &&
    !CUSTOM_COLORS.some((c) => c.hex === activeHex) &&
    !SEASON_COLORS.some((c) => c.hex === activeHex)
      ? activeHex
      : null;
  const pickerValue = customHex !== null ? colorCss(customHex) : '#7a5cff';
  return `<fieldset class="ds-choices customize-palette">
    <legend class="ds-choice-title">Своя палитра</legend>
    <p class="customize-palette-status">${tag('Сезонный пропуск', 'warm')}
      <span>${unlocked ? 'Любой оттенок и расширенный набор цветов.' : 'Палитра откроется вместе с пропуском.'}</span>
    </p>
    <div class="customize-swatches" role="group" aria-label="Сезонная палитра">${swatches}</div>
    <label class="customize-picker${unlocked ? '' : ' is-locked'}">
      <input type="color" value="${pickerValue}" data-customize-picker${unlocked ? '' : ' disabled'} aria-label="Выбрать любой цвет">
      <span class="customize-picker-label">${customHex !== null ? `Свой цвет: ${pickerValue}` : 'Выбрать любой цвет'}</span>
    </label>
  </fieldset>`;
}

function cards<T extends Parameters<typeof isCustomizationUnlocked>[0] & { id: string; name: string; desc?: string }>(
  list: readonly T[],
  activeId: string,
  kind: string,
  preview: (opt: T, unlocked: boolean) => string
) {
  return list.map((opt) => {
    const unlocked = isCustomizationUnlocked(opt);
    return {
      on: opt.id === activeId,
      disabled: !unlocked,
      label: opt.name,
      detail: unlocked ? opt.desc || '' : unlockLabel(opt),
      preview: preview(opt, unlocked),
      data: { 'customize-kind': kind, 'customize-option': opt.id },
    };
  });
}

function stickerGroupMarkup(title: string, group: string, placements: StickerPlacement[], selectedId: string): string {
  const visible = STICKERS.filter(
    (s) => s.id !== 'none' && (s.group || 'basic') === group && (isCustomizationUnlocked(s) || !s.unlock)
  );
  if (!visible.length) return '';
  return choiceGrid(
    title,
    visible.map((opt) => {
      const unlocked = isCustomizationUnlocked(opt);
      const owned = isStickerOwned(opt.id);
      const count = placements.filter((item) => item.id === opt.id).length;
      const src = stickerDataUrl(opt.id, 96);
      const art = src
        ? `<img class="customize-sticker" src="${src}" alt="">`
        : `<span class="customize-glyph">${icon('x-lg')}</span>`;
      return {
        on: owned && opt.id === selectedId,
        disabled: !unlocked,
        label: opt.name,
        detail: !unlocked
          ? unlockLabel(opt)
          : !owned
            ? `Купить за ${rubles(STICKER_PRICE)}`
            : count
              ? `На мотоцикле: ${count}`
              : 'Куплено',
        preview: `<span class="customize-art">${art}${lockBadge(unlocked)}</span>`,
        data: { 'customize-kind': 'sticker', 'customize-option': opt.id },
      };
    })
  );
}

function selectedStickerPanel(placements: StickerPlacement[], selected: StickerPlacement | null): string {
  const name = selected ? STICKERS.find((item) => item.id === selected.id)?.name || selected.id : '';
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

export function renderBikeCustomization(
  bikeId: string = G.shopPreviewId || G.selectedBikeId,
  tab: string = activeTab
): void {
  const bike = (bikeCatalog || []).find((b) => b.id === bikeId);
  if (!bike) {
    renderShop();
    return;
  }
  activeTab = tab;
  G.currentScreen = 'customize';
  G.shopPreviewId = bike.id;
  beginStickerEdit(bike.id);

  const current: BikeCustomization = getBikeCustomization(bike.id);
  const placements = getStickerPlacements(bike.id);
  const selectedUid = getSelectedStickerUid();
  const selected = placements.find((item) => item.uid === selectedUid) || null;
  const activeColorId =
    current.color === null ? 'default' : (CUSTOM_COLORS.find((c) => c.hex === current.color)?.id ?? '__custom__');

  const bodies = {
    color:
      choiceGrid(
        'Цвет кузова',
        cards(
          CUSTOM_COLORS,
          activeColorId,
          'color',
          (opt, u) =>
            `<span class="customize-chip" style="background:${opt.hex === null ? 'linear-gradient(135deg,#2a3038 0 50%,#48505c 50% 100%)' : colorCss(opt.hex)}">${lockBadge(u)}</span>`
        )
      ) + seasonPalette(current.color),
    sticker:
      selectedStickerPanel(placements, selected) +
      STICKER_GROUPS.map(([title, grp]) => stickerGroupMarkup(title, grp, placements, selected?.id ?? '')).join(''),
    exhaust:
      choiceGrid(
        'Выхлоп',
        cards(EXHAUST_OPTIONS, current.exhaust, 'exhaust', (_o, u) => glyphPreview('wind', null, u))
      ) +
      choiceGrid(
        'Цвет дыма',
        cards(
          SMOKE_COLORS,
          current.smokeColor,
          'smokeColor',
          (opt, u) =>
            `<span class="customize-art"><span class="customize-chip customize-chip-sm" style="background:${colorCss(opt.hex)}"></span>${lockBadge(u)}</span>`
        )
      ) +
      `<p class="customize-hint">${G.seasonPassActive ? 'Цветной дым активен: сезонный пропуск получен.' : 'Цвет дыма открывается с сезонным пропуском.'}</p>` +
      (G.seasonPassActive ? '' : tag('Сезонный пропуск', 'warm')),
    headlight: choiceGrid(
      'Фары',
      cards(HEADLIGHT_OPTIONS, current.headlight, 'headlight', (o, u) =>
        glyphPreview('lightbulb-fill', o.id === 'diode' ? '#dff4ff' : '#ffd98a', u)
      )
    ),
    tires: choiceGrid(
      'Шины',
      cards(TIRE_OPTIONS, current.tires, 'tires', (o, u) =>
        glyphPreview('circle', o.id === 'offroad' ? '#a9c46c' : o.id === 'sport' ? '#7fc4e8' : null, u)
      )
    ),
  };

  const overlay = showScreen(
    'page',
    page({
      title: 'Кастомизация',
      crumb: 'Гараж',
      backId: 'customize-back',
      pad: false,
      className: 'customize-page',
      aside: chip({ id: 'customize-bank', label: 'Баланс', value: rubles(G.bankPoints) }),
      body: `<div class="customize-grid">
      <div class="customize-stage">
        <div id="shop-preview" class="shop-preview" role="img" aria-label="3D-модель ${bike.name}"></div>
        <p class="customize-stage-note">${bike.name}${ownedBikes.includes(bike.id) ? '' : ' · не куплен'}</p>
      </div>
      <div class="customize-panel">${tabs(TAB_ITEMS, activeTab, bodies)}</div>
    </div>`,
      actions:
        button({ variant: 'ghost', label: 'Отмена', data: { 'customize-cancel': '1' } }) +
        button({ variant: 'primary', icon: 'check-lg', label: 'Сохранить', data: { 'customize-save': '1' } }),
    })
  );

  const rerender = () => renderBikeCustomization(bike.id, activeTab);
  const finish = (save: boolean) => {
    if (save) saveStickerEdit();
    else cancelStickerEdit();
    renderShop();
  };

  const commit = (patch: Partial<BikeCustomization>) => {
    setBikeCustomization(bike.id, patch);
    saveBikeCustomization();
    if (bike.id === G.selectedBikeId) {
      applyBikeCustomization(bike.id);
      syncVehicleAndCameraVisibility(true);
    }
    rerender();
  };

  const addSticker = (stickerId: string) => {
    const opt = STICKERS.find((item) => item.id === stickerId);
    if (!opt || opt.id === 'none') return;
    if (!isCustomizationUnlocked(opt)) {
      showMessage(unlockLabel(opt));
      return;
    }
    if (getStickerPlacements(bike.id).length >= STICKER_LIMIT) {
      showMessage(`Лимит: ${STICKER_LIMIT} наклеек на мотоцикл.`);
      return;
    }
    if (!isStickerOwned(opt.id)) {
      const res = purchaseSticker(opt.id);
      if (!res.ok) {
        showMessage(
          res.reason === 'money' ? `Недостаточно средств. Нужно ${rubles(STICKER_PRICE)}.` : 'Наклейка пока недоступна.'
        );
        return;
      }
    }
    const added = addBikeSticker(opt.id) ?? { ok: false, reason: 'api' };
    if (!added.ok) {
      showMessage(
        added.reason === 'limit' ? `Лимит: ${STICKER_LIMIT} наклеек на мотоцикл.` : 'Не удалось добавить наклейку.'
      );
      return;
    }
    rerender();
  };

  overlay.querySelector('wa-tab-group.ds-tabs')?.addEventListener('wa-tab-show', (event) => {
    const name = event instanceof CustomEvent && typeof event.detail?.name === 'string' ? event.detail.name : '';
    if (name) activeTab = name;
  });

  // Единый делегированный обработчик на корне экрана (уничтожается при перерисовке overlay).
  const screenRoot = overlay.firstElementChild || overlay;
  screenRoot.addEventListener('click', (event) => {
    const el = (event.target as Element | null)?.closest<HTMLElement>(
      '#customize-back,[data-customize-cancel],[data-customize-save],[data-customize-kind],[data-customize-remove-sticker],[data-customize-deselect],[data-customize-color]'
    );
    if (!el || !screenRoot.contains(el) || el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true')
      return;
    if (el.id === 'customize-back' || el.dataset.customizeCancel) {
      finish(false);
      return;
    }
    if (el.dataset.customizeSave) {
      finish(true);
      return;
    }
    if (el.dataset.customizeRemoveSticker) {
      removeBikeSticker(el.dataset.customizeRemoveSticker);
      rerender();
      return;
    }
    if (el.dataset.customizeDeselect) {
      selectBikeSticker(null);
      rerender();
      return;
    }
    if (el.dataset.customizeColor) {
      const hex = G.seasonPassActive ? parseHex(el.dataset.customizeColor) : null;
      if (hex !== null) commit({ color: hex });
      return;
    }
    const kind = el.dataset.customizeKind;
    const value = el.dataset.customizeOption;
    if (!kind || value == null) return;
    if (kind === 'sticker') {
      addSticker(value);
      return;
    }
    if (kind === 'color') commit({ color: CUSTOM_COLORS.find((c) => c.id === value)?.hex ?? null });
    else commit({ [kind]: value } as Partial<BikeCustomization>);
  });

  const picker = overlay.querySelector('[data-customize-picker]');
  if (picker instanceof HTMLInputElement) {
    picker.addEventListener('change', () => {
      const hex = G.seasonPassActive ? parseHex(picker.value) : null;
      if (hex !== null) commit({ color: hex });
    });
  }

  leaveOpen = () => finish(false);
  openShopPreview(bike.id);
}

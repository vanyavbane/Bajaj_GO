/* =========================================================================
 * UI: КАСТОМИЗАЦИЯ МОТОЦИКЛА
 * -------------------------------------------------------------------------
 * Экран с вращающимся превью и вкладками: цвет, наклейки, выхлоп, фары,
 * шины. Наклейки живут в pending-состоянии: «Сохранить» фиксирует, «Отмена»
 * и уход возвращают прежнюю расстановку.
 * ========================================================================= */

import {
  button,
  type ChoiceCard,
  chip,
  choiceGrid,
  type Html,
  html,
  icon,
  nothing,
  swatch,
  tabs,
  tag,
} from '@bajajgo/design';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { ownedBikes } from '../catalog.js';
import { bikeCatalog } from '../catalogData.js';
import { applyBikeCustomization } from '../customization/apply.js';
import {
  CUSTOM_COLORS,
  EXHAUST_OPTIONS,
  HEADLIGHT_OPTIONS,
  SEASON_COLORS,
  SMOKE_COLORS,
  STICKER_LIMIT,
  STICKER_PRICE,
  STICKERS,
  type StickerOption,
  stickerName,
  TIRE_OPTIONS,
} from '../customization/catalog.js';
import {
  addBikeSticker,
  beginStickerEdit,
  cancelStickerEdit,
  removeBikeSticker,
  saveStickerEdit,
  selectBikeSticker,
  selectedStickerUid,
  stickerPlacements,
} from '../customization/stickerEdit.js';
import {
  getBikeCustomization,
  isCustomizationUnlocked,
  isStickerOwned,
  purchaseSticker,
  setBikeCustomization,
  type Unlockable,
  unlockLabel,
} from '../customization/store.js';
import { stickerDataUrl } from '../customization/textures.js';
import { rubles } from '../engine/economy/money.js';
import type { BikeCustomization, StickerPlacement } from '../engine/save/schemas.js';
import { type Key, t } from '../i18n/index.js';
import { rich } from '../i18n/rich.js';
import { bikeName } from '../i18n/world.js';
import { openShopPreview, previewBikeId, setPreviewBike } from '../shopPreview.js';
import { G } from '../state.js';
import { showPage } from './screen.js';

type CustomTab = 'color' | 'sticker' | 'exhaust' | 'headlight' | 'tires';

const tabItems = (): [CustomTab, string][] => [
  ['color', t('customTabColor')],
  ['sticker', t('customTabSticker')],
  ['exhaust', t('customTabExhaust')],
  ['headlight', t('customTabHeadlight')],
  ['tires', t('customTabTires')],
];

const stickerGroups = (): [string, StickerOption['group']][] => [
  [t('customTabSticker'), 'basic'],
  [t('customGroupBiome'), 'biome'],
  [t('customGroupSlogan'), 'slogan'],
  [t('customGroupSeason'), 'season'],
];

let activeTab: CustomTab = 'color';
/** Ответ на последнее нажатие: показывается до следующего. */
let message = '';

const colorCss = (hex: number) => `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
const lockBadge = (unlocked: boolean) =>
  unlocked ? '' : html`<span class="customize-lock" aria-hidden="true">${icon('lock-fill')}</span>`;
const parseHex = (value: string) => Number.parseInt(value.slice(1), 16) & 0xffffff;

const glyphPreview = (glyph: string, tone: string | null, unlocked: boolean) =>
  html`<span class="customize-art"><span class="customize-glyph" style=${tone ? `color:${tone}` : nothing}>${icon(glyph)}</span>${lockBadge(unlocked)}</span>`;

/** Расширенная палитра: свотчи и пипетка. */
function seasonPalette(currentHex: number | null, onPick: (hex: number) => void): Html {
  const known = [...CUSTOM_COLORS, ...SEASON_COLORS].some((c) => c.hex === currentHex);
  const customHex = known ? null : currentHex;
  const pickerValue = customHex !== null ? colorCss(customHex) : '#7a5cff';
  const pick = (event: Event) => {
    if (event.currentTarget instanceof HTMLInputElement) onPick(parseHex(event.currentTarget.value));
  };
  return html`<fieldset class="ds-choices customize-palette">
    <legend class="ds-choice-title">${t('customOwnPalette')}</legend>
    <p class="customize-palette-status">${tag(t('customSeasonPassTag'), 'warm')}
      <span>${t('customPaletteHint')}</span>
    </p>
    <div class="ds-swatches" role="group" aria-label=${t('customPaletteAria')}>
      ${SEASON_COLORS.map((opt) =>
        swatch({
          color: colorCss(opt.hex),
          title: t(opt.name),
          on: currentHex === opt.hex,
          onClick: () => onPick(opt.hex),
        })
      )}
    </div>
    <label class="customize-picker">
      <input type="color" .value=${pickerValue} aria-label=${t('customPickAnyColor')} @change=${pick} />
      <span class="customize-picker-label">${customHex !== null ? t('customOwnColor', { hex: pickerValue }) : t('customPickAnyColor')}</span>
    </label>
  </fieldset>`;
}

function cards<T extends Unlockable & { name: Key; desc?: Key }>(
  list: readonly T[],
  activeId: string,
  preview: (opt: T, unlocked: boolean) => Html,
  onPick: (opt: T) => void
): ChoiceCard[] {
  return list.map((opt) => {
    const unlocked = isCustomizationUnlocked(opt);
    return {
      on: opt.id === activeId,
      disabled: !unlocked,
      label: t(opt.name),
      detail: !unlocked ? unlockLabel(opt) : opt.desc ? t(opt.desc) : '',
      preview: preview(opt, unlocked),
      onClick: () => onPick(opt),
    };
  });
}

function stickerGroup(
  title: string,
  group: StickerOption['group'],
  placements: readonly StickerPlacement[],
  selectedId: string,
  onPick: (opt: StickerOption) => void
): Html {
  const visible = STICKERS.filter((s) => s.group === group && isCustomizationUnlocked(s));
  if (!visible.length) return '';
  return choiceGrid(
    title,
    visible.map((opt) => {
      const owned = isStickerOwned(opt);
      const count = placements.filter((item) => item.id === opt.id).length;
      const src = stickerDataUrl(opt.id, 96);
      const art = src
        ? html`<img class="customize-sticker" src=${src} alt="" />`
        : html`<span class="customize-glyph">${icon('x-lg')}</span>`;
      return {
        on: owned && opt.id === selectedId,
        label: stickerName(opt),
        detail: !owned
          ? t('customBuySticker', { price: rubles(STICKER_PRICE) })
          : count
            ? t('customOnBike', { count })
            : t('customHave'),
        preview: html`<span class="customize-art">${art}</span>`,
        onClick: () => onPick(opt),
      };
    })
  );
}

function selectedStickerPanel(
  placements: readonly StickerPlacement[],
  selected: StickerPlacement | undefined,
  rerender: () => void
): Html {
  const name = selected ? stickerName(STICKERS.find(({ id }) => id === selected.id)!) : '';
  const act = (change: () => void) => () => {
    change();
    rerender();
  };
  return html`<div class="customize-sticker-panel">
    <div class="customize-sticker-head">
      <span>${rich('customStickerCount', { count: placements.length, limit: STICKER_LIMIT })}</span>
      <span>${selected ? rich('customStickerSelected', { name }) : t('customStickerSelectHint')}</span>
    </div>
    <p class="customize-hint">${t('customStickerPanelHint')}</p>
    ${
      selected
        ? html`<div class="customize-sticker-actions">
            ${button({ variant: 'danger', icon: 'x-lg', label: t('customRemove'), onClick: act(() => removeBikeSticker(selected.uid)) })}
            ${button({ label: t('customDeselect'), onClick: act(() => selectBikeSticker(null)) })}
          </div>`
        : ''
    }
    <p class="customize-message" role="status">${message}</p>
  </div>`;
}

/** Ставит наклейку, при необходимости покупая её. Возвращает, что пошло не так, или ''. */
function addSticker(bikeId: string, opt: StickerOption): string {
  if (stickerPlacements(bikeId).length >= STICKER_LIMIT) return t('customStickerLimit', { limit: STICKER_LIMIT });
  if (!isStickerOwned(opt) && !purchaseSticker(opt.id)) {
    return t('customNoMoney', { price: rubles(STICKER_PRICE) });
  }
  addBikeSticker(opt.id);
  return '';
}

export function renderBikeCustomization(
  onBack: () => void,
  bikeId: string = previewBikeId || G.selectedBikeId,
  tab: CustomTab = activeTab,
  header?: { title?: string; crumb?: string }
): void {
  const bike = bikeCatalog.find((b) => b.id === bikeId);
  if (!bike) {
    onBack();
    return;
  }
  activeTab = tab;
  setPreviewBike(bike.id);
  beginStickerEdit(bike.id);

  const current = getBikeCustomization(bike.id);
  const placements = stickerPlacements(bike.id);
  const selectedUid = selectedStickerUid();
  const selected = placements.find((item) => item.uid === selectedUid);
  const activeColorId =
    current.color === null ? 'default' : (CUSTOM_COLORS.find((c) => c.hex === current.color)?.id ?? '__custom__');

  const rerender = () => renderBikeCustomization(onBack, bike.id, activeTab, header);
  const finish = (save: boolean) => {
    if (save) saveStickerEdit();
    else cancelStickerEdit();
    onBack();
  };
  const commit = (patch: Partial<BikeCustomization>) => {
    setBikeCustomization(bike.id, patch);
    if (bike.id === G.selectedBikeId) {
      applyBikeCustomization();
      syncVehicleAndCameraVisibility(true);
    }
    rerender();
  };
  const pickSticker = (opt: StickerOption) => {
    message = addSticker(bike.id, opt);
    rerender();
  };

  const bodies: Record<CustomTab, Html> = {
    color: [
      choiceGrid(
        t('customBodyColor'),
        cards(
          CUSTOM_COLORS,
          activeColorId,
          (opt, u) =>
            html`<span class="customize-chip" style="background:${opt.hex === null ? 'linear-gradient(135deg,#2a3038 0 50%,#48505c 50% 100%)' : colorCss(opt.hex)}">${lockBadge(u)}</span>`,
          (opt) => commit({ color: opt.hex })
        )
      ),
      seasonPalette(current.color, (hex) => commit({ color: hex })),
    ],
    sticker: [
      selectedStickerPanel(placements, selected, rerender),
      stickerGroups().map(([title, grp]) => stickerGroup(title, grp, placements, selected?.id ?? '', pickSticker)),
    ],
    exhaust: [
      choiceGrid(
        t('customTabExhaust'),
        cards(
          EXHAUST_OPTIONS,
          current.exhaust,
          (_o, u) => glyphPreview('wind', null, u),
          (o) => commit({ exhaust: o.id })
        )
      ),
      choiceGrid(
        t('customSmokeColor'),
        cards(
          SMOKE_COLORS,
          current.smokeColor,
          (opt, u) =>
            html`<span class="customize-art"><span class="customize-chip customize-chip-sm" style="background:${colorCss(opt.hex)}"></span>${lockBadge(u)}</span>`,
          (opt) => commit({ smokeColor: opt.id })
        )
      ),
    ],
    headlight: choiceGrid(
      t('customTabHeadlight'),
      cards(
        HEADLIGHT_OPTIONS,
        current.headlight,
        (o, u) => glyphPreview('lightbulb-fill', o.id === 'diode' ? '#dff4ff' : '#ffd98a', u),
        (o) => commit({ headlight: o.id })
      )
    ),
    tires: choiceGrid(
      t('customTabTires'),
      cards(
        TIRE_OPTIONS,
        current.tires,
        (o, u) => glyphPreview('circle', o.id === 'offroad' ? '#a9c46c' : o.id === 'sport' ? '#7fc4e8' : null, u),
        (o) => commit({ tires: o.id })
      )
    ),
  };

  showPage('customize', {
    title: header?.title ?? t('customTitle'),
    crumb: header?.crumb ?? t('shopTitle'),
    onBack: () => finish(false),
    pad: false,
    className: 'customize-page',
    aside: chip({ label: t('balance'), value: rubles(G.bankPoints) }),
    body: html`<div class="customize-grid">
      <div class="customize-stage">
        <div id="shop-preview" role="img" aria-label=${t('shopPreviewAria', { name: bikeName(bike) })}></div>
        <p class="customize-stage-note">${bikeName(bike)}${ownedBikes.includes(bike.id) ? '' : ` · ${t('customNotOwned')}`}</p>
      </div>
      <div class="customize-panel">${tabs(tabItems(), activeTab, bodies, (id) => {
        activeTab = id;
      })}</div>
    </div>`,
    actions: [
      button({ label: t('cancel'), onClick: () => finish(false) }),
      button({ variant: 'primary', icon: 'check-lg', label: t('save'), onClick: () => finish(true) }),
    ],
  });

  message = '';
  openShopPreview(bike.id);
}

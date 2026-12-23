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
import { openShopPreview, previewBikeId, setPreviewBike } from '../shopPreview.js';
import { G } from '../state.js';
import { showPage } from './screen.js';

type CustomTab = 'color' | 'sticker' | 'exhaust' | 'headlight' | 'tires';

const TAB_ITEMS: [CustomTab, string][] = [
  ['color', 'Цвет'],
  ['sticker', 'Наклейки'],
  ['exhaust', 'Выхлоп'],
  ['headlight', 'Фары'],
  ['tires', 'Шины'],
];

const STICKER_GROUPS: readonly [string, StickerOption['group']][] = [
  ['Наклейки', 'basic'],
  ['Биомы', 'biome'],
  ['Слоганы', 'slogan'],
  ['Сезонные', 'season'],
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
    <legend class="ds-choice-title">Своя палитра</legend>
    <p class="customize-palette-status">${tag('Сезонный пропуск', 'warm')}
      <span>Любой оттенок и расширенный набор цветов.</span>
    </p>
    <div class="ds-swatches" role="group" aria-label="Сезонная палитра">
      ${SEASON_COLORS.map((opt) =>
        swatch({
          color: colorCss(opt.hex),
          title: opt.name,
          on: currentHex === opt.hex,
          onClick: () => onPick(opt.hex),
        })
      )}
    </div>
    <label class="customize-picker">
      <input type="color" .value=${pickerValue} aria-label="Выбрать любой цвет" @change=${pick} />
      <span class="customize-picker-label">${customHex !== null ? `Свой цвет: ${pickerValue}` : 'Выбрать любой цвет'}</span>
    </label>
  </fieldset>`;
}

function cards<T extends Unlockable & { name: string; desc?: string }>(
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
      label: opt.name,
      detail: unlocked ? opt.desc || '' : unlockLabel(opt),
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
        label: opt.name,
        detail: !owned ? `Купить за ${rubles(STICKER_PRICE)}` : count ? `На мотоцикле: ${count}` : 'Есть',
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
  const name = selected ? STICKERS.find((item) => item.id === selected.id)?.name || selected.id : '';
  const act = (change: () => void) => () => {
    change();
    rerender();
  };
  return html`<div class="customize-sticker-panel">
    <div class="customize-sticker-head">
      <span>Наклеек: <b>${placements.length}</b> / ${STICKER_LIMIT}</span>
      <span>${selected ? html`Выбрана: <b>${name}</b>` : 'Нажмите на наклейку на мотоцикле'}</span>
    </div>
    <p class="customize-hint">Выберите наклейку — она появится на мотоцикле. Затем перетащите её мышью или пальцем.</p>
    ${
      selected
        ? html`<div class="customize-sticker-actions">
            ${button({ variant: 'danger', icon: 'x-lg', label: 'Удалить', onClick: act(() => removeBikeSticker(selected.uid)) })}
            ${button({ label: 'Снять выделение', onClick: act(() => selectBikeSticker(null)) })}
          </div>`
        : ''
    }
    <p class="customize-message" role="status">${message}</p>
  </div>`;
}

/** Ставит наклейку, при необходимости покупая её. Возвращает, что пошло не так, или ''. */
function addSticker(bikeId: string, opt: StickerOption): string {
  if (stickerPlacements(bikeId).length >= STICKER_LIMIT) return `Лимит: ${STICKER_LIMIT} наклеек на мотоцикл.`;
  if (!isStickerOwned(opt) && !purchaseSticker(opt.id)) {
    return `Недостаточно средств. Нужно ${rubles(STICKER_PRICE)}.`;
  }
  addBikeSticker(opt.id);
  return '';
}

export function renderBikeCustomization(
  onBack: () => void,
  bikeId: string = previewBikeId || G.selectedBikeId,
  tab: CustomTab = activeTab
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

  const rerender = () => renderBikeCustomization(onBack, bike.id, activeTab);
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
        'Цвет кузова',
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
      STICKER_GROUPS.map(([title, grp]) => stickerGroup(title, grp, placements, selected?.id ?? '', pickSticker)),
    ],
    exhaust: [
      choiceGrid(
        'Выхлоп',
        cards(
          EXHAUST_OPTIONS,
          current.exhaust,
          (_o, u) => glyphPreview('wind', null, u),
          (o) => commit({ exhaust: o.id })
        )
      ),
      choiceGrid(
        'Цвет дыма',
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
      'Фары',
      cards(
        HEADLIGHT_OPTIONS,
        current.headlight,
        (o, u) => glyphPreview('lightbulb-fill', o.id === 'diode' ? '#dff4ff' : '#ffd98a', u),
        (o) => commit({ headlight: o.id })
      )
    ),
    tires: choiceGrid(
      'Шины',
      cards(
        TIRE_OPTIONS,
        current.tires,
        (o, u) => glyphPreview('circle', o.id === 'offroad' ? '#a9c46c' : o.id === 'sport' ? '#7fc4e8' : null, u),
        (o) => commit({ tires: o.id })
      )
    ),
  };

  showPage('customize', {
    title: 'Кастомизация',
    crumb: 'Гараж',
    onBack: () => finish(false),
    pad: false,
    className: 'customize-page',
    aside: chip({ label: 'Баланс', value: rubles(G.bankPoints) }),
    body: html`<div class="customize-grid">
      <div class="customize-stage">
        <div id="shop-preview" role="img" aria-label="3D-модель ${bike.name}"></div>
        <p class="customize-stage-note">${bike.name}${ownedBikes.includes(bike.id) ? '' : ' · не куплен'}</p>
      </div>
      <div class="customize-panel">${tabs(TAB_ITEMS, activeTab, bodies, (id) => {
        activeTab = id;
      })}</div>
    </div>`,
    actions: [
      button({ label: 'Отмена', onClick: () => finish(false) }),
      button({ variant: 'primary', icon: 'check-lg', label: 'Сохранить', onClick: () => finish(true) }),
    ],
  });

  message = '';
  openShopPreview(bike.id);
}

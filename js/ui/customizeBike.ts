/* =========================================================================
 * UI: КАСТОМИЗАЦИЯ МОТОЦИКЛА
 * -------------------------------------------------------------------------
 * Экран с вращающимся превью и вкладками: цвет, наклейки, выхлоп, фары,
 * шины. Наклейки живут в pending-состоянии: «Сохранить» фиксирует, «Отмена»
 * и уход возвращают прежнюю расстановку.
 * ========================================================================= */
import {
  type ChoiceCard,
  type Html,
  button,
  chip,
  choiceGrid,
  html,
  icon,
  nothing,
  page,
  tabs,
  tag,
} from '@bajajgo/design';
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

type CustomTab = 'color' | 'sticker' | 'exhaust' | 'headlight' | 'tires';

const TAB_ITEMS: [CustomTab, string][] = [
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

let activeTab: CustomTab = 'color';
/** Ответ на последнее нажатие: показывается до следующего. */
let message = '';
/** Выход с открытого экрана: сохранить или отменить правку наклеек. */
let leaveOpen: (() => void) | null = null;

/** Escape на экране кастомизации: тот же выход, что и кнопка «Назад». */
export function leaveBikeCustomization(): void {
  if (leaveOpen) leaveOpen();
  else renderShop();
}

const colorCss = (hex: number) => `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
const lockBadge = (unlocked: boolean) =>
  unlocked ? '' : html`<span class="customize-lock" aria-hidden="true">${icon('lock-fill')}</span>`;
const parseHex = (value: string) => Number.parseInt(value.slice(1), 16) & 0xffffff;

const glyphPreview = (glyph: string, tone: string | null, unlocked: boolean) =>
  html`<span class="customize-art"><span class="customize-glyph" style=${tone ? `color:${tone}` : nothing}>${icon(glyph)}</span>${lockBadge(unlocked)}</span>`;

/** Сезонная палитра: свотчи и пипетка. Без пропуска всё показывается закрытым. */
function seasonPalette(currentHex: number | null, onPick: (hex: number) => void): Html {
  const unlocked = !!G.seasonPassActive;
  const activeHex = currentHex === null ? null : currentHex & 0xffffff;
  const known = [...CUSTOM_COLORS, ...SEASON_COLORS].some((c) => c.hex === activeHex);
  const customHex = activeHex !== null && !known ? activeHex : null;
  const pickerValue = customHex !== null ? colorCss(customHex) : '#7a5cff';
  const pick = (event: Event) => {
    if (event.currentTarget instanceof HTMLInputElement) onPick(parseHex(event.currentTarget.value));
  };
  return html`<fieldset class="ds-choices customize-palette">
    <legend class="ds-choice-title">Своя палитра</legend>
    <p class="customize-palette-status">${tag('Сезонный пропуск', 'warm')}
      <span>${unlocked ? 'Любой оттенок и расширенный набор цветов.' : 'Палитра откроется вместе с пропуском.'}</span>
    </p>
    <div class="customize-swatches" role="group" aria-label="Сезонная палитра">
      ${SEASON_COLORS.map(
        (opt) => html`<button
          type="button"
          class="customize-swatch ${activeHex === opt.hex ? 'is-on' : ''} ${unlocked ? '' : 'is-locked'}"
          style="background:${colorCss(opt.hex ?? 0)}"
          title="${opt.name}${unlocked ? '' : ' · Сезонный пропуск'}"
          aria-disabled=${unlocked ? nothing : 'true'}
          @click=${unlocked ? () => onPick(opt.hex ?? 0) : nothing}
        >${unlocked ? '' : html`<span class="customize-swatch-lock" aria-hidden="true">${icon('lock-fill')}</span>`}</button>`
      )}
    </div>
    <label class="customize-picker ${unlocked ? '' : 'is-locked'}">
      <input type="color" .value=${pickerValue} ?disabled=${!unlocked} aria-label="Выбрать любой цвет" @change=${pick} />
      <span class="customize-picker-label">${customHex !== null ? `Свой цвет: ${pickerValue}` : 'Выбрать любой цвет'}</span>
    </label>
  </fieldset>`;
}

function cards<T extends Parameters<typeof isCustomizationUnlocked>[0] & { id: string; name: string; desc?: string }>(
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
  group: string,
  placements: StickerPlacement[],
  selectedId: string,
  onPick: (id: string) => void
): Html {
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
        ? html`<img class="customize-sticker" src=${src} alt="" />`
        : html`<span class="customize-glyph">${icon('x-lg')}</span>`;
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
        preview: html`<span class="customize-art">${art}${lockBadge(unlocked)}</span>`,
        onClick: () => onPick(opt.id),
      };
    })
  );
}

function selectedStickerPanel(
  placements: StickerPlacement[],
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
function addSticker(bikeId: string, stickerId: string): string {
  const opt = STICKERS.find((item) => item.id === stickerId);
  if (!opt || opt.id === 'none') return '';
  if (!isCustomizationUnlocked(opt)) return unlockLabel(opt);
  const limit = `Лимит: ${STICKER_LIMIT} наклеек на мотоцикл.`;
  if (getStickerPlacements(bikeId).length >= STICKER_LIMIT) return limit;
  if (!isStickerOwned(opt.id)) {
    const res = purchaseSticker(opt.id);
    if (!res.ok) {
      return res.reason === 'money'
        ? `Недостаточно средств. Нужно ${rubles(STICKER_PRICE)}.`
        : 'Наклейка пока недоступна.';
    }
  }
  const added = addBikeSticker(opt.id);
  if (added.ok) return '';
  return added.reason === 'limit' ? limit : 'Не удалось добавить наклейку.';
}

export function renderBikeCustomization(
  bikeId: string = G.shopPreviewId || G.selectedBikeId,
  tab: CustomTab = activeTab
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
  const selected = placements.find((item) => item.uid === selectedUid);
  const activeColorId =
    current.color === null ? 'default' : (CUSTOM_COLORS.find((c) => c.hex === current.color)?.id ?? '__custom__');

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
  const pickSticker = (id: string) => {
    message = addSticker(bike.id, id);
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
      html`<p class="customize-hint">${G.seasonPassActive ? 'Цветной дым активен: сезонный пропуск получен.' : 'Цвет дыма открывается с сезонным пропуском.'}</p>`,
      G.seasonPassActive ? '' : tag('Сезонный пропуск', 'warm'),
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

  showScreen(
    'page',
    page({
      title: 'Кастомизация',
      crumb: 'Гараж',
      onBack: () => finish(false),
      pad: false,
      className: 'customize-page',
      aside: chip({ label: 'Баланс', value: rubles(G.bankPoints) }),
      body: html`<div class="customize-grid">
      <div class="customize-stage">
        <div id="shop-preview" class="shop-preview" role="img" aria-label="3D-модель ${bike.name}"></div>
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
    })
  );

  message = '';
  leaveOpen = () => finish(false);
  openShopPreview(bike.id);
}

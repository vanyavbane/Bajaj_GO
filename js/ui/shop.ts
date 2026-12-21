/* =========================================================================
 * UI: МАГАЗИН МОТОЦИКЛОВ
 * -------------------------------------------------------------------------
 * Покупка, выбор, тюнинг и покраска; предпросмотр мотоцикла на сцене.
 * ========================================================================= */
import { button, chip, page, selectRow, stats, swatch, swatchRow, tag } from '@bajajgo/design';
import { rubles, runDistance, shortfall } from '../engine/economy/money.js';
import { bikePaint } from '../engine/ride/vehicle.js';
import { WALKER_ID, isWalkerBike } from '../engine/ride/walker.js';
import { canCustomizeBike } from '../customization/index.js';
import { G } from '../state.js';
import { renderBikeCustomization } from './customizeBike.js';
import { showScreen } from './screen.js';
import { getPlayerStats, trackBikeBought } from '../playerStats.js';
import { getBikeMileage } from '../mileage.js';
import { bikeCatalog, customColors, getBikeEffectiveStats, ownedBikes, saveGarage, tuningCatalog } from '../catalog.js';
import { getBikeCustomization, setBikeCustomization } from '../customization/store.js';
import { renderMainMenu } from './mainMenu.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { openShopPreview } from '../shopPreview.js';

const $ = G.$;

interface ShopBike {
  id: string;
  name: string;
  typeLabel: string;
  maxSpeed: number;
  price: number;
  color: number;
  shopAfter?: string;
  swatches?: Array<{ hex: number; name: string }>;
}

export function renderShop(): void {
  G.currentScreen = 'shop';

  // Магазин: от самой медленной машины к самой быстрой. При равной скорости
  // сначала идёт более дешёвая, затем — по названию. После сортировки карточки
  // с shopAfter вставляются сразу под целевой моделью (у пешего — под Qute Юры).
  const catalog: ShopBike[] = bikeCatalog;
  const shopBikes = [...catalog].sort(
    (a, b) => a.maxSpeed - b.maxSpeed || a.price - b.price || a.name.localeCompare(b.name, 'ru')
  );
  for (const bike of [...shopBikes]) {
    if (!bike.shopAfter) continue;
    const from = shopBikes.indexOf(bike);
    const target = shopBikes.findIndex((b) => b.id === bike.shopAfter);
    if (from < 0 || target < 0) continue;
    shopBikes.splice(from, 1);
    const at = shopBikes.findIndex((b) => b.id === bike.shopAfter);
    shopBikes.splice(at + 1, 0, bike);
  }

  // Просматриваемый мотоцикл живёт отдельно от выбранного для заезда.
  // При входе в магазин показываем текущий, при клике по строке — только он.
  const remembered = shopBikes.find((b) => b.id === G.shopPreviewId);
  const previewBike = remembered || shopBikes.find((b) => b.id === G.selectedBikeId) || shopBikes[0];
  if (!previewBike) return;
  G.shopPreviewId = previewBike.id;

  const previewOwned = ownedBikes.includes(previewBike.id);
  const previewSelected = G.selectedBikeId === previewBike.id;
  const previewEff = getBikeEffectiveStats(previewBike.id);
  const previewCustom = getBikeCustomization(previewBike.id);
  const previewColor = bikePaint(previewBike, customColors, previewCustom);
  const previewMissing = shortfall(previewBike.price, G.bankPoints);
  const pStats = getPlayerStats();
  const achList: Array<{ id: string; level?: number }> = Array.isArray(pStats.achievements) ? pStats.achievements : [];
  const courierLevel = achList.find((a) => a.id === 'courier')?.level || 0;

  function bikeLockReason(bike: ShopBike | null | undefined): string {
    if (!bike) return '';
    if (bike.id === 'dominar1000' && (Number(pStats.maxSpeedKmh) || 0) < 175) {
      return 'Достигните 175 км/ч для разблокировки';
    }
    if (bike.id === 'qute_yura' && courierLevel < 4) {
      return 'Достигните 4 уровня «Успешный курьер»';
    }
    if (bike.id === WALKER_ID && (Number(pStats.fuelTowRefusals) || 0) < 1) {
      return 'Откажитесь от эвакуатора хотя бы один раз';
    }
    return '';
  }
  const previewLockReason = bikeLockReason(previewBike);

  /* ---------- левая колонка: компактные строки ---------- */

  const rows = shopBikes
    .map((b) => {
      const owned = ownedBikes.includes(b.id);
      const selected = G.selectedBikeId === b.id;
      const previewing = b.id === previewBike.id;
      const missing = shortfall(b.price, G.bankPoints);
      const lockReason = bikeLockReason(b);

      let side = '';
      if (owned) side = tag('В гараже', 'good');
      else if (lockReason) side = tag('Закрыт', 'warn');
      else if (b.price === 0) side = tag('Бесплатно');
      else if (missing <= 0) side = tag(rubles(b.price), 'warm');
      else side = tag(rubles(b.price));
      const mark = selected ? tag('Выбран', 'good') : '';
      return selectRow({
        on: previewing,
        locked: !!lockReason,
        title: b.name,
        sub: `${b.typeLabel} · ${b.maxSpeed} км/ч`,
        side: selected ? mark : side,
        data: { preview: b.id },
      });
    })
    .join('');

  /* ---------- правая колонка: характеристики и действие ---------- */

  const speedValue =
    previewEff.speedDelta > 0 ? `${previewBike.maxSpeed} → ${previewEff.maxSpeed} км/ч` : `${previewEff.maxSpeed} км/ч`;
  const accelValue = `${Math.round(previewEff.accel)}${previewEff.accelBonusPct > 0 ? ` (+${previewEff.accelBonusPct}%)` : ''}`;
  const mileage = previewOwned ? getBikeMileage(previewBike.id) : 0;

  let actionBtn = '';
  let statusLine = '';
  if (previewSelected) {
    actionBtn = button({
      variant: 'primary',
      icon: 'check-lg',
      label: 'Выбран',
      disabled: true,
      data: { state: 'selected' },
    });
    statusLine = '';
  } else if (previewOwned) {
    actionBtn = button({ variant: 'primary', label: 'Выбрать', data: { state: 'select', select: previewBike.id } });
    statusLine = '';
  } else if (previewLockReason) {
    actionBtn = button({ variant: 'primary', label: 'Недоступен', disabled: true, data: { state: 'locked' } });
    statusLine = previewLockReason;
  } else if (previewBike.price === 0) {
    actionBtn = button({ variant: 'primary', label: 'Выбрать', data: { state: 'select', buy: previewBike.id } });
    statusLine = '';
  } else if (previewMissing <= 0) {
    actionBtn = button({
      variant: 'primary',
      label: `Купить за ${rubles(previewBike.price)}`,
      data: { state: 'buy', buy: previewBike.id },
    });
    statusLine = `Останется <b>${rubles(G.bankPoints - previewBike.price)}</b>`;
  } else {
    actionBtn = button({
      variant: 'primary',
      label: `Нужно ${rubles(previewBike.price)}`,
      disabled: true,
      data: { state: 'missing' },
    });
    statusLine = `Не хватает <b>${rubles(previewMissing)}</b>`;
  }

  let customizeBtn = '';
  if (canCustomizeBike(previewBike)) {
    customizeBtn = button({
      variant: 'ghost',
      icon: 'tools',
      label: 'Кастомизация',
      disabled: !previewOwned,
      title: previewOwned ? 'Цвет, наклейки, выхлоп, фары и шины' : 'Купите мотоцикл',
      data: previewOwned ? { customize: previewBike.id } : {},
    });
  }
  const actions = `<div class="shop-actions">${actionBtn}${customizeBtn}</div>`;

  let paint = '';
  if (previewBike.swatches && previewBike.swatches.length) {
    paint = `<div class="shop-paint">${swatchRow(
      'Окраска',
      previewBike.swatches
        .map((s) =>
          swatch({
            color: '#' + s.hex.toString(16).padStart(6, '0'),
            title: s.name,
            on: previewColor === s.hex,
            data: { 'swatch-bike': previewBike.id, 'swatch-hex': s.hex },
          })
        )
        .join('')
    )}</div>`;
  }

  const overlay = showScreen(
    'page',
    page({
      title: 'Гараж',
      backId: 'shop-back',
      aside: chip({ id: 'shop-balance', label: 'Баланс', value: rubles(G.bankPoints) }),
      pad: false,
      className: 'shop-page',
      body: `<div class="shop-grid">
      <ul class="ds-select-list shop-list" aria-label="Мотоциклы">${rows}</ul>
      <div class="shop-side">
        <div class="shop-preview-wrap">
          <div id="shop-preview" class="shop-preview" role="img" aria-label="3D-модель ${previewBike.name}"></div>
        </div>
        <div class="shop-model">
          <div><p class="ds-kicker">${previewBike.typeLabel}${previewOwned ? ' · в гараже' : ''}</p><h3>${previewBike.name}</h3></div>
          ${previewOwned ? '' : previewLockReason ? tag('Закрыт', 'warn') : tag(previewBike.price === 0 ? 'Бесплатно' : rubles(previewBike.price), 'warm')}
        </div>
        ${stats([
          { label: 'Макс. скорость', value: speedValue, tone: 'signal' as const },
          { label: 'Разгон', value: accelValue },
          {
            label: 'Тюнинг',
            value: isWalkerBike(previewBike) ? '—' : `${previewEff.installedCount}/${tuningCatalog.length}`,
          },
          { label: 'Пробег', value: previewOwned ? (mileage > 0 ? runDistance(mileage / 1000) : '—') : '—' },
        ])}
        ${paint}
      </div>
    </div>`,
      note: statusLine,
      actions,
    })
  );

  // Клик по строке только меняет витрину: selectedBikeId не трогаем.
  overlay.querySelectorAll('[data-preview]').forEach((btn) => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      const id = btn.dataset.preview;
      if (!id) return;
      G.shopPreviewId = id;
      renderShop();
    });
  });
  overlay.querySelectorAll('[data-buy]').forEach((btn) => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      const bike = catalog.find((x) => x.id === btn.dataset.buy);
      if (!bike || ownedBikes.includes(bike.id) || G.bankPoints < bike.price) return;
      const lock = bikeLockReason(bike);
      if (lock) return;
      G.bankPoints -= bike.price;
      ownedBikes.push(bike.id);
      G.selectedBikeId = bike.id;
      G.shopPreviewId = bike.id;
      G.audio.playSfx('purchase');
      saveGarage();
      trackBikeBought();
      syncVehicleAndCameraVisibility(true);
      renderShop();
    });
  });
  overlay.querySelectorAll('[data-select]').forEach((btn) => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      const id = btn.dataset.select;
      if (!id) return;
      G.selectedBikeId = id;
      G.shopPreviewId = id;
      saveGarage();
      syncVehicleAndCameraVisibility(true);
      renderShop();
    });
  });
  overlay.querySelectorAll('[data-customize]').forEach((btn) => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      const id = btn.dataset.customize;
      if (id) renderBikeCustomization(id);
    });
  });
  overlay.querySelectorAll('[data-swatch-bike]').forEach((btn) => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      const bId = btn.dataset.swatchBike;
      if (!bId) return;
      const hex = Number(btn.dataset.swatchHex);
      customColors[bId] = hex;
      setBikeCustomization(bId, { color: hex });
      saveGarage();
      syncVehicleAndCameraVisibility(true);
      renderShop();
    });
  });
  $('shop-back').addEventListener('click', renderMainMenu);

  openShopPreview(previewBike.id);
}

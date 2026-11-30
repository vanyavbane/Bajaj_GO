/* =========================================================================
 * UI: МАГАЗИН МОТОЦИКЛОВ
 * -------------------------------------------------------------------------
 * Покупка, выбор, тюнинг и покраска; предпросмотр мотоцикла на сцене.
 * ========================================================================= */
import { button, check, currency, logo, panel, stats, swatch, swatchRow, tag } from '@bajajgo/design';
import { rubles, runDistance, shortfall } from '../engine/economy/money.js';
import { bikePaint } from '../engine/ride/vehicle.js';
import { WALKER_ID, isWalkerBike } from '../engine/ride/walker.ts';
import { G } from '../state.js';

const $ = G.$;

export function renderShop() {
  G.currentScreen = 'shop';
  const overlay = $('overlay');
  overlay.style.display = 'flex';
  overlay.className = 'mode-shop';

  // Магазин: от самой медленной машины к самой быстрой. При равной скорости
  // сначала идёт более дешёвая, затем — по названию. После сортировки карточки
  // с shopAfter вставляются сразу под целевой моделью (у пешего — под Qute Юры).
  const shopBikes = [...G.bikeCatalog].sort((a, b) =>
    a.maxSpeed - b.maxSpeed || a.price - b.price || a.name.localeCompare(b.name, 'ru')
  );
  for (const bike of [...shopBikes]) {
    if (!bike.shopAfter) continue;
    const from = shopBikes.indexOf(bike);
    const target = shopBikes.findIndex(b => b.id === bike.shopAfter);
    if (from < 0 || target < 0) continue;
    shopBikes.splice(from, 1);
    const at = shopBikes.findIndex(b => b.id === bike.shopAfter);
    shopBikes.splice(at + 1, 0, bike);
  }

  // Просматриваемый мотоцикл живёт отдельно от выбранного для заезда.
  // При входе в магазин показываем текущий, при клике по строке — только он.
  const remembered = shopBikes.find(b => b.id === G.shopPreviewId);
  const previewBike = remembered
    || shopBikes.find(b => b.id === G.selectedBikeId)
    || shopBikes[0];
  G.shopPreviewId = previewBike.id;

  const previewOwned = G.ownedBikes.includes(previewBike.id);
  const previewSelected = G.selectedBikeId === previewBike.id;
  const previewEff = G.getBikeEffectiveStats(previewBike.id);
  const previewColor = bikePaint(previewBike, G.customColors);
  const previewMissing = shortfall(previewBike.price, G.bankPoints);
  const pStats = G.getPlayerStats ? G.getPlayerStats() : {};
  const courierLevel = Array.isArray(pStats.achievements)
    ? (pStats.achievements.find(a => a.id === 'courier')?.level || 0)
    : 0;
  function bikeLockReason(bike) {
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

  const rows = shopBikes.map(b => {
    const owned = G.ownedBikes.includes(b.id);
    const selected = G.selectedBikeId === b.id;
    const previewing = b.id === previewBike.id;
    const missing = shortfall(b.price, G.bankPoints);
    const lockReason = bikeLockReason(b);

    let side = '';
    if (owned) side = tag('В гараже', 'good');
    else if (lockReason) side = tag('Закрыт', 'warn');
    else if (b.price === 0) side = tag('Бесплатно');
    else if (missing <= 0) side = tag(rubles(b.price), 'warm');
    else side = tag(`не хватает ${rubles(missing)}`, 'warn');
    const mark = selected ? tag('Выбран', 'good') : '';
    const face = previewing ? 'variant="primary"' : 'variant="neutral" outline';

    return `<li><sl-button ${face} class="shop-row${lockReason ? ' is-locked-bike' : ''}" data-preview="${b.id}"${previewing ? ' aria-current="true"' : ''}>
      <span class="shop-row-main"><b>${b.name}</b><small>${b.typeLabel}</small></span>
      <span slot="suffix" class="shop-row-side">${side}${mark}</span>
    </sl-button></li>`;
  }).join('');

  /* ---------- правая колонка: характеристики и действие ---------- */

  const speedValue = previewEff.speedDelta > 0
    ? `${previewBike.maxSpeed} → ${previewEff.maxSpeed} км/ч`
    : `${previewEff.maxSpeed} км/ч`;
  const accelValue = `${Math.round(previewEff.accel)}${previewEff.accelBonusPct > 0 ? ` (+${previewEff.accelBonusPct}%)` : ''}`;
  const mileage = previewOwned && G.getBikeMileage ? G.getBikeMileage(previewBike.id) : 0;
  const mileageRow = previewOwned
    ? `<div class="shop-mileage${mileage > 0 ? '' : ' shop-mileage-empty'}">
        <span>Пробег</span>
        <b>${mileage > 0 ? runDistance(mileage / 1000) : 'ещё не ездили'}</b>
      </div>`
    : '';

  let actionBtn = '';
  let missingLine = '';
  let statusLine = '';
  const tuningLine = isWalkerBike(previewBike) ? 'без тюнинга и передач' : `тюнинг ${previewEff.installedCount}/${G.tuningCatalog.length}`;
  if (previewSelected) {
    actionBtn = button({ variant: 'primary', icon: 'check-lg', label: 'ВЫБРАН', disabled: true, data: { state: 'selected' } });
    statusLine = `Выбран для заезда · ${tuningLine}`;
  } else if (previewOwned) {
    actionBtn = button({ variant: 'primary', label: 'ВЫБРАТЬ', data: { state: 'select', select: previewBike.id } });
    statusLine = `В гараже · ${tuningLine}`;
  } else if (previewLockReason) {
    actionBtn = button({ variant: 'primary', label: 'НЕДОСТУПЕН', disabled: true, data: { state: 'locked' } });
    missingLine = `<div class="shop-missing">${previewLockReason}</div>`;
    statusLine = previewLockReason;
  } else if (previewBike.price === 0) {
    actionBtn = button({ variant: 'primary', label: 'ВЫБРАТЬ', data: { state: 'select', buy: previewBike.id } });
    statusLine = isWalkerBike(previewBike)
      ? 'Бесплатно · после отказа от эвакуатора'
      : 'Стартовый мотоцикл · бесплатно';
  } else if (previewMissing <= 0) {
    actionBtn = button({
      variant: 'primary',
      label: `КУПИТЬ ЗА ${rubles(previewBike.price)}`,
      data: { state: 'buy', buy: previewBike.id }
    });
    statusLine = `После покупки останется ${rubles(G.bankPoints - previewBike.price)}`;
  } else {
    actionBtn = button({
      variant: 'primary',
      label: `НУЖНО ${rubles(previewBike.price)}`,
      disabled: true,
      data: { state: 'missing' }
    });
    missingLine = `<div class="shop-missing">Не хватает ${rubles(previewMissing)}</div>`;
    statusLine = `Заработайте ещё ${rubles(previewMissing)} в заезде`;
  }

  let paint = '';
  if (previewBike.swatches && previewBike.swatches.length) {
    paint = `<div class="shop-paint">${swatchRow('Окраска', previewBike.swatches.map(s => swatch({
      color: '#' + s.hex.toString(16).padStart(6, '0'),
      title: s.name,
      on: previewColor === s.hex,
      data: { 'swatch-bike': previewBike.id, 'swatch-hex': s.hex }
    })).join(''))}</div>`;
  }

  overlay.innerHTML = panel(`
    <div class="shop-head">
      <div class="shop-brand">
        ${logo({ left: 'ГАРАЖ', right: 'GO', compact: true })}
        <span class="shop-brand-sub">Магазин мотоциклов</span>
      </div>
      ${currency({ id: 'shop-balance', label: 'Баланс', value: rubles(G.bankPoints) })}
    </div>
    <div class="shop-grid">
      <div class="shop-list-col">
        <h3 class="shop-col-title">Список мотоциклов</h3>
        <ul class="shop-list">${rows}</ul>
      </div>
      <div class="shop-side">
        <div class="shop-preview-wrap">
          <div id="shop-preview" class="shop-preview" role="img" aria-label="3D-модель ${previewBike.name}"></div>
          <sl-badge class="shop-preview-tag" variant="neutral">Просмотр</sl-badge>
        </div>
        <div class="shop-model">
          <b>${previewBike.name}</b>
          <span>${previewBike.typeLabel}</span>
        </div>
        ${stats([
          { label: 'Макс. скорость', value: speedValue, tone: 'signal' },
          { label: 'Разгон', value: accelValue },
          { label: 'Тюнинг', value: isWalkerBike(previewBike) ? '—' : `${previewEff.installedCount}/${G.tuningCatalog.length}` },
          { label: 'Тип', value: previewBike.typeLabel }
        ])}
        ${mileageRow}
        <div class="shop-action">
          ${actionBtn}
          ${missingLine}
          <div class="shop-status">${statusLine}</div>
        </div>
        ${paint}
      </div>
    </div>
    <div class="shop-foot">${button({ id: 'shop-back', icon: 'arrow-left', label: 'НАЗАД В ГЛАВНОЕ МЕНЮ' })}</div>
  `, { className: 'shop-panel' });

  // Клик по строке только меняет витрину: selectedBikeId не трогаем.
  overlay.querySelectorAll('[data-preview]').forEach(btn => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      G.shopPreviewId = btn.dataset.preview;
      renderShop();
    });
  });
  overlay.querySelectorAll('[data-buy]').forEach(btn => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      const bike = G.bikeCatalog.find(x => x.id === btn.dataset.buy);
      if (!bike || G.ownedBikes.includes(bike.id) || G.bankPoints < bike.price) return;
      const lock = bikeLockReason(bike);
      if (lock) return;
      G.bankPoints -= bike.price;
      G.ownedBikes.push(bike.id);
      G.selectedBikeId = bike.id;
      G.shopPreviewId = bike.id;
      if (G.audio) G.audio.playSfx('purchase');
      G.saveGarage();
      if (G.trackBikeBought) G.trackBikeBought();
      G.syncVehicleAndCameraVisibility(true);
      renderShop();
    });
  });
  overlay.querySelectorAll('[data-select]').forEach(btn => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      G.selectedBikeId = btn.dataset.select;
      G.shopPreviewId = btn.dataset.select;
      G.saveGarage();
      G.syncVehicleAndCameraVisibility(true);
      renderShop();
    });
  });
  overlay.querySelectorAll('[data-swatch-bike]').forEach(btn => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      const bId = btn.dataset.swatchBike;
      const hex = Number(btn.dataset.swatchHex);
      G.customColors[bId] = hex;
      G.saveGarage();
      G.syncVehicleAndCameraVisibility(true);
      renderShop();
    });
  });
  $('shop-back').addEventListener('click', G.renderMainMenu);

  if (G.openShopPreview) G.openShopPreview(previewBike.id);
}

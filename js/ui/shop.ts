/* =========================================================================
 * UI: МАГАЗИН МОТОЦИКЛОВ
 * -------------------------------------------------------------------------
 * Покупка, выбор, тюнинг и покраска; предпросмотр мотоцикла на сцене.
 * ========================================================================= */

import { button, chip, type Html, html, selectRow, stats, swatch, swatchRow, tag } from '@bajajgo/design';
import { playSfx } from '../audio/sfx.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { getBikeEffectiveStats, ownedBikes, saveGarage } from '../catalog.js';
import { bikeCatalog, tuningCatalog } from '../catalogData.js';
import { canCustomizeBike, getBikeCustomization, setBikeCustomization } from '../customization/store.js';
import { rubles, runDistance, shortfall } from '../engine/economy/money.js';
import { bikePaint } from '../engine/ride/vehicle.js';
import { isWalkerBike, WALKER_ID } from '../engine/ride/walker.js';
import type { BikeStats } from '../game-state.d.ts';
import { t } from '../i18n/index.js';
import { rich } from '../i18n/rich.js';
import { bikeName } from '../i18n/world.js';
import { getBikeMileage } from '../mileage.js';
import { levelOf, playerStats, track } from '../playerStats.js';
import { openShopPreview, previewBikeId, setPreviewBike } from '../shopPreview.js';
import { G } from '../state.js';
import { pay } from '../wallet.js';
import { renderBikeCustomization } from './customizeBike.js';
import { showPage } from './screen.js';

/**
 * От самой медленной машины к самой быстрой, при равной скорости — дешёвая
 * раньше, затем по названию. Модель с shopAfter стоит сразу под указанной.
 */
function shopOrder(): BikeStats[] {
  const catalog: readonly BikeStats[] = bikeCatalog;
  const sorted = catalog
    .filter((b) => !b.shopAfter)
    .sort((a, b) => a.maxSpeed - b.maxSpeed || a.price - b.price || bikeName(a).localeCompare(bikeName(b), 'ru'));
  return sorted.flatMap((b) => [b, ...catalog.filter((x) => x.shopAfter === b.id)]);
}

/** Чего не хватает, чтобы мотоцикл открылся; пустая строка — открыт. */
function lockReason(bike: BikeStats): string {
  if (bike.id === 'dominar1000' && playerStats.maxSpeedKmh < 175) return t('shopLockSpeed');
  if (bike.id === 'qute_yura' && levelOf('courier') < 4) {
    return t('shopLockCourier');
  }
  if (bike.id === WALKER_ID && playerStats.fuelTowRefusals < 1) return t('shopLockTow');
  return '';
}

function priceTag(bike: BikeStats, locked: boolean, warm: boolean): Html {
  if (locked) return tag(t('locked'), 'warn');
  return tag(bike.price === 0 ? t('free') : rubles(bike.price), warm ? 'warm' : 'plain');
}

/** Выбрать мотоцикл для заезда. */
function selectBike(id: string): void {
  G.selectedBikeId = id;
  saveGarage();
  syncVehicleAndCameraVisibility(true);
}

function buyBike(bike: BikeStats): void {
  if (ownedBikes.includes(bike.id) || !pay(bike.price)) return;
  ownedBikes.push(bike.id);
  playSfx('purchase');
  track('bikesBought');
  selectBike(bike.id);
}

function repaintBike(id: string, hex: number): void {
  setBikeCustomization(id, { color: hex });
  syncVehicleAndCameraVisibility(true);
}

function bikeRow(bike: BikeStats, on: boolean, onClick: () => void): Html {
  const owned = ownedBikes.includes(bike.id);
  const locked = lockReason(bike) !== '';
  let side: Html;
  if (G.selectedBikeId === bike.id) side = tag(t('selected'), 'good');
  else if (owned) side = tag(t('inGarage'), 'good');
  else side = priceTag(bike, locked, bike.price > 0 && bike.price <= G.bankPoints);
  return selectRow({
    on,
    locked,
    title: bikeName(bike),
    sub: `${t(bike.typeLabel)} · ${bike.maxSpeed} ${t('unitKmh')}`,
    side,
    onClick,
  });
}

/** Главная кнопка карточки и строка под ней. */
function bikeAction(bike: BikeStats, reason: string, redraw: () => void): { action: Html; status: Html } {
  const primary = (label: string, onClick?: () => void, silent = false) =>
    button({ variant: 'primary', label, silent, disabled: !onClick, onClick });
  const buy = () => {
    buyBike(bike);
    redraw();
  };

  if (G.selectedBikeId === bike.id) {
    return {
      action: button({ variant: 'primary', icon: 'check-lg', label: t('selected'), disabled: true }),
      status: '',
    };
  }
  if (ownedBikes.includes(bike.id)) {
    const select = () => {
      selectBike(bike.id);
      redraw();
    };
    return { action: primary(t('choose'), select), status: '' };
  }
  if (reason) return { action: primary(t('unavailable')), status: reason };
  if (bike.price === 0) return { action: primary(t('choose'), buy, true), status: '' };
  const missing = shortfall(bike.price, G.bankPoints);
  if (missing > 0) {
    return {
      action: primary(t('needPrice', { price: rubles(bike.price) })),
      status: rich('notEnoughBold', { amount: rubles(missing) }),
    };
  }
  return {
    action: primary(t('buyFor', { price: rubles(bike.price) }), buy, true),
    status: rich('remainsBold', { amount: rubles(G.bankPoints - bike.price) }),
  };
}

function bikeStats(bike: BikeStats, owned: boolean): Html {
  const eff = getBikeEffectiveStats(bike.id);
  const mileage = owned ? getBikeMileage(bike.id) : 0;
  const bonus = eff.accelBonusPct > 0 ? ` (+${eff.accelBonusPct}%)` : '';
  return stats([
    {
      label: t('shopMaxSpeed'),
      value:
        eff.speedDelta > 0 ? `${bike.maxSpeed} → ${eff.maxSpeed} ${t('unitKmh')}` : `${eff.maxSpeed} ${t('unitKmh')}`,
      tone: 'signal',
    },
    { label: t('shopAccel'), value: `${Math.round(eff.accel)}${bonus}` },
    { label: t('tuning'), value: isWalkerBike(bike) ? '—' : `${eff.installedCount}/${tuningCatalog.length}` },
    { label: t('mileage'), value: mileage > 0 ? runDistance(mileage / 1000) : '—' },
  ]);
}

function paintRow(bike: BikeStats, redraw: () => void): Html {
  if (!bike.swatches?.length) return '';
  const current = bikePaint(bike, getBikeCustomization(bike.id));
  return swatchRow(
    t('shopColor'),
    bike.swatches.map((s) =>
      swatch({
        color: '#' + s.hex.toString(16).padStart(6, '0'),
        title: t(s.name),
        on: current === s.hex,
        onClick: () => {
          repaintBike(bike.id, s.hex);
          redraw();
        },
      })
    )
  );
}

export function renderShop(onBack: () => void): void {
  const redraw = () => renderShop(onBack);
  const bikes = shopOrder();
  // На витрине — последний просмотренный мотоцикл, при первом входе — выбранный для заезда.
  const bike = bikes.find((b) => b.id === previewBikeId) ?? bikes.find((b) => b.id === G.selectedBikeId) ?? bikes[0];
  setPreviewBike(bike.id);

  const owned = ownedBikes.includes(bike.id);
  const reason = lockReason(bike);
  const { action, status } = bikeAction(bike, reason, redraw);
  // Клик по строке меняет только витрину, выбранный для заезда мотоцикл прежний.
  const rows = bikes.map((b) =>
    bikeRow(b, b.id === bike.id, () => {
      setPreviewBike(b.id);
      redraw();
    })
  );
  const customize = canCustomizeBike(bike)
    ? button({
        variant: 'ghost',
        icon: 'tools',
        label: t('shopCustomize'),
        disabled: !owned,
        title: owned ? t('shopCustomizeHint') : t('shopBuyFirst'),
        onClick: () => renderBikeCustomization(redraw, bike.id),
      })
    : '';

  showPage('shop', {
    title: t('shopTitle'),
    onBack,
    aside: chip({ label: t('balance'), value: rubles(G.bankPoints) }),
    pad: false,
    className: 'shop-page',
    body: html`<div class="shop-grid">
      <ul class="ds-select-list shop-list" aria-label=${t('shopBikesAria')}>${rows}</ul>
      <div class="shop-side">
        <div class="shop-preview-wrap">
          <div id="shop-preview" role="img" aria-label=${t('shopPreviewAria', { name: bikeName(bike) })}></div>
        </div>
        <div class="shop-model">
          <div><p class="ds-kicker">${t(bike.typeLabel)}${owned ? ` · ${t('shopInGarage')}` : ''}</p><h3>${bikeName(bike)}</h3></div>
          ${owned ? '' : priceTag(bike, reason !== '', true)}
        </div>
        ${bikeStats(bike, owned)}
        ${paintRow(bike, redraw)}
      </div>
    </div>`,
    note: status,
    actions: html`<div class="shop-actions">${action}${customize}</div>`,
  });

  openShopPreview(bike.id);
}

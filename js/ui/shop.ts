/* =========================================================================
 * UI: МАГАЗИН МОТОЦИКЛОВ
 * -------------------------------------------------------------------------
 * Покупка, выбор, тюнинг и покраска; предпросмотр мотоцикла на сцене.
 * ========================================================================= */
import { type Html, button, chip, html, selectRow, stats, swatch, swatchRow, tag } from '@bajajgo/design';
import { rubles, runDistance, shortfall } from '../engine/economy/money.js';
import { bikePaint } from '../engine/ride/vehicle.js';
import { WALKER_ID, isWalkerBike } from '../engine/ride/walker.js';
import { canCustomizeBike } from '../customization/index.js';
import { G } from '../state.js';
import { renderBikeCustomization } from './customizeBike.js';
import { showPage } from './screen.js';
import { type PlayerStatsSnapshot, getPlayerStats, trackBikeBought } from '../playerStats.js';
import { getBikeMileage } from '../mileage.js';
import { getBikeEffectiveStats, ownedBikes, saveGarage } from '../catalog.js';
import { bikeCatalog, tuningCatalog } from '../catalogData.js';
import { getBikeCustomization, saveBikeCustomization, setBikeCustomization } from '../customization/store.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { openShopPreview, previewBikeId, setPreviewBike } from '../shopPreview.js';
import { pay } from '../wallet.js';
import { playSfx } from '../audio/sfx.js';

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

/**
 * От самой медленной машины к самой быстрой, при равной скорости — дешёвая
 * раньше, затем по названию. Модель с shopAfter стоит сразу под указанной.
 */
function shopOrder(): ShopBike[] {
  const catalog: readonly ShopBike[] = bikeCatalog;
  const sorted = catalog
    .filter((b) => !b.shopAfter)
    .sort((a, b) => a.maxSpeed - b.maxSpeed || a.price - b.price || a.name.localeCompare(b.name, 'ru'));
  return sorted.flatMap((b) => [b, ...catalog.filter((x) => x.shopAfter === b.id)]);
}

/** Чего не хватает, чтобы мотоцикл открылся; пустая строка — открыт. */
function lockReason(bike: ShopBike, player: PlayerStatsSnapshot): string {
  if (bike.id === 'dominar1000' && player.maxSpeedKmh < 175) return 'Достигните 175 км/ч для разблокировки';
  if (bike.id === 'qute_yura' && (player.achievements.find((a) => a.id === 'courier')?.level ?? 0) < 4) {
    return 'Достигните 4 уровня «Успешный курьер»';
  }
  if (bike.id === WALKER_ID && player.fuelTowRefusals < 1) return 'Откажитесь от эвакуатора хотя бы один раз';
  return '';
}

function priceTag(bike: ShopBike, locked: boolean, warm: boolean): Html {
  if (locked) return tag('Закрыт', 'warn');
  return tag(bike.price === 0 ? 'Бесплатно' : rubles(bike.price), warm ? 'warm' : 'plain');
}

/** Выбрать мотоцикл для заезда. */
function selectBike(id: string): void {
  G.selectedBikeId = id;
  saveGarage();
  syncVehicleAndCameraVisibility(true);
}

function buyBike(bike: ShopBike): void {
  if (ownedBikes.includes(bike.id) || !pay(bike.price)) return;
  ownedBikes.push(bike.id);
  playSfx('purchase');
  trackBikeBought();
  selectBike(bike.id);
}

function repaintBike(id: string, hex: number): void {
  setBikeCustomization(id, { color: hex });
  saveBikeCustomization();
  syncVehicleAndCameraVisibility(true);
}

function bikeRow(bike: ShopBike, on: boolean, player: PlayerStatsSnapshot, onClick: () => void): Html {
  const owned = ownedBikes.includes(bike.id);
  const locked = lockReason(bike, player) !== '';
  let side: Html;
  if (G.selectedBikeId === bike.id) side = tag('Выбран', 'good');
  else if (owned) side = tag('В гараже', 'good');
  else side = priceTag(bike, locked, bike.price > 0 && bike.price <= G.bankPoints);
  return selectRow({
    on,
    locked,
    title: bike.name,
    sub: `${bike.typeLabel} · ${bike.maxSpeed} км/ч`,
    side,
    onClick,
  });
}

/** Главная кнопка карточки и строка под ней. */
function bikeAction(bike: ShopBike, reason: string, redraw: () => void): { action: Html; status: Html } {
  const primary = (label: string, onClick?: () => void, silent = false) =>
    button({ variant: 'primary', label, silent, disabled: !onClick, onClick });
  const buy = () => {
    buyBike(bike);
    redraw();
  };

  if (G.selectedBikeId === bike.id) {
    return { action: button({ variant: 'primary', icon: 'check-lg', label: 'Выбран', disabled: true }), status: '' };
  }
  if (ownedBikes.includes(bike.id)) {
    const select = () => {
      selectBike(bike.id);
      redraw();
    };
    return { action: primary('Выбрать', select), status: '' };
  }
  if (reason) return { action: primary('Недоступен'), status: reason };
  if (bike.price === 0) return { action: primary('Выбрать', buy, true), status: '' };
  const missing = shortfall(bike.price, G.bankPoints);
  if (missing > 0) {
    return { action: primary(`Нужно ${rubles(bike.price)}`), status: html`Не хватает <b>${rubles(missing)}</b>` };
  }
  return {
    action: primary(`Купить за ${rubles(bike.price)}`, buy, true),
    status: html`Останется <b>${rubles(G.bankPoints - bike.price)}</b>`,
  };
}

function bikeStats(bike: ShopBike, owned: boolean): Html {
  const eff = getBikeEffectiveStats(bike.id);
  const mileage = owned ? getBikeMileage(bike.id) : 0;
  const bonus = eff.accelBonusPct > 0 ? ` (+${eff.accelBonusPct}%)` : '';
  return stats([
    {
      label: 'Макс. скорость',
      value: eff.speedDelta > 0 ? `${bike.maxSpeed} → ${eff.maxSpeed} км/ч` : `${eff.maxSpeed} км/ч`,
      tone: 'signal',
    },
    { label: 'Разгон', value: `${Math.round(eff.accel)}${bonus}` },
    { label: 'Тюнинг', value: isWalkerBike(bike) ? '—' : `${eff.installedCount}/${tuningCatalog.length}` },
    { label: 'Пробег', value: mileage > 0 ? runDistance(mileage / 1000) : '—' },
  ]);
}

function paintRow(bike: ShopBike, redraw: () => void): Html {
  if (!bike.swatches?.length) return '';
  const current = bikePaint(bike, getBikeCustomization(bike.id));
  return swatchRow(
    'Окраска',
    bike.swatches.map((s) =>
      swatch({
        color: '#' + s.hex.toString(16).padStart(6, '0'),
        title: s.name,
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
  const player = getPlayerStats();
  // На витрине — последний просмотренный мотоцикл, при первом входе — выбранный для заезда.
  const bike = bikes.find((b) => b.id === previewBikeId) ?? bikes.find((b) => b.id === G.selectedBikeId) ?? bikes[0];
  setPreviewBike(bike.id);

  const owned = ownedBikes.includes(bike.id);
  const reason = lockReason(bike, player);
  const { action, status } = bikeAction(bike, reason, redraw);
  // Клик по строке меняет только витрину, выбранный для заезда мотоцикл прежний.
  const rows = bikes.map((b) =>
    bikeRow(b, b.id === bike.id, player, () => {
      setPreviewBike(b.id);
      redraw();
    })
  );
  const customize = canCustomizeBike(bike)
    ? button({
        variant: 'ghost',
        icon: 'tools',
        label: 'Кастомизация',
        disabled: !owned,
        title: owned ? 'Цвет, наклейки, выхлоп, фары и шины' : 'Купите мотоцикл',
        onClick: () => renderBikeCustomization(redraw, bike.id),
      })
    : '';

  showPage('shop', {
    title: 'Гараж',
    onBack,
    aside: chip({ label: 'Баланс', value: rubles(G.bankPoints) }),
    pad: false,
    className: 'shop-page',
    body: html`<div class="shop-grid">
      <ul class="ds-select-list shop-list" aria-label="Мотоциклы">${rows}</ul>
      <div class="shop-side">
        <div class="shop-preview-wrap">
          <div id="shop-preview" role="img" aria-label="3D-модель ${bike.name}"></div>
        </div>
        <div class="shop-model">
          <div><p class="ds-kicker">${bike.typeLabel}${owned ? ' · в гараже' : ''}</p><h3>${bike.name}</h3></div>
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

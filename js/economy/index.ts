import { resetAmbulance, startAmbulance } from '../ambulance/index.js';
import { selectedBike } from '../catalog.js';
import { meters, rubles } from '../engine/economy/money.js';
import { orderPayout } from '../engine/economy/orders.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { t } from '../i18n/index.js';
import { G } from '../state.js';
import { resetRunEarnings } from '../wallet.js';
import { formatClock, isHospitalExit, isRestaurantExit, WEAR_PARTS } from './catalog.js';
import { openFuelEmpty, openStopMenu } from './menus.js';
import { buildDeliveryMarker, placeOrderForRun } from './orders.js';
import { closeOverlayToGame, hideEcoToast, showEcoToast } from './overlay.js';
import { pickUpOrder } from './pickup.js';
import {
  buildStopTextures,
  ensureStopPool,
  onStopEntered,
  resetStops,
  spawnEmergencyFuelStop,
  syncStopTrack,
} from './stops/index.js';
import {
  eco,
  fuelPercent,
  loadEco,
  type ResourceMultipliers,
  restoreAll,
  saveEco,
  spendDistance,
  wearLeftPct,
} from './store.js';

const $ = G.$;

let lastEcoHudDraw = 0;

/** Новый заезд: остановки впереди, заказ перенесён, окна закрыты. */
export function prepareRunEconomy(): void {
  G.paused = false;
  G.uiModal = false;
  G.accidentCooldown = 0;
  resetAmbulance();
  resetRunEarnings();
  hideEcoToast();

  ensureStopPool();
  resetStops();
  // Если заезд начинается с пустым баком, ближайшая АЗС должна быть рядом
  if (G.fuelM <= 0) spawnEmergencyFuelStop();

  placeOrderForRun();
  syncStopTrack();
  updateEcoHud(performance.now());
  saveEco();
}

/** Метры заезда тратят топливо и детали. Пустой бак без «своего хода» — окно эвакуатора. */
export function tickEconomy(traveled: number, mult?: ResourceMultipliers): void {
  // Пеший вариант не расходует топливо и не изнашивает детали. Без этой
  // проверки пустой бак после отказа от эвакуатора сразу открывал бы окно.
  const isWalker = isWalkerBike(selectedBike());
  if (!isWalker) spendDistance(traveled, mult);
  if (!isWalker && G.fuelM <= 0 && !G.limpMode && !G.uiModal) {
    openFuelEmpty();
  }
}

export function updateEcoHud(now: number): void {
  if (now - lastEcoHudDraw < 100) return;
  lastEcoHudDraw = now;
  if (!$('eco-fuel-val')) return;

  const isWalker = isWalkerBike(selectedBike());
  const ecoHud = $('eco-hud');
  ecoHud.hidden = isWalker;

  if (!isWalker) {
    const fuelPct = fuelPercent();
    const fuelLevel = fuelPct < 12 ? 'low' : fuelPct < 32 ? 'mid' : '';
    $('eco-fuel-val').textContent = `${Math.round(fuelPct)}%`;
    const fuelBar = $('eco-fuel-bar');
    fuelBar.style.width = `${fuelPct.toFixed(1)}%`;
    fuelBar.className = fuelLevel;
    const fuelRow = document.getElementById('eco-fuel-row');
    if (fuelRow) fuelRow.className = fuelLevel ? `eco-row ${fuelLevel}` : 'eco-row';
    const fuelMeter = fuelBar.parentElement;
    if (fuelMeter) fuelMeter.setAttribute('aria-valuenow', String(Math.round(fuelPct)));

    let wearWarn = false;
    for (const p of WEAR_PARTS) {
      const left = wearLeftPct(p);
      if (left < 45) wearWarn = true;
      const partLevel = left < 20 ? 'low' : left < 45 ? 'mid' : '';
      const val = document.getElementById(`wear-${p}-val`);
      const bar = document.getElementById(`wear-${p}-bar`);
      const cell = document.getElementById(`wear-${p}-cell`);
      if (val) val.textContent = `${Math.round(left)}%`;
      if (cell) cell.className = partLevel ? `eco-part ${partLevel}` : 'eco-part';
      if (bar) {
        bar.style.width = `${Math.max(2, left).toFixed(0)}%`;
        bar.className = partLevel;
        const meter = bar.parentElement;
        if (meter) meter.setAttribute('aria-valuenow', String(Math.round(left)));
      }
    }
    ecoHud.classList.toggle('wear-warn', wearWarn);
  }

  const orderHud = $('order-hud');
  const order = eco.order;
  if (order) {
    orderHud.hidden = false;
    orderHud.classList.toggle('late', order.timeLeft <= 0);
    $('order-title').textContent = t('orderTitle', { restaurant: order.restaurant });
    $('order-time').textContent =
      order.timeLeft >= 0 ? formatClock(order.timeLeft) : `−${formatClock(-order.timeLeft)}`;
    $('order-dist').textContent = meters(Math.max(0, order.remainingM));
    $('order-reward').textContent = `~${rubles(orderPayout(order))}`;
  } else {
    orderHud.hidden = true;
  }
}

/** Полный бак и новые детали. Только для отладки (dev или ?debug). */
export function restoreStats(): { fuel: number; pads: number; oil: number; plugs: number; limp: boolean } {
  restoreAll();
  lastEcoHudDraw = 0;
  updateEcoHud(performance.now());
  if (G.uiModal) closeOverlayToGame();
  showEcoToast(t('restored'), false, t('restoredLabel'));
  return {
    fuel: Math.round(fuelPercent()),
    pads: Math.round(wearLeftPct('pads')),
    oil: Math.round(wearLeftPct('oil')),
    plugs: Math.round(wearLeftPct('plugs')),
    limp: G.limpMode,
  };
}

export function initEconomy(): void {
  G.paused = false;
  G.uiModal = false;
  G.accidentCooldown = 0;
  loadEco();

  buildStopTextures();
  // Пул съездов — при загрузке, чтобы прогрев шейдеров (render/frame.ts) их видел.
  ensureStopPool();
  buildDeliveryMarker();
  onStopEntered((exit) => {
    if (isHospitalExit(exit.type)) startAmbulance();
    else if (isRestaurantExit(exit.type)) pickUpOrder(exit);
    else openStopMenu(exit);
  });
}

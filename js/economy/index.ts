/* =========================================================================
 * 16. ЭКОНОМИКА: ОСТАНОВКИ, ТОПЛИВО, ИЗНОС, ЗАКАЗЫ, ДТП И ПАУЗА
 * -------------------------------------------------------------------------
 * Сборка частей и всё, что видят остальные модули через G:
 *   catalog.ts  — цены, рестораны, типы остановок
 *   store.ts    — топливо, износ, заказ и их сохранение
 *   overlay.ts  — модальное окно и сообщения в HUD
 *   stops/      — остановки на трассе и въезд в их зону
 *   menus.ts    — меню остановок и пустой бак
 *   orders.ts   — заказы на доставку и маркер заказчика
 *   accident.ts — ДТП и лекарства
 *   pause.ts    — пауза
 * ========================================================================= */
import { devToolsEnabled } from '../dev-flag.js';
import { meters, rubles } from '../engine/economy/money.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { G } from '../state.js';
import { clearAccident, handleAccident } from './accident.js';
import { LIMP_MAX_SPEED, WEAR_PARTS, formatClock, isHospitalExit, orderPayout } from './catalog.js';
import { openFuelEmpty, openStopMenu } from './menus.js';
import { buildDeliveryMarker, createOrder, placeOrderForRun, tickOrder, updateDeliveryMarker } from './orders.js';
import { closeOverlayToGame, hideEcoToast, showEcoToast } from './overlay.js';
import { renderPauseMenu, resumeGame, togglePause } from './pause.js';
import {
  buildStopTextures, ensureStopPool, exitPool, onStopEntered, placeAtStop, resetStops,
  spawnEmergencyFuelStop, syncStopTrack, updateStops
} from './stops/index.js';
import { applyWearToStats, eco, fuelPercent, loadEco, restoreAll, saveEco, spendDistance, wearLeftPct } from './store.js';
import { resetAmbulance } from '../ambulance/index.js';

const $ = G.$;

export function initEconomy(): void {
  G.LIMP_MAX_SPEED = LIMP_MAX_SPEED;
  G.paused = false;
  G.uiModal = false;
  G.modalKind = '';
  G.accidentCooldown = 0;
  G.bankedOrderRun = 0;
  loadEco();

  buildStopTextures();
  // Пул съездов — при загрузке, чтобы прогрев шейдеров (render/frame.ts) их видел.
  ensureStopPool();
  buildDeliveryMarker();
  onStopEntered((exit) => {
    if (isHospitalExit(exit?.type) && G.startAmbulance) {
      G.startAmbulance(exit);
      return;
    }
    openStopMenu(exit);
  });

  let ecoSaveTimer = 0;
  let lastEcoHudDraw = 0;

  /** Новый заезд: остановки впереди, заказ перенесён, окна закрыты. */
  function prepareRunEconomy(): void {
    G.paused = false;
    G.uiModal = false;
    G.modalKind = '';
    G.accidentCooldown = 0;
    clearAccident();
    resetAmbulance();
    ecoSaveTimer = 0;
    G.bankedOrderRun = 0;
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
  function tickEconomy(dt: number, traveled: number): void {
    // Пеший вариант не расходует топливо и не изнашивает детали. Без этой
    // проверки пустой бак после отказа от эвакуатора сразу открывал бы окно.
    const isWalker = isWalkerBike(G.selectedBike());
    if (!isWalker) spendDistance(traveled);
    ecoSaveTimer += dt;
    if (ecoSaveTimer >= 3) {
      ecoSaveTimer = 0;
      saveEco();
    }
    if (!isWalker && G.fuelM <= 0 && !G.limpMode && !G.uiModal) {
      G.speed = 0;
      G.keys.gas = false;
      openFuelEmpty();
    }
  }

  function updateEcoHud(now: number): void {
    if (now - lastEcoHudDraw < 100) return;
    lastEcoHudDraw = now;
    if (!$('eco-fuel-val')) return;

    const fuelPct = fuelPercent();
    $('eco-fuel-val').textContent = `${Math.round(fuelPct)}%`;
    const fuelBar = $('eco-fuel-bar');
    fuelBar.style.width = `${fuelPct.toFixed(1)}%`;
    fuelBar.className = fuelPct < 12 ? 'low' : (fuelPct < 32 ? 'mid' : '');
    const fuelMeter = fuelBar.parentElement;
    if (fuelMeter) fuelMeter.setAttribute('aria-valuenow', String(Math.round(fuelPct)));

    for (const p of WEAR_PARTS) {
      const left = wearLeftPct(p);
      const val = $(`wear-${p}-val`);
      const bar = $(`wear-${p}-bar`);
      if (val) val.textContent = `${Math.round(left)}%`;
      if (bar) {
        bar.style.width = `${Math.max(2, left).toFixed(0)}%`;
        bar.className = left < 20 ? 'low' : (left < 45 ? 'mid' : '');
        const meter = bar.parentElement;
        if (meter) meter.setAttribute('aria-valuenow', String(Math.round(left)));
      }
    }

    const orderHud = $('order-hud');
    const order = eco.order;
    if (order) {
      orderHud.hidden = false;
      orderHud.classList.toggle('late', order.timeLeft <= 0);
      $('order-title').textContent = `ЗАКАЗ · ${order.restaurant}`;
      $('order-time').textContent = order.timeLeft >= 0
        ? formatClock(order.timeLeft)
        : `−${formatClock(-order.timeLeft)}`;
      $('order-dist').textContent = meters(Math.max(0, order.remainingM));
      $('order-reward').textContent = `~${rubles(orderPayout(order))}`;
    } else {
      orderHud.hidden = true;
    }
  }

  /** Полный бак и новые детали. Для проверок из блока отладки. */
  function restoreStats() {
    restoreAll();
    lastEcoHudDraw = 0;
    updateEcoHud(performance.now());
    if (G.uiModal && G.modalKind === 'critical') closeOverlayToGame();
    showEcoToast('Как новый', false, 'бак и детали');
    return {
      fuel: Math.round(fuelPercent()),
      pads: Math.round(wearLeftPct('pads')),
      oil: Math.round(wearLeftPct('oil')),
      plugs: Math.round(wearLeftPct('plugs')),
      limp: G.limpMode
    };
  }

  G.exitPool = exitPool;
  G.applyWearToStats = applyWearToStats;
  G.updateExitWorld = updateStops;
  G.updateDeliveryMarker = updateDeliveryMarker;
  G.tickOrder = tickOrder;
  G.tickEconomy = tickEconomy;
  G.updateEcoHud = updateEcoHud;
  G.prepareRunEconomy = prepareRunEconomy;
  G.handleAccident = handleAccident;
  G.closeOverlayToGame = closeOverlayToGame;
  G.renderPauseMenu = renderPauseMenu;
  G.showEcoToast = showEcoToast;
  G.togglePause = togglePause;
  G.resumeGame = resumeGame;
  G.debugStampExitTrack = syncStopTrack;
  G.debugPlaceAtExit = (inside?: boolean) => placeAtStop(inside, closeOverlayToGame);
  // Бесплатный ремонт — только инструмент отладки (dev или ?debug).
  if (devToolsEnabled()) G.debugRestoreStats = restoreStats;
  /** Активный заказ для проверок: с ним ДТП открывает окно лекарств, а не кончает заезд. */
  G.debugCreateOrder = (name = 'Проверка') => createOrder(name);
  /** Меню остановки по типу (fuel, sto, tuning, rest_N) — для снимков интерфейса. */
  G.debugOpenStop = (type: string) => openStopMenu({ type });

  $('btn-pause').addEventListener('click', e => {
    e.preventDefault();
    if (G.started && !G.ended && !G.uiModal) togglePause();
  });
}

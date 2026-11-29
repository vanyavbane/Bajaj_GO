/* =========================================================================
 * ЭКОНОМИКА: МЕНЮ ОСТАНОВОК И ПУСТОЙ БАК
 * -------------------------------------------------------------------------
 * Ресторан (заказ на доставку), АЗС, СТО (замена деталей), тюнинг на
 * остановке. Пустой бак: эвакуатор до АЗС за 1000 ₽ или «своим ходом» 5 км/ч.
 * ========================================================================= */
import { balance, button, callout, card, heading, listItem, panel, rows, tag } from '@bajajgo/design';
import { meters, rubles, shortfall } from '../engine/economy/money.js';
import { G } from '../state.js';
import {
  FUEL_RANGE_M, LIMP_MAX_SPEED, REFUEL_PRICE, RESTAURANTS, TOW_PRICE,
  WEAR_ICONS, WEAR_LABELS, WEAR_LIMITS, formatClock, restaurantIndex
} from './catalog.js';
import { createOrder } from './orders.js';
import { bindExitClose, closeOverlayToGame, exitMenuBackButton, openModal, showEcoToast } from './overlay.js';
import { spawnEmergencyFuelStop, stopLane, syncStopTrack } from './stops/index.js';
import { eco, fuelPercent, saveEco, servicePrice, wearLeftPct } from './store.js';

const $ = G.$;

/** Байк медленно проехал зону остановки: меню по её типу. */
export function openStopMenu(exit) {
  const restIndex = restaurantIndex(exit.type);
  if (restIndex >= 0) renderRestaurantMenu(restIndex);
  else if (exit.type === 'fuel') renderFuelMenu();
  else if (exit.type === 'sto') renderServiceMenu();
  else renderStopTuning();
}

/* ---------- Ресторан ---------- */

/** Каждая остановка rest_N открывает карточку только своего ресторана. */
function renderRestaurantMenu(index) {
  const r = RESTAURANTS[index];
  if (!r) return;
  const order = eco.order;
  const busy = !!order;
  const same = busy && order.restaurant === r.name;

  let note;
  if (busy) {
    note = same
      ? `Заказ этого ресторана уже активен: <b>${r.name}</b>.<br>Осталось ${formatClock(order.timeLeft)} · ${meters(Math.max(0, order.remainingM))} до заказчика.`
      : `Активный заказ: <b>${order.restaurant}</b>.<br>Сначала доставьте его — второй заказ взять нельзя.`;
  } else {
    note = `Заказ на доставку из <b>${r.name}</b>.<br>После подтверждения на дороге появится маркер заказчика.`;
  }

  openModal(panel(`
      ${heading(r.name.toUpperCase(), 'СЪЕЗД · ДОСТАВКА ЕДЫ', r.icon)}
      ${callout(`<b>${r.badge}</b> · ${note}`)}
      ${button({
        id: 'rest-order',
        variant: 'primary',
        label: busy ? 'ЗАКАЗ УЖЕ АКТИВЕН' : 'ВЗЯТЬ ЗАКАЗ НА ДОСТАВКУ',
        disabled: busy
      })}
      ${exitMenuBackButton()}
  `, { size: 'narrow' }), 'exit');

  const orderBtn = $('rest-order');
  if (orderBtn && !busy) {
    orderBtn.addEventListener('click', () => {
      if (eco.order) return;
      createOrder(r.name);
      closeOverlayToGame();
      showEcoToast(`Заказ принят: ${r.name} · ${meters(eco.order.remainingM)} · ${formatClock(eco.order.timeLimit)}`);
    });
  }
  bindExitClose();
}

/* ---------- АЗС ---------- */

/** Пустой бак и отказ от заправки: «своим ходом» до АЗС, она появится в 70 м. */
function goLimp(message) {
  G.limpMode = true;
  saveEco();
  spawnEmergencyFuelStop();
  closeOverlayToGame();
  showEcoToast(message, true);
}

function renderFuelMenu(opts = {}) {
  const pct = Math.round(fuelPercent());
  const full = G.fuelM >= FUEL_RANGE_M - 1;
  const canPay = G.bankPoints >= REFUEL_PRICE;

  openModal(panel(`
      ${heading('АЗС', 'СЪЕЗД · ЗАПРАВКА', 'fuel-pump')}
      ${balance('БАЛАНС', rubles(G.bankPoints))}
      ${opts.message ? callout(opts.message) : ''}
      ${callout(`${opts.viaTow ? 'Эвакуатор доставил вас на ближайшую АЗС.<br>' : ''}Бак: <b>${pct}%</b> · запас хода ≈ <b>${meters(G.fuelM)}</b>.<br>Полного бака хватает на ${meters(FUEL_RANGE_M)}.`)}
      ${button({
        id: 'fuel-fill',
        variant: 'primary',
        label: full ? 'БАК ПОЛОН' : `ЗАЛИТЬ ПОЛНЫЙ БАК — ${REFUEL_PRICE} ₽`,
        disabled: !canPay || full
      })}
      ${(!canPay && !full) ? callout(`Не хватает ${rubles(shortfall(REFUEL_PRICE, G.bankPoints))}.`) : ''}
      ${exitMenuBackButton()}
  `, { size: 'narrow' }), 'exit');

  $('fuel-fill').addEventListener('click', () => {
    if (G.bankPoints < REFUEL_PRICE || G.fuelM >= FUEL_RANGE_M - 1) return;
    G.bankPoints -= REFUEL_PRICE;
    G.fuelM = FUEL_RANGE_M;
    G.limpMode = false;
    if (G.audio) G.audio.playSfx('refuel');
    G.saveGarage();
    saveEco();
    renderFuelMenu({ message: 'Бак заправлен полностью. Можно ехать дальше!' });
  });

  $('poi-close').addEventListener('click', () => {
    if (G.fuelM > 0) {
      closeOverlayToGame();
      return;
    }
    goLimp(opts.viaTow
      ? 'Бак пуст: максимум 5 км/ч. Ближайшая АЗС отмечена на трассе'
      : 'Топлива нет: максимум 5 км/ч. Доедьте до АЗС');
  });
}

/** Бензин кончился посреди заезда: эвакуатор или «своим ходом». */
export function openFuelEmpty() {
  if (G.uiModal || G.ended) return;
  G.speed = 0;
  G.keys.gas = false;
  const canPay = G.bankPoints >= TOW_PRICE;

  openModal(panel(`
      ${heading('БЕНЗИН ЗАКОНЧИЛСЯ', 'МОТОЦИКЛ ЗАГЛОХ · ВЫБЕРИТЕ ДЕЙСТВИЕ', 'fuel-pump')}
      ${balance('БАЛАНС', rubles(G.bankPoints))}
      ${callout(`Можно вызвать эвакуатор до ближайшей АЗС за <b>${TOW_PRICE} ₽</b> (заправка на месте — ещё ${REFUEL_PRICE} ₽) или отказаться и ехать своим ходом с ограничением <b>${LIMP_MAX_SPEED} км/ч</b>.`)}
      ${button({
        id: 'fuel-tow',
        variant: 'primary',
        icon: 'truck-front',
        label: `ЭВАКУАТОР ДО АЗС — ${TOW_PRICE} ₽`,
        disabled: !canPay
      })}
      ${canPay ? '' : callout(`Не хватает ${rubles(shortfall(TOW_PRICE, G.bankPoints))} на эвакуатор.`)}
      ${button({ id: 'fuel-selftow', label: `ОТКАЗАТЬСЯ · ЕХАТЬ СВОИМ ХОДОМ (${LIMP_MAX_SPEED} КМ/Ч)` })}
  `, { size: 'narrow' }), 'critical');

  $('fuel-tow').addEventListener('click', () => {
    if (G.bankPoints < TOW_PRICE) return;
    G.bankPoints -= TOW_PRICE;
    G.saveGarage();
    if (G.trackFuelTowCall) G.trackFuelTowCall();
    G.playerS += 120;
    // Сначала сеть доезжает до новой точки, потом полоса — в кадре её дороги.
    G.roads.step(0);
    G.laneOffset = stopLane(G.playerS, 1);
    G.lateralVelocity = 0;
    syncStopTrack();
    G.speed = 0;
    G.accidentCooldown = 2.0;
    saveEco();
    renderFuelMenu({ viaTow: true });
  });

  $('fuel-selftow').addEventListener('click', () => {
    if (G.trackFuelTowRefusal) G.trackFuelTowRefusal();
    goLimp(`Режим «своим ходом»: максимум ${LIMP_MAX_SPEED} км/ч до АЗС`);
  });
}

/* ---------- СТО ---------- */

function renderServiceMenu(message = '') {
  const bike = G.selectedBike();
  const list = ['pads', 'oil', 'plugs'].map(part => {
    const left = wearLeftPct(part);
    const price = servicePrice(part);
    const needed = eco.wear[part] >= 300;
    const canPay = G.bankPoints >= price;
    const disabled = !needed || !canPay;
    const detail = `Осталось ${Math.round(left)}% · замена каждые ${meters(WEAR_LIMITS[part])}`
      + (!needed ? ' · пока не требуется' : (!canPay ? ' · не хватает денег' : ''));
    return listItem({
      icon: WEAR_ICONS[part],
      title: WEAR_LABELS[part],
      detail,
      price: needed ? rubles(price) : 'НОРМА',
      disabled,
      data: { service: part }
    });
  }).join('');

  openModal(panel(`
      ${heading('СТО', 'СЪЕЗД · РЕМОНТ И ОБСЛУЖИВАНИЕ', 'wrench')}
      ${balance('БАЛАНС', `${rubles(G.bankPoints)} · ${bike.name}`)}
      ${message ? callout(message) : ''}
      ${callout('Изношенные детали ухудшают торможение, динамику и максимальную скорость. После замены ресурс сбрасывается на 100%.')}
      ${rows(list)}
      ${exitMenuBackButton()}
  `, { size: 'narrow' }), 'exit');

  $('overlay').querySelectorAll('[data-service]').forEach(btn => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      const part = btn.dataset.service;
      if (part !== 'pads' && part !== 'oil' && part !== 'plugs') return;
      const price = servicePrice(part);
      if (eco.wear[part] < 300 || G.bankPoints < price) return;
      G.bankPoints -= price;
      eco.wear[part] = 0;
      if (G.audio) G.audio.playSfx('repair');
      G.saveGarage();
      saveEco();
      if (G.trackStoRepair) G.trackStoRepair();
      renderServiceMenu(`${WEAR_LABELS[part]}: деталь заменена, ресурс восстановлен.`);
    });
  });
  bindExitClose();
}

/* ---------- Тюнинг на остановке ---------- */

function renderStopTuning(message = '', statusType = '') {
  const bike = G.selectedBike();
  const eff = G.getBikeEffectiveStats(bike.id);

  const cardsHtml = G.tuningCatalog.map(upg => {
    const price = G.getUpgradePrice(bike, upg);
    const installed = G.hasUpgradeInstalled(bike.id, upg.id);
    const owned = G.hasUpgradeOwned(bike.id, upg.id);
    const status = installed
      ? tag('Установлено', 'good')
      : owned
        ? tag('Куплено')
        : tag(rubles(price), 'warm');
    const actionBtn = installed
      ? button({ variant: 'compact', icon: 'check-lg', label: 'УСТАНОВЛЕНО', data: { 'toggle-upg': upg.id } })
      : owned
        ? button({ variant: 'compact', label: 'УСТАНОВИТЬ', data: { 'toggle-upg': upg.id } })
        : button({ variant: 'compact', label: 'КУПИТЬ', data: { 'buy-upg': upg.id } });
    return card({
      on: installed,
      mark: upg.icon,
      title: upg.name,
      meta: tag(upg.effectLabel, upg.isWarn ? 'warn' : 'plain'),
      detail: upg.desc,
      aside: status + actionBtn
    });
  }).join('');

  openModal(panel(`
      ${heading('ТЮНИНГ', 'СЪЕЗД · ДОВОДКА ТЕКУЩЕГО МОТОЦИКЛА', 'tools')}
      ${balance('БАЛАНС', `${rubles(G.bankPoints)} · ${bike.name} · макс. ${eff.maxSpeed} км/ч`)}
      ${message ? callout(message, statusType === 'err' ? 'err' : 'ok') : ''}
      ${rows(cardsHtml)}
      ${exitMenuBackButton()}
  `, { size: 'narrow' }), 'exit');

  const tuningRoot = $('overlay');
  tuningRoot.querySelectorAll('[data-buy-upg]').forEach(btn => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      const upg = G.tuningCatalog.find(u => u.id === btn.dataset.buyUpg);
      if (!upg) return;
      const bought = G.purchaseUpgrade(bike, upg);
      if (bought.ok && G.audio) G.audio.playSfx('purchase');
      if (!bought.ok) {
        G.pushFeed(`Не хватает ${rubles(bought.missing)} на «${upg.shortName}»`, 'bad');
        renderStopTuning(`Не хватает ${rubles(bought.missing)} на «${upg.shortName}»`, 'err');
        return;
      }
      G.syncVehicleAndCameraVisibility(true);
      G.pushFeed(`«${upg.shortName}» установлено`, 'upgrade');
      renderStopTuning(`«${upg.shortName}» куплено и установлено!`, 'ok');
    });
  });

  tuningRoot.querySelectorAll('[data-toggle-upg]').forEach(btn => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      const upg = G.tuningCatalog.find(u => u.id === btn.dataset.toggleUpg);
      if (!upg) return;
      const toggled = G.toggleUpgrade(bike, upg);
      if (!toggled.ok) return;
      if (G.audio) G.audio.playSfx('purchase');
      G.syncVehicleAndCameraVisibility(true);
      const msg = toggled.installed
        ? `Деталь «${upg.shortName}» установлена`
        : `Деталь «${upg.shortName}» снята (остаётся в гараже)`;
      G.pushFeed(
        toggled.installed ? `«${upg.shortName}» установлено` : `«${upg.shortName}» снято`,
        toggled.installed ? 'upgrade' : 'remove'
      );
      renderStopTuning(msg, 'ok');
    });
  });
  bindExitClose();
}

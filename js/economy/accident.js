/* =========================================================================
 * ЭКОНОМИКА: ДТП
 * -------------------------------------------------------------------------
 * Без заказа ДТП заканчивает заезд. С заказом — выбор: скорая и лекарства
 * за 250 ₽ (заезд и заказ продолжаются) или конец заезда.
 * ========================================================================= */
import { balance, button, callout, sheet } from '@bajajgo/design';
import { rubles, shortfall } from '../engine/economy/money.js';
import { G } from '../state.js';
import { MEDKIT_PRICE } from './catalog.js';
import { closeOverlayToGame, openModal, showEcoToast } from './overlay.js';
import { eco, saveEco } from './store.js';

const $ = G.$;
/** Машина-виновник, пока открыто окно аварии. */
let pendingAccidentCar = null;

export function clearAccident() {
  pendingAccidentCar = null;
}

/** Виновник и все, кто стоит вплотную к байку, рождаются заново впереди. */
function clearAroundBike() {
  if (pendingAccidentCar) G.resetTrafficVehicle(pendingAccidentCar, G.playerS + 120);
  for (const c of G.trafficPool) {
    if (c.s == null || c === pendingAccidentCar) continue;
    const carLat = G.roads.carry(c.lateralOffset, G.playerS, c.s);
    if (Math.abs(c.s - G.playerS) < 32 && Math.abs(carLat - G.laneOffset) < 6) {
      G.resetTrafficVehicle(c, G.playerS + 130 + Math.random() * 40);
    }
  }
}

export function handleAccident(car) {
  if (G.ended || G.uiModal) return;
  G.endSlowMo();
  const order = eco.order;
  if (!order) {
    G.crashGame();
    return;
  }

  pendingAccidentCar = car || null;
  G.speed = Math.max(0, G.speed * 0.2);
  const canPay = G.bankPoints >= MEDKIT_PRICE;

  openModal(sheet({
    title: 'ДТП',
    kicker: 'У вас активный заказ · выберите действие',
    icon: 'exclamation-triangle-fill',
    tone: 'danger',
    body: balance('Баланс', rubles(G.bankPoints))
      + callout(`Скорая помощь и лекарства стоят <b>${MEDKIT_PRICE} ₽</b>. После оплаты заезд продолжается, заказ «${order.restaurant}» сохраняется.`)
      + (canPay ? '' : callout(`Недостаточно денег на лекарства (${rubles(shortfall(MEDKIT_PRICE, G.bankPoints))}). Остаётся только закончить заезд.`, 'err')),
    actions: button({
      id: 'acc-med',
      variant: 'primary',
      icon: 'hospital',
      label: `Скорая + лекарства — ${MEDKIT_PRICE} ₽`,
      disabled: !canPay
    }) + button({ id: 'acc-end', label: 'Отказаться · заезд закончится' })
  }), 'critical', { tone: 'danger' });

  $('acc-med').addEventListener('click', () => {
    if (G.bankPoints < MEDKIT_PRICE) return;
    G.bankPoints -= MEDKIT_PRICE;
    G.saveGarage();
    clearAroundBike();
    pendingAccidentCar = null;
    G.accidentCooldown = 2.5;
    G.speed = 0;
    saveEco();
    closeOverlayToGame();
    showEcoToast(`Лекарства куплены (−${rubles(MEDKIT_PRICE)}). Заказ сохранён`, false);
  });

  $('acc-end').addEventListener('click', () => {
    pendingAccidentCar = null;
    eco.order = null;
    saveEco();
    G.uiModal = false;
    G.modalKind = '';
    G.crashGame();
  });
}

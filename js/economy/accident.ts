/* =========================================================================
 * ЭКОНОМИКА: ДТП
 * -------------------------------------------------------------------------
 * Без заказа ДТП заканчивает заезд. С заказом — выбор: скорая и лекарства
 * за 120 ₽ (заезд и заказ продолжаются) или конец заезда.
 * ========================================================================= */

import { button, callout, chip, note, sheet } from '@bajajgo/design';
import { endSlowMo } from '../effects/slowMo.js';
import { rubles, shortfall } from '../engine/economy/money.js';
import { reportDailyQuestAction } from '../dailyQuests.js';
import { runStream } from '../engine/random.js';
import type { TrafficCar } from '../game-state.d.ts';
import { t } from '../i18n/index.js';
import { G } from '../state.js';
import { resetTrafficVehicle } from '../traffic/spawn.js';
import { crashGame } from '../ui/runEnd.js';
import { hideScreen } from '../ui/screen.js';
import { pay } from '../wallet.js';
import { MEDKIT_PRICE } from './catalog.js';
import { closeOverlayToGame, openModal, showEcoToast } from './overlay.js';
import { eco, saveEco } from './store.js';

/** Случайность подсистемы «accident»: свой поток от зерна заезда. */
const accidentRandom = runStream('accident');

/** Машина-виновник, пока открыто окно аварии. */
let pendingAccidentCar: TrafficCar | null = null;

export function clearAccident(): void {
  pendingAccidentCar = null;
}

/** Виновник и все, кто стоит вплотную к байку, рождаются заново впереди. */
function clearAroundBike(): void {
  if (pendingAccidentCar) resetTrafficVehicle(pendingAccidentCar, G.playerS + 120);
  for (const c of G.trafficPool) {
    if (!c.active || c.s == null || c === pendingAccidentCar) continue;
    const carLat = G.roads.carry(c.lateralOffset, G.playerS, c.s);
    if (Math.abs(c.s - G.playerS) < 32 && Math.abs(carLat - G.laneOffset) < 6) {
      resetTrafficVehicle(c, G.playerS + 130 + accidentRandom() * 40);
    }
  }
}

export function handleAccident(car?: TrafficCar | null): void {
  if (G.ended || G.uiModal) return;
  endSlowMo();
  // Авария сбрасывает no_crash/near_traffic; crashGame повторит для конца заезда — это идемпотентно.
  reportDailyQuestAction('crash');
  const order = eco.order;
  if (!order) {
    crashGame(G.speed);
    return;
  }

  pendingAccidentCar = car || null;
  const impactSpeed = G.speed;
  G.speed = Math.max(0, G.speed * 0.2);
  const canPay = G.bankPoints >= MEDKIT_PRICE;

  openModal(
    sheet({
      title: t('accTitle'),
      kicker: t('accKicker', { name: order.restaurant }),
      icon: 'exclamation-triangle-fill',
      tone: 'danger',
      aside: chip({ label: t('balance'), value: rubles(G.bankPoints) }),
      body: [
        note(t('accNote')),
        canPay ? '' : callout(t('notEnough', { amount: rubles(shortfall(MEDKIT_PRICE, G.bankPoints)) }), 'err'),
      ],
      actions: [
        button({
          id: 'acc-med',
          variant: 'primary',
          icon: 'hospital',
          label: t('accAmbulance', { price: MEDKIT_PRICE }),
          disabled: !canPay,
          onClick: payMedics,
        }),
        button({ label: t('accEnd'), onClick: () => endRun(impactSpeed) }),
      ],
    }),
    { tone: 'danger' }
  );
}

/** Скорая оплачена: заезд и заказ продолжаются. */
function payMedics(): void {
  if (!pay(MEDKIT_PRICE)) return;
  clearAroundBike();
  pendingAccidentCar = null;
  G.accidentCooldown = 2.5;
  G.speed = 0;
  saveEco();
  closeOverlayToGame();
  showEcoToast(`−${rubles(MEDKIT_PRICE)}`, false, t('accPaid'));
}

function endRun(impactSpeed: number): void {
  pendingAccidentCar = null;
  eco.order = null;
  saveEco();
  G.uiModal = false;
  hideScreen();
  crashGame(impactSpeed);
}

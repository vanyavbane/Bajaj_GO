/* =========================================================================
 * ЭКОНОМИКА: ДТП
 * -------------------------------------------------------------------------
 * Без заказа ДТП заканчивает заезд. С заказом — выбор: скорая и лекарства
 * за 120 ₽ (заезд и заказ продолжаются) или конец заезда.
 * ========================================================================= */
import { button, callout, chip, note, sheet } from '@bajajgo/design';
import { rubles, shortfall } from '../engine/economy/money.js';
import type { TrafficCar } from '../game-state.d.ts';
import { G } from '../state.js';
import { MEDKIT_PRICE } from './catalog.js';
import { closeOverlayToGame, openModal, showEcoToast } from './overlay.js';
import { eco, saveEco } from './store.js';
import { runStream } from '../engine/random.js';
import { endSlowMo } from '../effects.js';
import { saveGarage } from '../catalog.js';
import { crashGame } from '../ui/run.js';
import { resetTrafficVehicle } from '../traffic/spawn.js';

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
    if (c.s == null || c === pendingAccidentCar) continue;
    const carLat = G.roads.carry(c.lateralOffset, G.playerS, c.s);
    if (Math.abs(c.s - G.playerS) < 32 && Math.abs(carLat - G.laneOffset) < 6) {
      resetTrafficVehicle(c, G.playerS + 130 + accidentRandom() * 40);
    }
  }
}

export function handleAccident(car?: TrafficCar | null): void {
  if (G.ended || G.uiModal) return;
  endSlowMo();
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
      title: 'ДТП',
      kicker: `Заказ «${order.restaurant}» в пути`,
      icon: 'exclamation-triangle-fill',
      tone: 'danger',
      aside: chip({ label: 'Баланс', value: rubles(G.bankPoints) }),
      body: [
        note('Скорая — и едешь дальше, заказ сохранится.'),
        canPay ? '' : callout(`Не хватает ${rubles(shortfall(MEDKIT_PRICE, G.bankPoints))}`, 'err'),
      ],
      actions: [
        button({
          id: 'acc-med',
          variant: 'primary',
          icon: 'hospital',
          label: `Скорая + лекарства — ${MEDKIT_PRICE} ₽`,
          disabled: !canPay,
          onClick: payMedics,
        }),
        button({ label: 'Закончить заезд', onClick: () => endRun(impactSpeed) }),
      ],
    }),
    'critical',
    { tone: 'danger' }
  );
}

/** Скорая оплачена: заезд и заказ продолжаются. */
function payMedics(): void {
  if (G.bankPoints < MEDKIT_PRICE) return;
  G.bankPoints -= MEDKIT_PRICE;
  saveGarage();
  clearAroundBike();
  pendingAccidentCar = null;
  G.accidentCooldown = 2.5;
  G.speed = 0;
  saveEco();
  closeOverlayToGame();
  showEcoToast(`−${rubles(MEDKIT_PRICE)}`, false, 'лекарства · заказ цел');
}

function endRun(impactSpeed: number): void {
  pendingAccidentCar = null;
  eco.order = null;
  saveEco();
  G.uiModal = false;
  G.modalKind = '';
  crashGame(impactSpeed);
}

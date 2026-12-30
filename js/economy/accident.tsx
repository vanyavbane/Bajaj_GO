/* =========================================================================
 * ЭКОНОМИКА: ДТП — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Без заказа ДТП заканчивает заезд. С заказом — выбор: скорая и лекарства
 * за 120 ₽ (заезд и заказ продолжаются) или конец заезда.
 * ========================================================================= */
import { AlertTriangle, Cross } from 'lucide-react';
import { StatChip } from '@/ui/components/StatChip.js';
import { Button } from '@/ui/components/ui/button.js';
import { SettingCallout, SettingNote } from '@/ui/settings/shared.js';
import { reportDailyQuestAction } from '../dailyQuests.js';
import { endSlowMo } from '../effects/slowMo.js';
import { rubles, shortfall } from '../engine/economy/money.js';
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

const accidentRandom = runStream('accident');
let pendingAccidentCar: TrafficCar | null = null;

export function clearAccident(): void {
  pendingAccidentCar = null;
}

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
    {
      title: t('accTitle'),
      kicker: t('accKicker', { name: order.restaurant }),
      icon: <AlertTriangle className="size-5" />,
      tone: 'danger',
      aside: <StatChip label={t('balance')} value={rubles(G.bankPoints)} />,
      body: (
        <>
          <SettingNote>{t('accNote')}</SettingNote>
          {!canPay ? (
            <SettingCallout
              tone="err"
              message={t('notEnough', { amount: rubles(shortfall(MEDKIT_PRICE, G.bankPoints)) })}
            />
          ) : null}
        </>
      ),
      actions: (
        <>
          <Button id="acc-med" variant="default" size="lg" className="w-full" disabled={!canPay} onClick={payMedics}>
            <Cross />
            <span>{t('accAmbulance', { price: MEDKIT_PRICE })}</span>
          </Button>
          <Button variant="secondary" className="w-full" onClick={() => endRun(impactSpeed)}>
            {t('accEnd')}
          </Button>
        </>
      ),
    },
    { tone: 'danger' }
  );
}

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

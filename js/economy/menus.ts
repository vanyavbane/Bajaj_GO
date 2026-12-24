/* =========================================================================
 * ЭКОНОМИКА: МЕНЮ ОСТАНОВОК И ПУСТОЙ БАК
 * -------------------------------------------------------------------------
 * АЗС, СТО (замена деталей), тюнинг на
 * остановке. Пустой бак: эвакуатор до АЗС за 400 ₽, жетон эвакуатора или
 * «своим ходом» 5 км/ч.
 * ========================================================================= */

import { actionRow, button, callout, chip, html, meterRow, note, sheet, stats, tag } from '@bajajgo/design';
import { playSfx } from '../audio/sfx.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import {
  getBikeEffectiveStats,
  getUpgradePrice,
  hasUpgradeInstalled,
  hasUpgradeOwned,
  purchaseUpgrade,
  selectedBike,
  toggleUpgrade,
} from '../catalog.js';
import { tuningCatalog } from '../catalogData.js';
import { releaseAll } from '../controls/held.js';
import { meters, rubles, shortfall } from '../engine/economy/money.js';
import type { BikeStats, TuningUpgrade } from '../game-state.d.ts';
import { t } from '../i18n/index.js';
import { bikeName } from '../i18n/world.js';
import { track } from '../playerStats.js';
import { consumeFreeTuningToken, consumeTowToken, getFreeTuningTokens, getTowTokens } from '../seasonPass.js';
import { G } from '../state.js';
import { pay } from '../wallet.js';
import {
  FUEL_RANGE_M,
  LIMP_MAX_SPEED,
  REFUEL_PRICE,
  TOW_PRICE,
  WEAR_ICONS,
  WEAR_LABELS,
  WEAR_PARTS,
} from './catalog.js';
import { closeOverlayToGame, exitButton, openModal, showEcoToast } from './overlay.js';
import { spawnEmergencyFuelStop, stopLane, syncStopTrack } from './stops/index.js';
import { eco, fuelPercent, saveEco, servicePrice, wearLeftPct } from './store.js';

/** Баланс в шапке шторки — у всех окон остановок одинаково. */
const bank = () => chip({ label: t('balance'), value: rubles(G.bankPoints) });

/** Байк медленно проехал зону остановки: меню по её типу. */
export function openStopMenu(exit: { type: string }): void {
  if (exit.type === 'fuel') renderFuelMenu();
  else if (exit.type === 'sto') renderServiceMenu();
  else renderStopTuning();
}

/* ---------- АЗС ---------- */

/** Пустой бак и отказ от заправки: «своим ходом» до АЗС, она появится в 70 м. */
function goLimp(message: string): void {
  G.limpMode = true;
  saveEco();
  spawnEmergencyFuelStop();
  closeOverlayToGame();
  showEcoToast(`${LIMP_MAX_SPEED} ${t('unitKmh')}`, true, t('stopLimpToast', { msg: message }));
}

interface FuelMenuOptions {
  viaTow?: boolean;
  message?: string;
}

function renderFuelMenu(opts: FuelMenuOptions = {}): void {
  const pct = Math.round(fuelPercent());
  // Игрок видит «100%»: платить за последние метры не предлагаем.
  const full = pct >= 100;
  const canPay = G.bankPoints >= REFUEL_PRICE;
  const refuel = () => {
    if (full || !pay(REFUEL_PRICE)) return;
    G.fuelM = FUEL_RANGE_M;
    G.limpMode = false;
    playSfx('refuel');
    saveEco();
    renderFuelMenu({ message: t('stopFilled') });
  };
  const leave = () => {
    if (G.fuelM > 0) closeOverlayToGame();
    else goLimp(opts.viaTow ? t('stopLimpTow') : t('stopLimpTo'));
  };

  openModal(
    sheet({
      title: t('stopFuel'),
      kicker: opts.viaTow ? t('stopFuelTow') : t('stopFuelExit'),
      icon: 'fuel-pump',
      aside: bank(),
      body: [
        opts.message ? callout(opts.message, 'ok') : '',
        stats([
          { label: t('stopTank'), value: `${pct}%`, tone: pct < 20 ? 'bad' : 'text' },
          { label: t('stopRange'), value: meters(G.fuelM) },
        ]),
        !canPay && !full
          ? callout(t('notEnough', { amount: rubles(shortfall(REFUEL_PRICE, G.bankPoints)) }), 'err')
          : '',
      ],
      actions: [
        button({
          silent: true,
          variant: 'primary',
          label: full ? t('stopTankFull') : t('stopFillFull', { price: REFUEL_PRICE }),
          disabled: !canPay || full,
          onClick: refuel,
        }),
        exitButton(leave),
      ],
    }),
    { onBack: leave }
  );
}

/** Эвакуатор уже оплачен (деньгами или жетоном): переносим байк к АЗС. */
function towToFuelStop(): void {
  track('fuelTowCalls');
  G.playerS += 120;
  // Сначала сеть доезжает до новой точки, потом полоса — в кадре её дороги.
  G.roads.step(0);
  G.laneOffset = stopLane(G.playerS);
  G.lateralVelocity = 0;
  syncStopTrack();
  G.speed = 0;
  G.accidentCooldown = 2.0;
  saveEco();
  renderFuelMenu({ viaTow: true });
}

/** Бензин кончился посреди заезда: эвакуатор, жетон или «своим ходом». */
export function openFuelEmpty(): void {
  if (G.uiModal || G.ended) return;
  G.speed = 0;
  releaseAll();
  const canPay = G.bankPoints >= TOW_PRICE;
  const towTokens = getTowTokens();

  openModal(
    sheet({
      title: t('stopEmptyTitle'),
      kicker: t('stopEmptyKicker'),
      icon: 'fuel-pump',
      aside: bank(),
      body: [
        note(t('stopRefuelCost', { price: REFUEL_PRICE })),
        towTokens > 0 ? callout(t('stopTowTokenCount', { count: towTokens }), 'ok') : '',
        canPay ? '' : callout(t('stopTowShort', { amount: rubles(shortfall(TOW_PRICE, G.bankPoints)) }), 'err'),
      ],
      actions: [
        button({
          id: 'fuel-tow',
          variant: 'primary',
          icon: 'truck-front',
          label: t('stopTowToFuel', { price: TOW_PRICE }),
          disabled: !canPay,
          onClick: () => {
            if (pay(TOW_PRICE)) towToFuelStop();
          },
        }),
        towTokens > 0
          ? button({
              icon: 'truck-front',
              label: t('stopTowTokenFree'),
              onClick: () => {
                if (consumeTowToken()) towToFuelStop();
              },
            })
          : '',
        button({
          label: t('stopRefuseTow', { speed: LIMP_MAX_SPEED }),
          onClick: () => {
            track('fuelTowRefusals');
            goLimp(t('stopLimpTo'));
          },
        }),
      ],
    })
  );
}

/* ---------- СТО ---------- */

function renderServiceMenu(message = ''): void {
  const bike = selectedBike();
  const list = WEAR_PARTS.map((part) => {
    const price = servicePrice(part);
    const needed = eco.wear[part] >= 300;
    const canPay = G.bankPoints >= price;
    return meterRow({
      icon: WEAR_ICONS[part],
      label: t(WEAR_LABELS[part]),
      pct: wearLeftPct(part),
      action: needed
        ? button({
            variant: 'compact',
            label: t('stopReplace', { price: rubles(price) }),
            disabled: !canPay,
            silent: true,
            onClick: () => replacePart(part),
          })
        : t('stopNormal'),
    });
  });

  openModal(
    sheet({
      title: t('stopSto'),
      kicker: t('stopStoExit', { bike: bikeName(bike) }),
      icon: 'wrench',
      aside: bank(),
      body: [message ? callout(message, 'ok') : '', html`<ul class="ds-meters">${list}</ul>`],
      actions: exitButton(),
    }),
    { onBack: closeOverlayToGame }
  );
}

function replacePart(part: (typeof WEAR_PARTS)[number]): void {
  const price = servicePrice(part);
  if (eco.wear[part] < 300 || !pay(price)) return;
  eco.wear[part] = 0;
  playSfx('repair');
  saveEco();
  track('stoRepairs');
  renderServiceMenu(t('stopPartLikeNew', { part: t(WEAR_LABELS[part]) }));
}

/* ---------- Тюнинг на остановке ---------- */

function renderStopTuning(message = '', tone: 'ok' | 'err' = 'ok'): void {
  const bike = selectedBike();
  const eff = getBikeEffectiveStats(bike.id);
  const freeTokens = getFreeTuningTokens();

  const rows = tuningCatalog.map((upg) => {
    const price = getUpgradePrice(bike, upg);
    const installed = hasUpgradeInstalled(bike.id, upg.id);
    const owned = hasUpgradeOwned(bike.id, upg.id);
    const act = (label: string, onClick: () => void, disabled = false) =>
      button({ variant: 'compact', label, disabled, silent: true, onClick });
    const buy = () => buyUpgrade(bike, upg);
    const toggle = () => switchUpgrade(bike, upg);
    const [side, action] = installed
      ? [tag(t('stopInstalled'), 'good'), act(t('stopRemovePart'), toggle)]
      : owned
        ? [tag(t('stopOwned')), act(t('stopInstall'), toggle)]
        : freeTokens > 0
          ? [tag(t('stopToken'), 'good'), act(t('stopFree'), buy)]
          : [
              tag(rubles(price), G.bankPoints >= price ? 'warm' : 'plain'),
              act(t('stopBuyShort'), buy, G.bankPoints < price),
            ];
    return actionRow({
      on: installed,
      icon: upg.icon,
      title: t(upg.name),
      sub: upgradeEffect(upg),
      hint: t(upg.desc),
      side,
      action,
    });
  });

  openModal(
    sheet({
      title: t('stopTuningTitle'),
      kicker: t('stopTuningExit', { bike: bikeName(bike), speed: eff.maxSpeed }),
      icon: 'tools',
      aside: bank(),
      body: [
        message ? callout(message, tone) : '',
        freeTokens > 0 ? callout(t('stopFreeTuningNote', { count: freeTokens }), 'ok') : '',
        html`<ul class="ds-acts">${rows}</ul>`,
      ],
      actions: exitButton(),
    }),
    { onBack: closeOverlayToGame }
  );
}

function upgradeEffect({ speedBonus, accelMult, brakeMult }: TuningUpgrade): string {
  const percent = (part: number) => ({ n: Math.round(part * 100) });
  if (accelMult) return t('upgAccel', percent(accelMult));
  if (brakeMult) return t('upgBraking', percent(brakeMult));
  return `${speedBonus < 0 ? '−' : '+'}${Math.abs(speedBonus)} ${t('unitKmh')}`;
}

function buyUpgrade(bike: BikeStats, upg: TuningUpgrade): void {
  const bought = purchaseUpgrade(bike, upg, () => getFreeTuningTokens() > 0 && consumeFreeTuningToken());
  if (!bought.ok) {
    renderStopTuning(
      t('stopNotEnoughFor', { amount: rubles('missing' in bought ? bought.missing : 0), name: t(upg.name) }),
      'err'
    );
    return;
  }
  playSfx('purchase');
  syncVehicleAndCameraVisibility(true);
  renderStopTuning(t(bought.free ? 'stopInstalledFree' : 'stopBoughtAndInstalled', { name: t(upg.name) }));
}

function switchUpgrade(bike: BikeStats, upg: TuningUpgrade): void {
  const toggled = toggleUpgrade(bike, upg);
  if (!toggled.ok) return;
  playSfx('purchase');
  syncVehicleAndCameraVisibility(true);
  renderStopTuning(t(toggled.installed ? 'stopPartInstalled' : 'stopPartRemoved', { name: t(upg.name) }));
}

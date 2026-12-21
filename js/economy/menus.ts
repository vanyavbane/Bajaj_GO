/* =========================================================================
 * ЭКОНОМИКА: МЕНЮ ОСТАНОВОК И ПУСТОЙ БАК
 * -------------------------------------------------------------------------
 * Ресторан (заказ на доставку), АЗС, СТО (замена деталей), тюнинг на
 * остановке. Пустой бак: эвакуатор до АЗС за 400 ₽, жетон эвакуатора или
 * «своим ходом» 5 км/ч.
 * ========================================================================= */
import { actionRow, button, callout, chip, meterRow, note as noteText, sheet, stats, tag } from '@bajajgo/design';
import { meters, rubles, shortfall } from '../engine/economy/money.js';
import { G } from '../state.js';
import {
  FUEL_RANGE_M,
  LIMP_MAX_SPEED,
  ORDER_MAX_M,
  ORDER_MIN_M,
  REFUEL_PRICE,
  RESTAURANTS,
  TOW_PRICE,
  WEAR_ICONS,
  WEAR_LABELS,
  WEAR_PARTS,
  formatClock,
  restaurantIndex,
} from './catalog.js';
import { createOrder } from './orders.js';
import { bindExitClose, closeOverlayToGame, exitMenuBackButton, openModal, showEcoToast } from './overlay.js';
import { spawnEmergencyFuelStop, stopLane, syncStopTrack } from './stops/index.js';
import { eco, fuelPercent, saveEco, servicePrice, wearLeftPct } from './store.js';
import { trackFuelTowCall, trackFuelTowRefusal, trackStoRepair } from '../playerStats.js';
import { consumeTowToken, getFreeTuningTokens, getTowTokens } from '../seasonPass.js';
import {
  getBikeEffectiveStats,
  getUpgradePrice,
  hasUpgradeInstalled,
  hasUpgradeOwned,
  purchaseUpgrade,
  saveGarage,
  selectedBike,
  toggleUpgrade,
  tuningCatalog,
} from '../catalog.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';

const $ = G.$;

/** Баланс в шапке шторки — у всех окон остановок одинаково. */
const bank = () => chip({ label: 'Баланс', value: rubles(G.bankPoints) });

/** Байк медленно проехал зону остановки: меню по её типу. */
export function openStopMenu(exit: { type: string }): void {
  const restIndex = restaurantIndex(exit.type);
  if (restIndex >= 0) renderRestaurantMenu(restIndex);
  else if (exit.type === 'fuel') renderFuelMenu();
  else if (exit.type === 'sto') renderServiceMenu();
  else renderStopTuning();
}

/* ---------- Ресторан ---------- */

/** Каждая остановка rest_N открывает карточку только своего ресторана. */
function renderRestaurantMenu(index: number): void {
  const r = RESTAURANTS[index];
  if (!r) return;
  const order = eco.order;
  const busy = !!order;
  const same = busy && order.restaurant === r.name;

  openModal(
    sheet({
      title: r.name,
      kicker: 'Съезд · доставка',
      icon: r.icon,
      aside: bank(),
      body: busy
        ? same
          ? stats([
              { label: 'Осталось', value: formatClock(order.timeLeft), tone: 'signal' },
              { label: 'До клиента', value: meters(Math.max(0, order.remainingM)) },
            ])
          : callout(`Сначала доставь «${order.restaurant}»`, 'err')
        : stats([
            { label: 'Награда', value: 'до 1 000 ₽', tone: 'gold' },
            { label: 'Ехать', value: `${ORDER_MIN_M}–${ORDER_MAX_M} м` },
          ]) + noteText('Быстрее довёз — больше заплатят'),
      actions:
        button({
          id: 'rest-order',
          variant: 'primary',
          label: busy ? 'Заказ уже в пути' : 'Взять заказ',
          disabled: busy,
        }) + exitMenuBackButton(),
    }),
    'exit'
  );

  const orderBtn = $('rest-order');
  if (orderBtn && !busy) {
    orderBtn.addEventListener('click', () => {
      if (eco.order) return;
      const order = createOrder(r.name);
      closeOverlayToGame();
      showEcoToast(formatClock(order.timeLimit), false, `заказ · ${meters(order.remainingM)}`);
    });
  }
  bindExitClose();
}

/* ---------- АЗС ---------- */

/** Пустой бак и отказ от заправки: «своим ходом» до АЗС, она появится в 70 м. */
function goLimp(message: string): void {
  G.limpMode = true;
  saveEco();
  spawnEmergencyFuelStop();
  closeOverlayToGame();
  showEcoToast(`${LIMP_MAX_SPEED} км/ч`, true, `своим ходом · ${message}`);
}

interface FuelMenuOptions {
  viaTow?: boolean;
  message?: string;
}

function renderFuelMenu(opts: FuelMenuOptions = {}): void {
  const pct = Math.round(fuelPercent());
  const full = G.fuelM >= FUEL_RANGE_M - 1;
  const canPay = G.bankPoints >= REFUEL_PRICE;

  openModal(
    sheet({
      title: 'АЗС',
      kicker: opts.viaTow ? 'Эвакуатор довёз' : 'Съезд · заправка',
      icon: 'fuel-pump',
      aside: bank(),
      body:
        (opts.message ? callout(opts.message, 'ok') : '') +
        stats([
          { label: 'Бак', value: `${pct}%`, tone: pct < 20 ? 'bad' : 'text' },
          { label: 'Хватит на', value: meters(G.fuelM) },
        ]) +
        (!canPay && !full ? callout(`Не хватает ${rubles(shortfall(REFUEL_PRICE, G.bankPoints))}`, 'err') : ''),
      actions:
        button({
          id: 'fuel-fill',
          variant: 'primary',
          label: full ? 'Бак полон' : `Залить полный бак — ${REFUEL_PRICE} ₽`,
          disabled: !canPay || full,
        }) + exitMenuBackButton(),
    }),
    'exit'
  );

  $('fuel-fill').addEventListener('click', () => {
    if (G.bankPoints < REFUEL_PRICE || G.fuelM >= FUEL_RANGE_M - 1) return;
    G.bankPoints -= REFUEL_PRICE;
    G.fuelM = FUEL_RANGE_M;
    G.limpMode = false;
    G.audio.playSfx('refuel');
    saveGarage();
    saveEco();
    renderFuelMenu({ message: 'Бак заправлен полностью. Можно ехать дальше!' });
  });

  $('poi-close').addEventListener('click', () => {
    if (G.fuelM > 0) {
      closeOverlayToGame();
      return;
    }
    goLimp(opts.viaTow ? 'АЗС впереди' : 'до АЗС');
  });
}

/** Эвакуатор уже оплачен (деньгами или жетоном): переносим байк к АЗС. */
function towToFuelStop(): void {
  trackFuelTowCall();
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
}

/** Бензин кончился посреди заезда: эвакуатор, жетон или «своим ходом». */
export function openFuelEmpty(): void {
  if (G.uiModal || G.ended) return;
  G.speed = 0;
  G.keys.gas = false;
  const canPay = G.bankPoints >= TOW_PRICE;
  const towTokens = getTowTokens();

  openModal(
    sheet({
      title: 'Бензин закончился',
      kicker: 'Мотоцикл заглох',
      icon: 'fuel-pump',
      aside: bank(),
      body:
        noteText(`Заправка на АЗС — ещё ${REFUEL_PRICE} ₽`) +
        (towTokens > 0 ? callout(`Жетон эвакуатора: ${towTokens} · вызов бесплатно`, 'ok') : '') +
        (canPay ? '' : callout(`На эвакуатор не хватает ${rubles(shortfall(TOW_PRICE, G.bankPoints))}`, 'err')),
      actions:
        button({
          id: 'fuel-tow',
          variant: 'primary',
          icon: 'truck-front',
          label: `Эвакуатор до АЗС — ${TOW_PRICE} ₽`,
          disabled: !canPay,
        }) +
        (towTokens > 0
          ? button({ id: 'fuel-tow-token', icon: 'truck-front', label: 'Жетон эвакуатора · бесплатно' })
          : '') +
        button({ id: 'fuel-selftow', label: `Отказаться · своим ходом (${LIMP_MAX_SPEED} км/ч)` }),
    }),
    'critical'
  );

  $('fuel-tow').addEventListener('click', () => {
    if (G.bankPoints < TOW_PRICE) return;
    G.bankPoints -= TOW_PRICE;
    saveGarage();
    towToFuelStop();
  });

  if (towTokens > 0) {
    $('fuel-tow-token').addEventListener('click', () => {
      if (!consumeTowToken()) return;
      towToFuelStop();
    });
  }

  $('fuel-selftow').addEventListener('click', () => {
    trackFuelTowRefusal();
    goLimp('до АЗС');
  });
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
      label: WEAR_LABELS[part],
      pct: wearLeftPct(part),
      action: needed
        ? button({
            variant: 'compact',
            label: `Заменить · ${rubles(price)}`,
            disabled: !canPay,
            data: { service: part },
          })
        : 'в норме',
    });
  }).join('');

  openModal(
    sheet({
      title: 'СТО',
      kicker: `Съезд · ${bike.name}`,
      icon: 'wrench',
      aside: bank(),
      body: (message ? callout(message, 'ok') : '') + `<ul class="ds-meters">${list}</ul>`,
      actions: exitMenuBackButton(),
    }),
    'exit'
  );

  $('overlay')
    .querySelectorAll('[data-service]')
    .forEach((btn) => {
      if (!(btn instanceof HTMLElement)) return;
      btn.addEventListener('click', () => {
        const part = btn.dataset.service;
        if (part !== 'pads' && part !== 'oil' && part !== 'plugs') return;
        const price = servicePrice(part);
        if (eco.wear[part] < 300 || G.bankPoints < price) return;
        G.bankPoints -= price;
        eco.wear[part] = 0;
        G.audio.playSfx('repair');
        saveGarage();
        saveEco();
        trackStoRepair();
        renderServiceMenu(`${WEAR_LABELS[part]} — как новые`);
      });
    });
  bindExitClose();
}

/* ---------- Тюнинг на остановке ---------- */

function renderStopTuning(message = '', statusType = ''): void {
  const bike = selectedBike();
  const eff = getBikeEffectiveStats(bike.id);
  const freeTokens = getFreeTuningTokens();
  const tokenNote =
    freeTokens > 0
      ? callout(
          `Бесплатный тюнинг из сезонного пропуска: ${freeTokens}. Следующая установка спишется токеном, а не деньгами.`,
          'ok'
        )
      : '';

  const cardsHtml = tuningCatalog
    .map((upg) => {
      const price = getUpgradePrice(bike, upg);
      const installed = hasUpgradeInstalled(bike.id, upg.id);
      const owned = hasUpgradeOwned(bike.id, upg.id);
      const action = installed
        ? button({ variant: 'compact', label: 'Снять', data: { 'toggle-upg': upg.id } })
        : owned
          ? button({ variant: 'compact', label: 'Поставить', data: { 'toggle-upg': upg.id } })
          : freeTokens > 0
            ? button({ variant: 'compact', label: 'Бесплатно', data: { 'buy-upg': upg.id } })
            : button({
                variant: 'compact',
                label: 'Купить',
                disabled: G.bankPoints < price,
                data: { 'buy-upg': upg.id },
              });
      const side = installed
        ? tag('Стоит', 'good')
        : owned
          ? tag('Куплено')
          : freeTokens > 0
            ? tag('Токен', 'good')
            : tag(rubles(price), G.bankPoints >= price ? 'warm' : 'plain');
      return actionRow({
        on: installed,
        icon: upg.icon,
        title: upg.shortName || upg.name,
        sub: upg.effectShort || upg.effectLabel,
        hint: upg.desc,
        side,
        action,
      });
    })
    .join('');

  openModal(
    sheet({
      title: 'Тюнинг',
      kicker: `Съезд · ${bike.name} · ${eff.maxSpeed} км/ч`,
      icon: 'tools',
      aside: bank(),
      body:
        (message ? callout(message, statusType === 'err' ? 'err' : 'ok') : '') +
        tokenNote +
        `<ul class="ds-acts">${cardsHtml}</ul>`,
      actions: exitMenuBackButton(),
    }),
    'exit'
  );

  const tuningRoot = $('overlay');
  tuningRoot.querySelectorAll('[data-buy-upg]').forEach((btn) => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      const upg = tuningCatalog.find((u) => u.id === btn.dataset.buyUpg);
      if (!upg) return;
      const bought = purchaseUpgrade(bike, upg);
      if (bought.ok && G.audio) G.audio.playSfx('purchase');
      if (!bought.ok) {
        renderStopTuning(`Не хватает ${rubles('missing' in bought ? bought.missing : 0)} на «${upg.shortName}»`, 'err');
        return;
      }
      syncVehicleAndCameraVisibility(true);
      renderStopTuning(
        bought.free
          ? `«${upg.shortName}» установлено бесплатно по пропуску!`
          : `«${upg.shortName}» куплено и установлено!`,
        'ok'
      );
    });
  });

  tuningRoot.querySelectorAll('[data-toggle-upg]').forEach((btn) => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      const upg = tuningCatalog.find((u) => u.id === btn.dataset.toggleUpg);
      if (!upg) return;
      const toggled = toggleUpgrade(bike, upg);
      if (!toggled.ok) return;
      G.audio.playSfx('purchase');
      syncVehicleAndCameraVisibility(true);
      const msg = toggled.installed
        ? `Деталь «${upg.shortName}» установлена`
        : `Деталь «${upg.shortName}» снята (остаётся в гараже)`;
      renderStopTuning(msg, 'ok');
    });
  });
  bindExitClose();
}

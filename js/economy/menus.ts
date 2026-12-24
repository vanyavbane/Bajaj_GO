/* =========================================================================
 * ЭКОНОМИКА: МЕНЮ ОСТАНОВОК И ПУСТОЙ БАК
 * -------------------------------------------------------------------------
 * Ресторан (заказ на доставку), АЗС, СТО (замена деталей), тюнинг на
 * остановке. Пустой бак: эвакуатор до АЗС за 400 ₽, жетон эвакуатора или
 * «своим ходом» 5 км/ч.
 * ========================================================================= */
import { actionRow, button, callout, chip, html, meterRow, note, sheet, stats, tag } from '@bajajgo/design';
import { meters, rubles, shortfall } from '../engine/economy/money.js';
import type { BikeStats, TuningUpgrade } from '../game-state.d.ts';
import { G } from '../state.js';
import {
  FUEL_RANGE_M,
  LIMP_MAX_SPEED,
  REFUEL_PRICE,
  RESTAURANTS,
  TOW_PRICE,
  WEAR_ICONS,
  WEAR_LABELS,
  WEAR_PARTS,
  formatClock,
  orderDistanceRange,
  restaurantIndex,
} from './catalog.js';
import { createOrder } from './orders.js';
import { closeOverlayToGame, exitButton, openModal, showEcoToast } from './overlay.js';
import { spawnEmergencyFuelStop, stopLane, syncStopTrack } from './stops/index.js';
import { eco, fuelPercent, saveEco, servicePrice, wearLeftPct } from './store.js';
import { track } from '../playerStats.js';
import { consumeFreeTuningToken, consumeTowToken, getFreeTuningTokens, getTowTokens } from '../seasonPass.js';
import {
  getBikeEffectiveStats,
  getUpgradePrice,
  hasUpgradeInstalled,
  hasUpgradeOwned,
  purchaseUpgrade,
  selectedBike,
  toggleUpgrade,
} from '../catalog.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { releaseAll } from '../controls/held.js';
import { pay } from '../wallet.js';
import { tuningCatalog } from '../catalogData.js';
import { playSfx } from '../audio/sfx.js';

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
  const { min: orderMinM, max: orderMaxM } = orderDistanceRange(getBikeEffectiveStats(selectedBike().id).maxSpeed);
  const takeOrder = () => {
    if (eco.order) return;
    const next = createOrder(r.name);
    closeOverlayToGame();
    showEcoToast(formatClock(next.timeLimit), false, `заказ · ${meters(next.remainingM)}`);
  };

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
        : [
            stats([
              { label: 'Награда', value: 'до 1 200 ₽', tone: 'gold' },
              { label: 'Ехать', value: `${orderMinM}–${orderMaxM} м` },
            ]),
            note('Таймер впритык — распердол даёт запас времени и полную награду'),
          ],
      actions: [
        button({
          variant: 'primary',
          label: busy ? 'Заказ уже в пути' : 'Взять заказ',
          disabled: busy,
          onClick: takeOrder,
        }),
        exitButton(),
      ],
    }),
    { onBack: closeOverlayToGame }
  );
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
  const refuel = () => {
    if (G.fuelM >= FUEL_RANGE_M - 1 || !pay(REFUEL_PRICE)) return;
    G.fuelM = FUEL_RANGE_M;
    G.limpMode = false;
    playSfx('refuel');
    saveEco();
    renderFuelMenu({ message: 'Бак заправлен полностью. Можно ехать дальше!' });
  };
  const leave = () => {
    if (G.fuelM > 0) closeOverlayToGame();
    else goLimp(opts.viaTow ? 'АЗС впереди' : 'до АЗС');
  };

  openModal(
    sheet({
      title: 'АЗС',
      kicker: opts.viaTow ? 'Эвакуатор довёз' : 'Съезд · заправка',
      icon: 'fuel-pump',
      aside: bank(),
      body: [
        opts.message ? callout(opts.message, 'ok') : '',
        stats([
          { label: 'Бак', value: `${pct}%`, tone: pct < 20 ? 'bad' : 'text' },
          { label: 'Хватит на', value: meters(G.fuelM) },
        ]),
        !canPay && !full ? callout(`Не хватает ${rubles(shortfall(REFUEL_PRICE, G.bankPoints))}`, 'err') : '',
      ],
      actions: [
        button({
          silent: true,
          variant: 'primary',
          label: full ? 'Бак полон' : `Залить полный бак — ${REFUEL_PRICE} ₽`,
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
      title: 'Бензин закончился',
      kicker: 'Мотоцикл заглох',
      icon: 'fuel-pump',
      aside: bank(),
      body: [
        note(`Заправка на АЗС — ещё ${REFUEL_PRICE} ₽`),
        towTokens > 0 ? callout(`Жетон эвакуатора: ${towTokens} · вызов бесплатно`, 'ok') : '',
        canPay ? '' : callout(`На эвакуатор не хватает ${rubles(shortfall(TOW_PRICE, G.bankPoints))}`, 'err'),
      ],
      actions: [
        button({
          id: 'fuel-tow',
          variant: 'primary',
          icon: 'truck-front',
          label: `Эвакуатор до АЗС — ${TOW_PRICE} ₽`,
          disabled: !canPay,
          onClick: () => {
            if (pay(TOW_PRICE)) towToFuelStop();
          },
        }),
        towTokens > 0
          ? button({
              icon: 'truck-front',
              label: 'Жетон эвакуатора · бесплатно',
              onClick: () => {
                if (consumeTowToken()) towToFuelStop();
              },
            })
          : '',
        button({
          label: `Отказаться · своим ходом (${LIMP_MAX_SPEED} км/ч)`,
          onClick: () => {
            track('fuelTowRefusals');
            goLimp('до АЗС');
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
      label: WEAR_LABELS[part],
      pct: wearLeftPct(part),
      action: needed
        ? button({
            variant: 'compact',
            label: `Заменить · ${rubles(price)}`,
            disabled: !canPay,
            silent: true,
            onClick: () => replacePart(part),
          })
        : 'в норме',
    });
  });

  openModal(
    sheet({
      title: 'СТО',
      kicker: `Съезд · ${bike.name}`,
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
  renderServiceMenu(`${WEAR_LABELS[part]} — как новые`);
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
      ? [tag('Стоит', 'good'), act('Снять', toggle)]
      : owned
        ? [tag('Куплено'), act('Поставить', toggle)]
        : freeTokens > 0
          ? [tag('Токен', 'good'), act('Бесплатно', buy)]
          : [tag(rubles(price), G.bankPoints >= price ? 'warm' : 'plain'), act('Купить', buy, G.bankPoints < price)];
    return actionRow({
      on: installed,
      icon: upg.icon,
      title: upg.shortName || upg.name,
      sub: upg.effectShort || upg.effectLabel,
      hint: upg.desc,
      side,
      action,
    });
  });

  openModal(
    sheet({
      title: 'Тюнинг',
      kicker: `Съезд · ${bike.name} · ${eff.maxSpeed} км/ч`,
      icon: 'tools',
      aside: bank(),
      body: [
        message ? callout(message, tone) : '',
        freeTokens > 0
          ? callout(
              `Бесплатный тюнинг из сезонного пропуска: ${freeTokens}. Следующая установка спишется токеном, а не деньгами.`,
              'ok'
            )
          : '',
        html`<ul class="ds-acts">${rows}</ul>`,
      ],
      actions: exitButton(),
    }),
    { onBack: closeOverlayToGame }
  );
}

function buyUpgrade(bike: BikeStats, upg: TuningUpgrade): void {
  const bought = purchaseUpgrade(bike, upg, () => getFreeTuningTokens() > 0 && consumeFreeTuningToken());
  if (!bought.ok) {
    renderStopTuning(`Не хватает ${rubles('missing' in bought ? bought.missing : 0)} на «${upg.shortName}»`, 'err');
    return;
  }
  playSfx('purchase');
  syncVehicleAndCameraVisibility(true);
  renderStopTuning(
    bought.free ? `«${upg.shortName}» установлено бесплатно по пропуску!` : `«${upg.shortName}» куплено и установлено!`
  );
}

function switchUpgrade(bike: BikeStats, upg: TuningUpgrade): void {
  const toggled = toggleUpgrade(bike, upg);
  if (!toggled.ok) return;
  playSfx('purchase');
  syncVehicleAndCameraVisibility(true);
  renderStopTuning(
    toggled.installed ? `Деталь «${upg.shortName}» установлена` : `Деталь «${upg.shortName}» снята (остаётся в гараже)`
  );
}

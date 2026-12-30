/* =========================================================================
 * UI: ГАРАЖ
 * -------------------------------------------------------------------------
 * Простая модель гаража: bike-превью, верстак, открытые ворота и верхний
 * LED-свет. Три вкладки: ремонт, тюнинг, кастомизация. Покупка улучшений
 * происходит на остановке тюнинга, установка — только здесь.
 * ========================================================================= */
import { actionRow, button, type Html, html, tabs, tag } from '@bajajgo/design';
import { playSfx } from '../audio/sfx.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import {
  canInstallUpgrade,
  getBikeEffectiveStats,
  getUpgradeInstalledCount,
  getUpgradePurchased,
  installUpgrade,
  selectedBike,
} from '../catalog.js';
import { tuningCatalog } from '../catalogData.js';
import { getDailyQuestsState, reportDailyQuestAction } from '../dailyQuests.js';
import { WEAR_ICONS, WEAR_LABELS, WEAR_PARTS, type WearPart } from '../economy/catalog.js';
import { rubles } from '../engine/economy/money.js';
import {
  applyLootToUpgrade,
  canSelfRepair,
  canStoRepair,
  getBestStashLootForUpgrade,
  getLootCount,
  getLootTotal,
  getRepairParts,
  repairOperationParts,
  selfRepair,
  stoRepair,
  stoRepairPrice,
  technicalConditionPct,
  wearLeftPct,
} from '../economy/store.js';
import { t } from '../i18n/index.js';
import { bikeName } from '../i18n/world.js';
import { openShopPreview, setPreviewBike } from '../shopPreview.js';
import { G } from '../state.js';
import { renderBikeCustomization } from './customizeBike.js';
import { stashBody } from './garageStash.js';
import { renderQuests } from './quests.js';
import { registerScreenRedraw, showPage } from './screen.js';

type GarageTab = 'repair' | 'tuning' | 'stash' | 'customize';

let activeTab: GarageTab = 'repair';
let message = '';

const tabItems = (): [GarageTab, string][] => {
  const lootTotal = getLootTotal();
  return [
    ['repair', t('garageRepair')],
    ['tuning', t('garageTuning')],
    ['stash', lootTotal > 0 ? t('garageStashCount', { n: lootTotal }) : t('garageStash')],
    ['customize', t('garageCustomize')],
  ];
};

/** Техническое состояние и запас запчастей — в шапке вкладки ремонта. */
function repairBody(redraw: () => void): Html {
  const condition = technicalConditionPct();
  const stoPrice = stoRepairPrice();
  const rows = WEAR_PARTS.map((part: WearPart) => {
    const cost = repairOperationParts(part);
    const can = canSelfRepair(part);
    return actionRow({
      on: false,
      icon: WEAR_ICONS[part],
      title: t(WEAR_LABELS[part]),
      sub: t('garagePartCost', { n: cost }),
      hint: t('garageSelfLimit'),
      side: tag(t('garageWear', { n: Math.round(wearLeftPct(part)) }), wearLeftPct(part) < 50 ? 'warn' : 'plain'),
      action: button({
        variant: 'compact',
        label: t('garageRepairDo'),
        disabled: !can,
        silent: true,
        onClick: () => {
          if (!selfRepair(part)) return;
          playSfx('repair');
          message = t('garageRepairDone', { part: t(WEAR_LABELS[part]) });
          redraw();
        },
      }),
    });
  });

  return html`<div class="garage-section">
    <p class="garage-condition">${t('garageCondition', { n: condition })}</p>
    ${message ? html`<p class="garage-msg">${message}</p>` : ''}
    <div class="garage-sto">
      <div>
        <b>${t('garageStoRepair')}</b>
        <small>${t('garageStoDesc')}</small>
      </div>
      ${button({
        variant: 'compact',
        icon: 'wrench',
        label: `${t('garageStoDo')} · ${rubles(stoPrice)}`,
        disabled: !canStoRepair(),
        silent: true,
        onClick: () => {
          if (!stoRepair()) return;
          playSfx('repair');
          syncVehicleAndCameraVisibility(true);
          message = t('garageStoDone');
          redraw();
        },
      })}
    </div>
    <p class="garage-note">${t('garageSelfLimit')}</p>
    <ul class="ds-acts">${rows}</ul>
  </div>`;
}

/** Счётчики покупок, вложение найденных запчастей и установка улучшений. */
function tuningBody(bikeId: string, redraw: () => void): Html {
  const bike = selectedBike();
  const rows = tuningCatalog.map((upg) => {
    const purchased = getUpgradePurchased(bikeId, upg.id);
    const installed = getUpgradeInstalledCount(bikeId, upg.id);
    const ready = canInstallUpgrade(bikeId, upg);
    const stashLoot = !ready ? getBestStashLootForUpgrade(bikeId, upg.id) : null;
    const hint = stashLoot
      ? `${t(upg.desc)} · ${t('garageTuningStashHint', { item: t(stashLoot.nameKey), n: getLootCount(stashLoot.id) })}`
      : t(upg.desc);
    const action = ready
      ? button({
          variant: 'compact',
          label: t('stopInstall'),
          silent: true,
          onClick: () => {
            if (!installUpgrade(bike, upg).ok) return;
            reportDailyQuestAction('installUpgrade');
            playSfx('repair');
            syncVehicleAndCameraVisibility(true);
            setPreviewBike(bikeId);
            openShopPreview(bikeId);
            message = t('stopPartInstalled', { name: t(upg.name) });
            redraw();
          },
        })
      : stashLoot
        ? button({
            variant: 'compact',
            label: t('garageApplyLoot', { n: stashLoot.tuningProgress }),
            silent: true,
            onClick: () => {
              const added = applyLootToUpgrade(bike, upg, stashLoot.id);
              if (!added) return;
              playSfx('purchase');
              message = t('garageLootApplied', { item: t(stashLoot.nameKey), upg: t(upg.name), n: added });
              redraw();
            },
          })
        : button({
            variant: 'compact',
            label: t('stopInstall'),
            disabled: true,
            silent: true,
            onClick: () => {},
          });
    return actionRow({
      on: installed > 0,
      icon: upg.icon,
      title: t(upg.name),
      sub: t('garageBuyCounter', { a: purchased, b: upg.neededCount }),
      hint,
      side: installed > 0 ? tag(t('garageInstalledCount', { n: installed }), 'good') : tag(t('garageBuyNote')),
      action,
    });
  });

  return html`<div class="garage-section">
    ${message ? html`<p class="garage-msg">${message}</p>` : ''}
    <p class="garage-note">${t('garageTuningNote')}</p>
    <ul class="ds-acts">${rows}</ul>
  </div>`;
}

export function renderGarage(onBack: () => void, tab: GarageTab = activeTab): void {
  activeTab = tab;
  const bike = selectedBike();
  const eff = getBikeEffectiveStats(bike.id);
  setPreviewBike(bike.id);
  const redraw = () => renderGarage(onBack, activeTab);
  const leave = () => {
    message = '';
    onBack();
  };

  if (tab === 'customize') {
    renderBikeCustomization(
      () => {
        activeTab = 'repair';
        renderGarage(onBack, 'repair');
      },
      bike.id,
      undefined,
      {
        title: t('garageCustomize'),
        crumb: t('garageTitle'),
      }
    );
    return;
  }

  registerScreenRedraw(redraw);

  const bodies: Record<Exclude<GarageTab, 'customize'>, Html> = {
    repair: repairBody(redraw),
    tuning: tuningBody(bike.id, redraw),
    stash: stashBody({
      message,
      setMessage: (msg) => {
        message = msg;
      },
      openTuning: () => {
        activeTab = 'tuning';
        message = '';
        redraw();
      },
      redraw,
    }),
  };

  showPage('garage', {
    title: t('garageTitle'),
    onBack: leave,
    pad: false,
    className: 'garage-page',
    aside: html`<button
        type="button"
        class="ds-chip"
        @click=${() => renderQuests(() => renderGarage(onBack))}
      >
        <span>${t('garageQuests')}</span>
        <b>${getDailyQuestsState().quests.filter((q) => q.completed).length}/3 · ${t('questsStreak')} ${getDailyQuestsState().streak}</b>
      </button>
      <span class="ds-chip"><span>${t('garageParts')}</span><b>${getRepairParts()}</b></span>
      <span class="ds-chip"><b>${rubles(G.bankPoints)}</b></span>`,
    body: html`<div class="garage-grid">
      <div class="garage-stage">
        <div id="shop-preview" role="img" aria-label=${t('shopPreviewAria', { name: bikeName(bike) })}></div>
        <p class="garage-stage-note">${bikeName(bike)} · ${eff.maxSpeed} ${t('hudSpeedUnit')}</p>
      </div>
      <div class="garage-panel">
        ${tabs(tabItems(), activeTab, { ...bodies, customize: html`` }, (id) => {
          activeTab = id;
          message = '';
          if (id === 'customize') renderGarage(onBack, 'customize');
          else redraw();
        })}
      </div>
    </div>`,
  });

  openShopPreview(bike.id);
}

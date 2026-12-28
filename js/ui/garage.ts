/* =========================================================================
 * UI: ГАРАЖ
 * -------------------------------------------------------------------------
 * Простая модель гаража: bike-превью, верстак, открытые ворота и верхний
 * LED-свет. Три вкладки: ремонт, тюнинг, кастомизация. Покупка улучшений
 * происходит на остановке тюнинга, установка — только здесь.
 * ========================================================================= */
import { actionRow, button, type Html, html, icon, tabs, tag } from '@bajajgo/design';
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
import { WEAR_ICONS, WEAR_LABELS, WEAR_PARTS, type WearPart } from '../economy/catalog.js';
import { rubles } from '../engine/economy/money.js';
import {
  canSelfRepair,
  canStoRepair,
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
import { renderBikeCustomization } from './customizeBike.js';
import { showPage } from './screen.js';

type GarageTab = 'repair' | 'tuning' | 'customize';

let activeTab: GarageTab = 'repair';
let message = '';

const tabItems = (): [GarageTab, string][] => [
  ['repair', t('garageRepair')],
  ['tuning', t('garageTuning')],
  ['customize', t('garageCustomize')],
];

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

/** Счётчики покупок и установка улучшений. */
function tuningBody(bikeId: string, redraw: () => void): Html {
  const rows = tuningCatalog.map((upg) => {
    const purchased = getUpgradePurchased(bikeId, upg.id);
    const installed = getUpgradeInstalledCount(bikeId, upg.id);
    const ready = canInstallUpgrade(bikeId, upg);
    return actionRow({
      on: installed > 0,
      icon: upg.icon,
      title: t(upg.name),
      sub: t('garageBuyCounter', { a: purchased, b: upg.neededCount }),
      hint: t(upg.desc),
      side: installed > 0 ? tag(t('garageInstalledCount', { n: installed }), 'good') : tag(t('garageBuyNote')),
      action: button({
        variant: 'compact',
        label: t('stopInstall'),
        disabled: !ready,
        silent: true,
        onClick: () => {
          if (!installUpgrade(selectedBike(), upg).ok) return;
          playSfx('repair');
          syncVehicleAndCameraVisibility(true);
          setPreviewBike(bikeId);
          openShopPreview(bikeId);
          message = t('stopPartInstalled', { name: t(upg.name) });
          redraw();
        },
      }),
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

  const bodies: Record<Exclude<GarageTab, 'customize'>, Html> = {
    repair: repairBody(redraw),
    tuning: tuningBody(bike.id, redraw),
  };

  showPage('garage', {
    title: t('garageTitle'),
    onBack,
    pad: false,
    className: 'garage-page',
    aside: html`<span class="ds-chip"><span>${t('garageParts')}</span><b>${getRepairParts()}</b></span>`,
    body: html`<div class="garage-grid">
      <div class="garage-stage">
        <div class="garage-door" aria-hidden="true"></div>
        <div class="garage-led" aria-hidden="true"></div>
        <div class="garage-bench" aria-hidden="true">${icon('tools')}</div>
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

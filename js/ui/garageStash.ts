/* =========================================================================
 * UI: ГАРАЖ — ВКЛАДКА «СКЛАД» (ХЛАМ И ЗАПЧАСТИ ПО СЕМЕЙСТВАМ)
 * -------------------------------------------------------------------------
 * Показывает собранный на трассе лут в трёх группах: подходит текущему байку,
 * детали для других линеек и дорожный хлам. Позволяет вложить деталь в тюнинг,
 * разобрать на универсальные ремдетали или продать за рубли.
 * ========================================================================= */
import { button, type Html, html, icon, tag } from '@bajajgo/design';
import { playSfx } from '../audio/sfx.js';
import { canInstallUpgrade, getUpgradePurchased, selectedBike } from '../catalog.js';
import { tuningCatalog } from '../catalogData.js';
import { rubles } from '../engine/economy/money.js';
import { BIKE_FAMILY_META, bikeFamily, LOOT_CATALOG, type LootItemDef } from '../engine/world/loot.js';
import {
  applyLootToUpgrade,
  dismantleAllScrap,
  dismantleLootItem,
  getLootCount,
  getLootTotal,
  sellAllScrap,
  sellLootItem,
} from '../economy/store.js';
import { t } from '../i18n/index.js';

export interface StashTabCtx {
  message: string;
  setMessage: (msg: string) => void;
  openTuning: () => void;
  redraw: () => void;
}

interface StashEntry {
  item: LootItemDef;
  count: number;
}

function tierTag(item: LootItemDef): Html {
  if (item.tier === 'rare') {
    const fam = item.family ? BIKE_FAMILY_META[item.family].label : '';
    return tag(`${t('lootTierRare')} · ${fam}`, 'good');
  }
  if (item.tier === 'family' && item.family) {
    return tag(BIKE_FAMILY_META[item.family].label, 'plain');
  }
  return tag(t('lootTierScrap'), 'plain');
}

function itemSubtitle(item: LootItemDef): string {
  if (item.tier === 'rare' && item.upgradeId) {
    const upg = tuningCatalog.find((u) => u.id === item.upgradeId);
    const upgName = upg ? t(upg.name) : item.upgradeId;
    return t('garageStashRareDesc', { upg: upgName, n: item.tuningProgress });
  }
  if (item.tier === 'family' && item.family) {
    return t('garageStashFamilyDesc', { family: BIKE_FAMILY_META[item.family].label, n: item.tuningProgress });
  }
  return t('garageStashScrapDesc', { parts: item.repairParts, price: rubles(item.sellPrice) });
}

function renderEntry(entry: StashEntry, matchesBike: boolean, ctx: StashTabCtx): Html {
  const { item, count } = entry;
  const bike = selectedBike();
  const rareUpg = item.upgradeId ? tuningCatalog.find((u) => u.id === item.upgradeId) : undefined;
  const canDirectApply =
    matchesBike &&
    item.tier === 'rare' &&
    rareUpg != null &&
    getUpgradePurchased(bike.id, rareUpg.id) < rareUpg.neededCount;
  const canOpenTuning =
    matchesBike && (item.tier === 'family' || (rareUpg != null && canInstallUpgrade(bike.id, rareUpg)));

  const primaryAction: Html =
    canDirectApply && rareUpg
      ? button({
          variant: 'compact',
          label: t('garageApplyLoot', { n: item.tuningProgress }),
          silent: true,
          onClick: () => {
            const added = applyLootToUpgrade(bike, rareUpg, item.id);
            if (!added) return;
            playSfx('purchase');
            ctx.setMessage(t('garageLootApplied', { item: t(item.nameKey), upg: t(rareUpg.name), n: added }));
            ctx.redraw();
          },
        })
      : canOpenTuning
        ? button({
            variant: 'compact',
            label: t('garageStashToTuning'),
            silent: true,
            onClick: () => ctx.openTuning(),
          })
        : html``;

  return html`<li class="stash-card ${item.tier === 'rare' ? 'is-rare' : ''}">
    <div class="stash-head">
      <div class="stash-title">
        <span class="stash-ico">${icon(item.icon)}</span>
        <div>
          <b>${t(item.nameKey)} <span class="stash-qty">×${count}</span></b>
          <small>${itemSubtitle(item)}</small>
        </div>
      </div>
      ${tierTag(item)}
    </div>
    <div class="stash-actions">
      ${primaryAction}
      ${button({
        variant: 'compact',
        icon: 'wrench',
        label: t('garageStashDismantle', { n: item.repairParts }),
        silent: true,
        onClick: () => {
          const parts = dismantleLootItem(item.id);
          if (!parts) return;
          playSfx('repair');
          ctx.setMessage(t('garageStashDismantled', { item: t(item.nameKey), n: parts }));
          ctx.redraw();
        },
      })}
      ${button({
        variant: 'compact',
        label: t('garageStashSell', { price: rubles(item.sellPrice) }),
        silent: true,
        onClick: () => {
          const earned = sellLootItem(item.id);
          if (!earned) return;
          playSfx('purchase', { rate: 1.1 });
          ctx.setMessage(t('garageStashSold', { item: t(item.nameKey), price: rubles(earned) }));
          ctx.redraw();
        },
      })}
    </div>
  </li>`;
}

function renderGroup(title: string, entries: StashEntry[], matchesBike: boolean, ctx: StashTabCtx): Html {
  if (!entries.length) return html``;
  return html`<div class="stash-group">
    <h4 class="stash-group-title">${title}</h4>
    <ul class="stash-list">
      ${entries.map((entry) => renderEntry(entry, matchesBike, ctx))}
    </ul>
  </div>`;
}

export function stashBody(ctx: StashTabCtx): Html {
  const total = getLootTotal();
  if (total === 0) {
    return html`<div class="garage-section">
      ${ctx.message ? html`<p class="garage-msg">${ctx.message}</p>` : ''}
      <p class="garage-note">${t('garageStashEmpty')}</p>
    </div>`;
  }

  const curFamily = bikeFamily(selectedBike().id);
  const forBike: StashEntry[] = [];
  const otherBikes: StashEntry[] = [];
  const scrap: StashEntry[] = [];
  let scrapCount = 0;
  let scrapParts = 0;
  let scrapRubles = 0;

  for (const item of LOOT_CATALOG) {
    const count = getLootCount(item.id);
    if (count <= 0) continue;
    const entry = { item, count };
    if (item.tier === 'scrap') {
      scrap.push(entry);
      scrapCount += count;
      scrapParts += count * item.repairParts;
      scrapRubles += count * item.sellPrice;
    } else if (curFamily && item.family === curFamily) {
      forBike.push(entry);
    } else {
      otherBikes.push(entry);
    }
  }

  // Редкие детали показываем первыми внутри каждой группы.
  const byRarity = (a: StashEntry, b: StashEntry) =>
    (a.item.tier === 'rare' ? 0 : 1) - (b.item.tier === 'rare' ? 0 : 1);
  forBike.sort(byRarity);
  otherBikes.sort(byRarity);

  const curFamilyLabel = curFamily ? BIKE_FAMILY_META[curFamily].label : '';

  return html`<div class="garage-section">
    ${ctx.message ? html`<p class="garage-msg">${ctx.message}</p>` : ''}
    ${
      scrapCount > 0
        ? html`<div class="stash-bulk">
          <div class="stash-bulk-info">
            <b>${t('garageStashScrapAll', { n: scrapCount })}</b>
            <small>${t('garageStashBulkHint')}</small>
          </div>
          <div class="stash-bulk-btns">
            ${button({
              variant: 'compact',
              icon: 'wrench',
              label: t('garageStashDismantleAll', { n: scrapParts }),
              silent: true,
              onClick: () => {
                const res = dismantleAllScrap();
                if (!res.items) return;
                playSfx('repair');
                ctx.setMessage(t('garageStashDismantledAll', { items: res.items, parts: res.parts }));
                ctx.redraw();
              },
            })}
            ${button({
              variant: 'compact',
              label: t('garageStashSellAll', { price: rubles(scrapRubles) }),
              silent: true,
              onClick: () => {
                const res = sellAllScrap();
                if (!res.items) return;
                playSfx('purchase', { rate: 1.1 });
                ctx.setMessage(t('garageStashSoldAll', { items: res.items, price: rubles(res.rubles) }));
                ctx.redraw();
              },
            })}
          </div>
        </div>`
        : ''
    }
    ${renderGroup(t('garageStashForBike', { family: curFamilyLabel }), forBike, true, ctx)}
    ${renderGroup(t('garageStashOtherBikes'), otherBikes, false, ctx)}
    ${renderGroup(t('garageStashScrap'), scrap, false, ctx)}
  </div>`;
}

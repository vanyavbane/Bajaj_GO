/* =========================================================================
 * UI: ГАРАЖ — ВКЛАДКА «СКЛАД» — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Показывает собранный на трассе лут в трёх группах: подходит текущему байку,
 * детали для других линеек и дорожный хлам.
 * ========================================================================= */
import { Cog, Package, Sparkles, Wrench } from 'lucide-react';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { cn } from '@/ui/lib/cn.js';
import { playSfx } from '../audio/sfx.js';
import { canInstallUpgrade, getUpgradePurchased, hasUpgradeInstalled, selectedBike } from '../catalog.js';
import { tuningCatalog } from '../catalogData.js';
import {
  applyLootToUpgrade,
  dismantleAllScrap,
  dismantleLootItem,
  getLootCount,
  getLootTotal,
  sellAllScrap,
  sellLootItem,
} from '../economy/store.js';
import { rubles } from '../engine/economy/money.js';
import { BIKE_FAMILY_META, bikeFamily, LOOT_CATALOG, type LootItemDef } from '../engine/world/loot.js';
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

function TierBadge({ item }: { item: LootItemDef }) {
  if (item.tier === 'rare') {
    const fam = item.family ? BIKE_FAMILY_META[item.family].label : '';
    return (
      <Badge variant="good">
        {t('lootTierRare')} · {fam}
      </Badge>
    );
  }
  if (item.tier === 'family' && item.family) {
    return <Badge variant="default">{BIKE_FAMILY_META[item.family].label}</Badge>;
  }
  return <Badge variant="default">{t('lootTierScrap')}</Badge>;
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

function StashIcon({ tier }: { tier: LootItemDef['tier'] }) {
  if (tier === 'rare') return <Sparkles className="size-4 text-ok" />;
  if (tier === 'family') return <Cog className="size-4 text-foreground" />;
  return <Package className="size-4 text-muted-foreground" />;
}

function StashEntryCard({ entry, matchesBike, ctx }: { entry: StashEntry; matchesBike: boolean; ctx: StashTabCtx }) {
  const { item, count } = entry;
  const bike = selectedBike();
  const rareUpg = item.upgradeId ? tuningCatalog.find((u) => u.id === item.upgradeId) : undefined;
  const rareInstalled = rareUpg != null && hasUpgradeInstalled(bike.id, rareUpg.id);
  const canDirectApply =
    matchesBike &&
    item.tier === 'rare' &&
    rareUpg != null &&
    !rareInstalled &&
    getUpgradePurchased(bike.id, rareUpg.id) < rareUpg.neededCount;
  const hasOpenUpgrade = tuningCatalog.some((u) => !hasUpgradeInstalled(bike.id, u.id));
  const canOpenTuning =
    matchesBike &&
    ((item.tier === 'family' && hasOpenUpgrade) || (rareUpg != null && canInstallUpgrade(bike.id, rareUpg)));

  return (
    <Card className={cn('flex flex-col gap-3 p-3.5', item.tier === 'rare' && 'border-ok/40 bg-ok/5')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-secondary">
            <StashIcon tier={item.tier} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span className="text-sm font-semibold text-foreground">{t(item.nameKey)}</span>
              <span className="font-mono text-xs text-muted-foreground">×{count}</span>
            </div>
            <p className="m-0 text-xs text-muted-foreground">{itemSubtitle(item)}</p>
          </div>
        </div>
        <TierBadge item={item} />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {canDirectApply && rareUpg ? (
          <Button
            size="sm"
            variant="default"
            data-silent="1"
            onClick={() => {
              const added = applyLootToUpgrade(bike, rareUpg, item.id);
              if (!added) return;
              playSfx('purchase');
              ctx.setMessage(t('garageLootApplied', { item: t(item.nameKey), upg: t(rareUpg.name), n: added }));
              ctx.redraw();
            }}
          >
            {t('garageApplyLoot', { n: item.tuningProgress })}
          </Button>
        ) : canOpenTuning ? (
          <Button size="sm" variant="default" data-silent="1" onClick={() => ctx.openTuning()}>
            {t('garageStashToTuning')}
          </Button>
        ) : null}

        <Button
          size="sm"
          variant="outline"
          data-silent="1"
          onClick={() => {
            const parts = dismantleLootItem(item.id);
            if (!parts) return;
            playSfx('repair');
            ctx.setMessage(t('garageStashDismantled', { item: t(item.nameKey), n: parts }));
            ctx.redraw();
          }}
        >
          <Wrench />
          <span>{t('garageStashDismantle', { n: item.repairParts })}</span>
        </Button>

        <Button
          size="sm"
          variant="secondary"
          data-silent="1"
          onClick={() => {
            const earned = sellLootItem(item.id);
            if (!earned) return;
            playSfx('purchase', { rate: 1.1 });
            ctx.setMessage(t('garageStashSold', { item: t(item.nameKey), price: rubles(earned) }));
            ctx.redraw();
          }}
        >
          {t('garageStashSell', { price: rubles(item.sellPrice) })}
        </Button>
      </div>
    </Card>
  );
}

function StashGroup({
  title,
  entries,
  matchesBike,
  ctx,
}: {
  title: string;
  entries: StashEntry[];
  matchesBike: boolean;
  ctx: StashTabCtx;
}) {
  if (!entries.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h4 className="m-0 text-xs font-semibold text-muted-foreground">{title}</h4>
      <div className="flex flex-col gap-2">
        {entries.map((entry) => (
          <StashEntryCard key={entry.item.id} entry={entry} matchesBike={matchesBike} ctx={ctx} />
        ))}
      </div>
    </section>
  );
}

export function StashTabView({ ctx }: { ctx: StashTabCtx }) {
  const total = getLootTotal();
  if (total === 0) {
    return (
      <div className="flex flex-col gap-3">
        {ctx.message ? (
          <p className="m-0 rounded-xl border border-ok/40 bg-ok/10 px-3.5 py-2.5 text-xs font-medium text-foreground">
            {ctx.message}
          </p>
        ) : null}
        <p className="m-0 rounded-xl border border-border bg-muted/70 px-4 py-3 text-xs text-muted-foreground">
          {t('garageStashEmpty')}
        </p>
      </div>
    );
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

  const byRarity = (a: StashEntry, b: StashEntry) =>
    (a.item.tier === 'rare' ? 0 : 1) - (b.item.tier === 'rare' ? 0 : 1);
  forBike.sort(byRarity);
  otherBikes.sort(byRarity);

  const curFamilyLabel = curFamily ? BIKE_FAMILY_META[curFamily].label : '';

  return (
    <div className="flex flex-col gap-4">
      {ctx.message ? (
        <p className="m-0 rounded-xl border border-ok/40 bg-ok/10 px-3.5 py-2.5 text-xs font-medium text-foreground">
          {ctx.message}
        </p>
      ) : null}

      {scrapCount > 0 ? (
        <Card className="flex flex-col gap-3 p-3.5">
          <div>
            <div className="text-sm font-semibold text-foreground">{t('garageStashScrapAll', { n: scrapCount })}</div>
            <p className="m-0 text-xs text-muted-foreground">{t('garageStashBulkHint')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              data-silent="1"
              onClick={() => {
                const res = dismantleAllScrap();
                if (!res.items) return;
                playSfx('repair');
                ctx.setMessage(t('garageStashDismantledAll', { items: res.items, parts: res.parts }));
                ctx.redraw();
              }}
            >
              <Wrench />
              <span>{t('garageStashDismantleAll', { n: scrapParts })}</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              data-silent="1"
              onClick={() => {
                const res = sellAllScrap();
                if (!res.items) return;
                playSfx('purchase', { rate: 1.1 });
                ctx.setMessage(t('garageStashSoldAll', { items: res.items, price: rubles(res.rubles) }));
                ctx.redraw();
              }}
            >
              {t('garageStashSellAll', { price: rubles(scrapRubles) })}
            </Button>
          </div>
        </Card>
      ) : null}

      <StashGroup title={t('garageStashForBike', { family: curFamilyLabel })} entries={forBike} matchesBike ctx={ctx} />
      <StashGroup title={t('garageStashOtherBikes')} entries={otherBikes} matchesBike={false} ctx={ctx} />
      <StashGroup title={t('garageStashScrap')} entries={scrap} matchesBike={false} ctx={ctx} />
    </div>
  );
}

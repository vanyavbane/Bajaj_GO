/* =========================================================================
 * UI: ГАРАЖ — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * 3D-превью мотоцикла (#shop-preview) и вкладки ремонта, тюнинга, склада и
 * кастомизации.
 * ========================================================================= */
import { CalendarCheck, CircleDot, Droplet, Filter, Wrench, Zap } from 'lucide-react';
import { StatChip } from '@/ui/components/StatChip.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/components/ui/tabs.js';
import { cn } from '@/ui/lib/cn.js';
import { playSfx } from '../audio/sfx.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import {
  canInstallUpgrade,
  getBikeEffectiveStats,
  getUpgradePurchased,
  hasUpgradeInstalled,
  installUpgrade,
  selectedBike,
} from '../catalog.js';
import { tuningCatalog } from '../catalogData.js';
import { getDailyQuestsState, reportDailyQuestAction } from '../dailyQuests.js';
import { WEAR_LABELS, WEAR_PARTS, type WearPart } from '../economy/catalog.js';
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
import { rubles } from '../engine/economy/money.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { t } from '../i18n/index.js';
import { bikeName } from '../i18n/world.js';
import { openShopPreview, setPreviewBike } from '../shopPreview.js';
import { G } from '../state.js';
import { renderBikeCustomization } from './customizeBike.js';
import { StashTabView } from './garageStash.js';
import { renderQuests } from './quests.js';
import { registerScreenRedraw, showReactPage } from './screen.js';
import { GarageBikeDetailsCard, GarageBikesList, garageBikeAction, resolveGaragePreviewBike } from './shop.js';

type GarageTab = 'bikes' | 'repair' | 'tuning' | 'stash' | 'customize';

let activeTab: GarageTab = 'bikes';
let message = '';

function WearIcon({ part }: { part: WearPart }) {
  if (part === 'oil') return <Droplet className="size-4 text-muted-foreground" />;
  if (part === 'plugs') return <Zap className="size-4 text-muted-foreground" />;
  if (part === 'filter') return <Filter className="size-4 text-muted-foreground" />;
  return <CircleDot className="size-4 text-muted-foreground" />;
}

function RepairTabView({ redraw }: { redraw: () => void }) {
  const condition = technicalConditionPct();
  const stoPrice = stoRepairPrice();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-foreground">{t('garageCondition', { n: condition })}</span>
      </div>
      {message ? (
        <p className="m-0 rounded-xl border border-ok/40 bg-ok/10 px-3.5 py-2.5 text-xs font-medium text-foreground">
          {message}
        </p>
      ) : null}

      <Card className="flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-foreground">{t('garageStoRepair')}</div>
          <p className="m-0 text-xs text-muted-foreground">{t('garageStoDesc')}</p>
        </div>
        <Button
          size="sm"
          variant="default"
          disabled={!canStoRepair()}
          data-silent="1"
          onClick={() => {
            if (!stoRepair()) return;
            playSfx('repair');
            syncVehicleAndCameraVisibility(true);
            message = t('garageStoDone');
            redraw();
          }}
        >
          <Wrench />
          <span>
            {t('garageStoDo')} · {rubles(stoPrice)}
          </span>
        </Button>
      </Card>

      <p className="m-0 text-xs text-muted-foreground">{t('garageSelfLimit')}</p>

      <div className="flex flex-col gap-2">
        {WEAR_PARTS.map((part) => {
          const cost = repairOperationParts(part);
          const can = canSelfRepair(part);
          const pct = Math.round(wearLeftPct(part));
          return (
            <Card key={part} className="flex flex-wrap items-center justify-between gap-3 p-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-secondary">
                  <WearIcon part={part} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-foreground">{t(WEAR_LABELS[part])}</div>
                  <div className="text-xs text-muted-foreground">{t('garagePartCost', { n: cost })}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={pct < 50 ? 'warn' : 'default'}>{t('garageWear', { n: pct })}</Badge>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!can}
                  data-silent="1"
                  onClick={() => {
                    if (!selfRepair(part)) return;
                    playSfx('repair');
                    message = t('garageRepairDone', { part: t(WEAR_LABELS[part]) });
                    redraw();
                  }}
                >
                  {t('garageRepairDo')}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function TuningTabView({ bikeId, redraw }: { bikeId: string; redraw: () => void }) {
  const bike = selectedBike();

  return (
    <div className="flex flex-col gap-3">
      {message ? (
        <p className="m-0 rounded-xl border border-ok/40 bg-ok/10 px-3.5 py-2.5 text-xs font-medium text-foreground">
          {message}
        </p>
      ) : null}
      <p className="m-0 rounded-xl border border-border bg-muted/70 px-3.5 py-2.5 text-xs text-muted-foreground">
        {t('garageTuningNote')}
      </p>

      <div className="flex flex-col gap-2">
        {tuningCatalog.map((upg) => {
          const purchased = getUpgradePurchased(bikeId, upg.id);
          const installed = hasUpgradeInstalled(bikeId, upg.id);
          const ready = canInstallUpgrade(bikeId, upg);
          const stashLoot = !installed && !ready ? getBestStashLootForUpgrade(bikeId, upg.id) : null;
          const hint = stashLoot
            ? `${t(upg.desc)} · ${t('garageTuningStashHint', { item: t(stashLoot.nameKey), n: getLootCount(stashLoot.id) })}`
            : t(upg.desc);

          return (
            <Card key={upg.id} className={cn('flex flex-col gap-2.5 p-3.5', installed && 'border-ok/35')}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-foreground">{t(upg.name)}</div>
                  {!installed ? (
                    <div className="text-xs text-muted-foreground">
                      {t('garageBuyCounter', { a: purchased, b: upg.neededCount })}
                    </div>
                  ) : null}
                </div>
                <Badge variant={installed || ready ? 'good' : 'default'}>
                  {installed ? t('stopInstalled') : ready ? t('garageInstallReady') : t('garageBuyNote')}
                </Badge>
              </div>
              <p className="m-0 text-xs leading-relaxed text-muted-foreground">{hint}</p>
              <div>
                {installed ? (
                  <Button size="sm" variant="secondary" disabled>
                    {t('stopInstalled')}
                  </Button>
                ) : ready ? (
                  <Button
                    size="sm"
                    variant="default"
                    data-silent="1"
                    onClick={() => {
                      if (!installUpgrade(bike, upg).ok) return;
                      reportDailyQuestAction('installUpgrade');
                      playSfx('repair');
                      syncVehicleAndCameraVisibility(true);
                      setPreviewBike(bikeId);
                      openShopPreview(bikeId);
                      message = t('stopPartInstalled', { name: t(upg.name) });
                      redraw();
                    }}
                  >
                    {t('stopInstall')}
                  </Button>
                ) : stashLoot ? (
                  <Button
                    size="sm"
                    variant="outline"
                    data-silent="1"
                    onClick={() => {
                      const added = applyLootToUpgrade(bike, upg, stashLoot.id);
                      if (!added) return;
                      playSfx('purchase');
                      message = t('garageLootApplied', { item: t(stashLoot.nameKey), upg: t(upg.name), n: added });
                      redraw();
                    }}
                  >
                    {t('garageApplyLoot', { n: stashLoot.tuningProgress })}
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" disabled>
                    {t('stopInstall')}
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export function renderGarage(onBack: () => void, tab: GarageTab = activeTab): void {
  const bike = selectedBike();
  const isWalker = isWalkerBike(bike);
  activeTab = isWalker && tab !== 'bikes' && tab !== 'stash' ? 'bikes' : tab;
  const eff = getBikeEffectiveStats(bike.id);
  const redraw = () => renderGarage(onBack, activeTab);
  const leave = () => {
    message = '';
    onBack();
  };

  if (!isWalker && activeTab === 'customize') {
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

  const previewInfo = activeTab === 'bikes' ? resolveGaragePreviewBike() : null;
  const stageBike = previewInfo ? previewInfo.bike : bike;
  const stageEff = previewInfo ? getBikeEffectiveStats(stageBike.id) : eff;
  setPreviewBike(stageBike.id);
  const footer = previewInfo ? garageBikeAction(previewInfo.bike, previewInfo.reason, redraw) : null;

  const quests = getDailyQuestsState();
  const questsDone = quests.quests.filter((q) => q.completed).length;
  const lootTotal = getLootTotal();

  showReactPage('garage', {
    title: t('shopTitle'),
    onBack: leave,
    pad: false,
    note: footer?.status ?? undefined,
    actions: footer?.action ?? undefined,
    aside: (
      <>
        <Button
          variant="outline"
          size="sm"
          data-morph="garage-quests"
          className="hidden h-auto rounded-lg px-3 py-1.5 sm:inline-flex"
          onClick={() => renderQuests(() => renderGarage(onBack))}
        >
          <CalendarCheck className="size-3.5 text-muted-foreground" />
          <span>
            {t('garageQuests')} · {questsDone}/3
          </span>
        </Button>
        <StatChip label={t('garageParts')} value={String(getRepairParts())} />
        <StatChip label={t('balance')} value={rubles(G.bankPoints)} />
      </>
    ),
    body: (
      <div className="garage-grid grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden p-4 sm:p-6 md:grid-cols-[minmax(340px,440px)_1fr]">
        <Card data-morph="garage-panel" className="garage-panel flex min-h-0 flex-col overflow-hidden p-0">
          <Tabs
            value={activeTab}
            onValueChange={(next) => {
              activeTab = next as GarageTab;
              message = '';
              if (activeTab === 'customize') renderGarage(onBack, 'customize');
              else redraw();
            }}
            className="flex min-h-0 flex-1 flex-col"
          >
            <TabsList>
              <TabsTrigger value="bikes">{t('shopBikesAria')}</TabsTrigger>
              {!isWalker ? <TabsTrigger value="repair">{t('garageRepair')}</TabsTrigger> : null}
              {!isWalker ? <TabsTrigger value="tuning">{t('garageTuning')}</TabsTrigger> : null}
              <TabsTrigger value="stash">
                {lootTotal > 0 ? t('garageStashCount', { n: lootTotal }) : t('garageStash')}
              </TabsTrigger>
              {!isWalker ? <TabsTrigger value="customize">{t('garageCustomize')}</TabsTrigger> : null}
            </TabsList>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <TabsContent value="bikes">
                {previewInfo ? (
                  <GarageBikesList bikes={previewInfo.bikes} bike={previewInfo.bike} redraw={redraw} />
                ) : null}
              </TabsContent>
              <TabsContent value="repair">
                <RepairTabView redraw={redraw} />
              </TabsContent>
              <TabsContent value="tuning">
                <TuningTabView bikeId={bike.id} redraw={redraw} />
              </TabsContent>
              <TabsContent value="stash">
                <StashTabView
                  ctx={{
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
                  }}
                />
              </TabsContent>
            </div>
          </Tabs>
        </Card>

        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
          <Card
            data-morph="garage-stage"
            className="relative flex min-h-[240px] flex-1 flex-col overflow-hidden bg-card/50 p-0"
          >
            <div
              id="shop-preview"
              role="img"
              aria-label={t('shopPreviewAria', { name: bikeName(stageBike) })}
              className="h-full w-full"
            />
            <Badge
              variant="default"
              data-morph="garage-note"
              className="pointer-events-none absolute right-3 bottom-3 bg-background/80 backdrop-blur-md"
            >
              {bikeName(stageBike)} · {stageEff.maxSpeed} {t('hudSpeedUnit')}
            </Badge>
          </Card>

          {previewInfo ? (
            <GarageBikeDetailsCard
              bike={previewInfo.bike}
              owned={previewInfo.owned}
              reason={previewInfo.reason}
              redraw={redraw}
            />
          ) : null}
        </div>
      </div>
    ),
  });

  openShopPreview(stageBike.id);
}

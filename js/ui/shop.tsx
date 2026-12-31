/* =========================================================================
 * UI: МАГАЗИН МОТОЦИКЛОВ — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Покупка, выбор и покраска техники; живой 3D-предпросмотр в #shop-preview.
 * ========================================================================= */
import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { ColorSwatch } from '@/ui/components/ColorSwatch.js';
import { RichText } from '@/ui/components/RichText.js';
import { StatChip } from '@/ui/components/StatChip.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { cn } from '@/ui/lib/cn.js';
import { playSfx } from '../audio/sfx.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { getBikeEffectiveStats, ownedBikes, saveGarage } from '../catalog.js';
import { bikeCatalog, tuningCatalog } from '../catalogData.js';
import { getBikeCustomization, setBikeCustomization } from '../customization/store.js';
import { rubles, runDistance, shortfall } from '../engine/economy/money.js';
import { bikePaint } from '../engine/ride/vehicle.js';
import { isWalkerBike, WALKER_ID } from '../engine/ride/walker.js';
import type { BikeStats } from '../game-state.d.ts';
import { t } from '../i18n/index.js';
import { bikeName } from '../i18n/world.js';
import { getBikeMileage } from '../mileage.js';
import { levelOf, playerStats, track } from '../playerStats.js';
import { openShopPreview, previewBikeId, setPreviewBike } from '../shopPreview.js';
import { G } from '../state.js';
import { pay } from '../wallet.js';
import { registerScreenRedraw, showReactPage } from './screen.js';

function shopOrder(): BikeStats[] {
  const catalog: readonly BikeStats[] = bikeCatalog;
  const sorted = catalog
    .filter((b) => !b.shopAfter)
    .sort((a, b) => a.maxSpeed - b.maxSpeed || a.price - b.price || bikeName(a).localeCompare(bikeName(b), 'ru'));
  return sorted.flatMap((b) => [b, ...catalog.filter((x) => x.shopAfter === b.id)]);
}

function lockReason(bike: BikeStats): string {
  if (bike.id === 'dominar1000' && playerStats.maxSpeedKmh < 175) return t('shopLockSpeed');
  if (bike.id === 'qute_yura' && levelOf('courier') < 4) return t('shopLockCourier');
  if (bike.id === WALKER_ID && playerStats.fuelTowRefusals < 1) return t('shopLockTow');
  return '';
}

function PriceBadge({ bike, locked, affordable }: { bike: BikeStats; locked: boolean; affordable: boolean }) {
  if (locked) return <Badge variant="warn">{t('locked')}</Badge>;
  return <Badge variant={affordable ? 'warm' : 'default'}>{bike.price === 0 ? t('free') : rubles(bike.price)}</Badge>;
}

function selectBike(id: string): void {
  G.selectedBikeId = id;
  saveGarage();
  syncVehicleAndCameraVisibility(true);
}

function buyBike(bike: BikeStats): void {
  if (ownedBikes.includes(bike.id) || !pay(bike.price)) return;
  ownedBikes.push(bike.id);
  playSfx('purchase');
  track('bikesBought');
  selectBike(bike.id);
}

function repaintBike(id: string, hex: number): void {
  setBikeCustomization(id, { color: hex });
  syncVehicleAndCameraVisibility(true);
}

function bikeAction(bike: BikeStats, reason: string, redraw: () => void): { action: ReactNode; status: ReactNode } {
  const buy = () => {
    buyBike(bike);
    redraw();
  };

  if (G.selectedBikeId === bike.id) {
    return {
      action: (
        <Button variant="default" disabled>
          <Check />
          <span>{t('selected')}</span>
        </Button>
      ),
      status: null,
    };
  }
  if (ownedBikes.includes(bike.id)) {
    return {
      action: (
        <Button
          variant="default"
          onClick={() => {
            selectBike(bike.id);
            redraw();
          }}
        >
          {t('choose')}
        </Button>
      ),
      status: null,
    };
  }
  if (reason) {
    return {
      action: (
        <Button variant="default" disabled>
          {t('unavailable')}
        </Button>
      ),
      status: reason,
    };
  }
  if (bike.price === 0) {
    return {
      action: (
        <Button variant="default" data-silent="1" onClick={buy}>
          {t('choose')}
        </Button>
      ),
      status: null,
    };
  }
  const missing = shortfall(bike.price, G.bankPoints);
  if (missing > 0) {
    return {
      action: (
        <Button variant="default" disabled>
          {t('needPrice', { price: rubles(bike.price) })}
        </Button>
      ),
      status: <RichText k="notEnoughBold" params={{ amount: rubles(missing) }} />,
    };
  }
  return {
    action: (
      <Button variant="default" data-silent="1" onClick={buy}>
        {t('buyFor', { price: rubles(bike.price) })}
      </Button>
    ),
    status: <RichText k="remainsBold" params={{ amount: rubles(G.bankPoints - bike.price) }} />,
  };
}

function ShopView({
  bikes,
  bike,
  owned,
  reason,
  redraw,
}: {
  bikes: BikeStats[];
  bike: BikeStats;
  owned: boolean;
  reason: string;
  redraw: () => void;
}) {
  const eff = getBikeEffectiveStats(bike.id);
  const mileage = owned ? getBikeMileage(bike.id) : 0;
  const bonus = eff.accelBonusPct > 0 ? ` (+${eff.accelBonusPct}%)` : '';
  const currentHex = bikePaint(bike, getBikeCustomization(bike.id));
  const stats = [
    {
      label: t('shopMaxSpeed'),
      value:
        eff.speedDelta > 0 ? `${bike.maxSpeed} → ${eff.maxSpeed} ${t('unitKmh')}` : `${eff.maxSpeed} ${t('unitKmh')}`,
      signal: true,
    },
    { label: t('shopAccel'), value: `${Math.round(eff.accel)}${bonus}` },
    { label: t('tuning'), value: isWalkerBike(bike) ? '—' : `${eff.installedCount}/${tuningCatalog.length}` },
    { label: t('mileage'), value: mileage > 0 ? runDistance(mileage / 1000) : '—' },
  ];

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden p-4 sm:p-6 md:grid-cols-[minmax(280px,360px)_1fr]">
      <ul
        data-morph="shop-list"
        aria-label={t('shopBikesAria')}
        className="m-0 flex list-none flex-col gap-1.5 overflow-y-auto rounded-xl border border-border bg-card/70 p-2"
      >
        {bikes.map((b) => {
          const isOwned = ownedBikes.includes(b.id);
          const isLocked = lockReason(b) !== '';
          const active = b.id === bike.id;
          return (
            <li key={b.id}>
              <button
                type="button"
                onClick={() => {
                  setPreviewBike(b.id);
                  redraw();
                }}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors',
                  active
                    ? 'border-border-strong bg-accent text-foreground shadow-xs'
                    : 'border-transparent bg-transparent text-foreground hover:bg-accent/60',
                  isLocked && 'opacity-65'
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{bikeName(b)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {t(b.typeLabel)} · {b.maxSpeed} {t('unitKmh')}
                  </span>
                </span>
                <span className="shrink-0">
                  {G.selectedBikeId === b.id ? (
                    <Badge variant="good">{t('selected')}</Badge>
                  ) : isOwned ? (
                    <Badge variant="good">{t('inGarage')}</Badge>
                  ) : (
                    <PriceBadge bike={b} locked={isLocked} affordable={b.price > 0 && b.price <= G.bankPoints} />
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
        <div
          data-morph="shop-stage"
          className="relative min-h-[220px] flex-1 overflow-hidden rounded-xl border border-border bg-card/60"
        >
          <div
            id="shop-preview"
            role="img"
            aria-label={t('shopPreviewAria', { name: bikeName(bike) })}
            className="h-full w-full"
          />
        </div>

        <Card className="flex flex-col gap-3.5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="m-0 text-xs text-muted-foreground">
                {t(bike.typeLabel)}
                {owned ? ` · ${t('shopInGarage')}` : ''}
              </p>
              <h2 className="m-0 text-lg font-semibold tracking-tight text-foreground">{bikeName(bike)}</h2>
            </div>
            {!owned ? <PriceBadge bike={bike} locked={reason !== ''} affordable /> : null}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="rounded-lg border border-border/70 bg-muted/70 px-3 py-2">
                <div className="text-[11px] text-muted-foreground">{s.label}</div>
                <div
                  className={cn(
                    'mt-0.5 font-mono text-sm font-semibold tabular-nums',
                    s.signal ? 'text-signal' : 'text-foreground'
                  )}
                >
                  {s.value}
                </div>
              </div>
            ))}
          </div>

          {bike.swatches?.length ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
              <span className="text-xs font-medium text-muted-foreground">{t('shopColor')}</span>
              <div className="flex flex-wrap items-center gap-2">
                {bike.swatches.map((s) => (
                  <ColorSwatch
                    key={s.hex}
                    color={`#${s.hex.toString(16).padStart(6, '0')}`}
                    title={t(s.name)}
                    active={currentHex === s.hex}
                    onClick={() => {
                      repaintBike(bike.id, s.hex);
                      redraw();
                    }}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}

export function renderShop(onBack: () => void): void {
  const redraw = () => renderShop(onBack);
  registerScreenRedraw(redraw);

  const bikes = shopOrder();
  const bike = bikes.find((b) => b.id === previewBikeId) ?? bikes.find((b) => b.id === G.selectedBikeId) ?? bikes[0];
  setPreviewBike(bike.id);

  const owned = ownedBikes.includes(bike.id);
  const reason = lockReason(bike);
  const { action, status } = bikeAction(bike, reason, redraw);

  showReactPage('shop', {
    title: t('shopTitle'),
    onBack,
    aside: <StatChip label={t('balance')} value={rubles(G.bankPoints)} />,
    pad: false,
    body: <ShopView bikes={bikes} bike={bike} owned={owned} reason={reason} redraw={redraw} />,
    note: status,
    actions: action,
  });

  openShopPreview(bike.id);
}

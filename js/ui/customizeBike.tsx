/* =========================================================================
 * UI: КАСТОМИЗАЦИЯ МОТОЦИКЛА — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * 3D-превью (#shop-preview) и координация вкладок из customizeBikeTabs.tsx.
 * ========================================================================= */
import { Check } from 'lucide-react';
import { StatChip } from '@/ui/components/StatChip.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { ownedBikes } from '../catalog.js';
import { bikeCatalog } from '../catalogData.js';
import { applyBikeCustomization } from '../customization/apply.js';
import { STICKER_LIMIT, STICKER_PRICE, type StickerOption } from '../customization/catalog.js';
import {
  addBikeSticker,
  beginStickerEdit,
  cancelStickerEdit,
  removeBikeSticker,
  saveStickerEdit,
  selectBikeSticker,
  selectedStickerUid,
  stickerPlacements,
} from '../customization/stickerEdit.js';
import { getBikeCustomization, isStickerOwned, purchaseSticker, setBikeCustomization } from '../customization/store.js';
import { rubles } from '../engine/economy/money.js';
import type { BikeCustomization } from '../engine/save/schemas.js';
import { t } from '../i18n/index.js';
import { bikeName } from '../i18n/world.js';
import { openShopPreview, previewBikeId, setPreviewBike } from '../shopPreview.js';
import { G } from '../state.js';
import { CustomizeTabsPanel, type CustomTab } from './customizeBikeTabs.js';
import { registerScreenRedraw, showReactPage } from './screen.js';

let activeTab: CustomTab = 'color';
let message = '';

function addSticker(bikeId: string, opt: StickerOption): string {
  if (stickerPlacements(bikeId).length >= STICKER_LIMIT) return t('customStickerLimit', { limit: STICKER_LIMIT });
  if (!isStickerOwned(opt) && !purchaseSticker(opt.id)) {
    return t('customNoMoney', { price: rubles(STICKER_PRICE) });
  }
  addBikeSticker(opt.id);
  return '';
}

export function renderBikeCustomization(
  onBack: () => void,
  bikeId: string = previewBikeId || G.selectedBikeId,
  tab: CustomTab = activeTab,
  header?: { title?: string; crumb?: string }
): void {
  const bike = bikeCatalog.find((b) => b.id === bikeId);
  if (!bike) {
    onBack();
    return;
  }
  activeTab = tab;
  setPreviewBike(bike.id);
  beginStickerEdit(bike.id);

  const rerender = () => renderBikeCustomization(onBack, bike.id, activeTab, header);
  registerScreenRedraw(rerender);

  const current = getBikeCustomization(bike.id);
  const placements = stickerPlacements(bike.id);
  const selectedUid = selectedStickerUid();
  const selected = placements.find((item) => item.uid === selectedUid);

  const finish = (save: boolean) => {
    if (save) saveStickerEdit();
    else cancelStickerEdit();
    onBack();
  };
  const commit = (patch: Partial<BikeCustomization>) => {
    setBikeCustomization(bike.id, patch);
    if (bike.id === G.selectedBikeId) {
      applyBikeCustomization();
      syncVehicleAndCameraVisibility(true);
    }
    rerender();
  };

  showReactPage('customize', {
    title: header?.title ?? t('customTitle'),
    crumb: header?.crumb ?? t('shopTitle'),
    onBack: () => finish(false),
    pad: false,
    aside: <StatChip label={t('balance')} value={rubles(G.bankPoints)} />,
    actions: (
      <>
        <Button variant="outline" onClick={() => finish(false)}>
          {t('cancel')}
        </Button>
        <Button variant="default" onClick={() => finish(true)}>
          <Check />
          <span>{t('save')}</span>
        </Button>
      </>
    ),
    body: (
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden p-4 sm:p-6 md:grid-cols-[minmax(340px,440px)_1fr]">
        <CustomizeTabsPanel
          activeTab={activeTab}
          current={current}
          placements={placements}
          selected={selected}
          message={message}
          onTabChange={(next) => {
            activeTab = next;
            rerender();
          }}
          onCommit={commit}
          onPickSticker={(opt) => {
            message = addSticker(bike.id, opt);
            rerender();
          }}
          onRemoveSticker={(uid) => {
            removeBikeSticker(uid);
            rerender();
          }}
          onDeselectSticker={() => {
            selectBikeSticker(null);
            rerender();
          }}
        />

        <Card
          data-morph="customize-stage"
          className="relative flex min-h-[260px] flex-col overflow-hidden bg-card/50 p-0"
        >
          <div
            id="shop-preview"
            role="img"
            aria-label={t('shopPreviewAria', { name: bikeName(bike) })}
            className="h-full w-full"
          />
          <Badge
            variant="default"
            data-morph="customize-note"
            className="pointer-events-none absolute right-3 bottom-3 bg-background/80 backdrop-blur-md"
          >
            {bikeName(bike)}
            {ownedBikes.includes(bike.id) ? '' : ` · ${t('customNotOwned')}`}
          </Badge>
        </Card>
      </div>
    ),
  });

  message = '';
  openShopPreview(bike.id);
}

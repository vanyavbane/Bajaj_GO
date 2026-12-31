/* =========================================================================
 * UI: ВКЛАДКИ КАСТОМИЗАЦИИ МОТОЦИКЛА (ЦВЕТ, НАКЛЕЙКИ, ВЫХЛОП, ФАРЫ, ШИНЫ)
 * -------------------------------------------------------------------------
 * Презентационные компоненты вкладок для js/ui/customizeBike.tsx.
 * ========================================================================= */
import { Circle, Lightbulb, Lock, Wind, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { ColorSwatch } from '@/ui/components/ColorSwatch.js';
import { RichText } from '@/ui/components/RichText.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/components/ui/tabs.js';
import { cn } from '@/ui/lib/cn.js';
import {
  CUSTOM_COLORS,
  EXHAUST_OPTIONS,
  HEADLIGHT_OPTIONS,
  SEASON_COLORS,
  SMOKE_COLORS,
  STICKER_LIMIT,
  STICKER_PRICE,
  STICKERS,
  type StickerOption,
  stickerName,
  TIRE_OPTIONS,
} from '../customization/catalog.js';
import { isCustomizationUnlocked, isStickerOwned, type Unlockable, unlockLabel } from '../customization/store.js';
import { stickerDataUrl } from '../customization/textures.js';
import { rubles } from '../engine/economy/money.js';
import type { BikeCustomization, StickerPlacement } from '../engine/save/schemas.js';
import { type Key, t } from '../i18n/index.js';

export type CustomTab = 'color' | 'sticker' | 'exhaust' | 'headlight' | 'tires';

const stickerGroups = (): [string, StickerOption['group']][] => [
  [t('customTabSticker'), 'basic'],
  [t('customGroupBiome'), 'biome'],
  [t('customGroupSlogan'), 'slogan'],
  [t('customGroupSeason'), 'season'],
];

const colorCss = (hex: number) => `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
const parseHex = (value: string) => Number.parseInt(value.slice(1), 16) & 0xffffff;

interface OptionTile {
  key: string;
  active: boolean;
  disabled?: boolean;
  label: string;
  detail?: string;
  art: ReactNode;
  onClick: () => void;
}

function OptionGrid({ title, items }: { title: string; items: readonly OptionTile[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="m-0 text-xs font-semibold text-muted-foreground">{title}</h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            disabled={item.disabled}
            onClick={item.onClick}
            className={cn(
              'flex cursor-pointer flex-col items-center gap-2 rounded-xl border p-3 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-45',
              item.active
                ? 'border-primary bg-accent text-foreground shadow-xs'
                : 'border-border bg-card/70 text-foreground hover:bg-accent/60'
            )}
          >
            <span className="relative grid size-10 place-items-center rounded-lg border border-border/70 bg-muted">
              {item.art}
              {item.disabled ? (
                <Lock className="absolute -top-1 -right-1 size-3.5 rounded-full bg-background p-0.5 text-muted-foreground" />
              ) : null}
            </span>
            <span className="line-clamp-1 text-xs font-medium">{item.label}</span>
            {item.detail ? <span className="line-clamp-2 text-[11px] text-muted-foreground">{item.detail}</span> : null}
          </button>
        ))}
      </div>
    </section>
  );
}

function toTiles<T extends Unlockable & { id: string; name: Key; desc?: Key }>(
  list: readonly T[],
  activeId: string,
  art: (opt: T) => ReactNode,
  onPick: (opt: T) => void
): OptionTile[] {
  return list.map((opt) => {
    const unlocked = isCustomizationUnlocked(opt);
    return {
      key: opt.id,
      active: opt.id === activeId,
      disabled: !unlocked,
      label: t(opt.name),
      detail: !unlocked ? unlockLabel(opt) : opt.desc ? t(opt.desc) : undefined,
      art: art(opt),
      onClick: () => onPick(opt),
    };
  });
}

export interface CustomizeTabsProps {
  activeTab: CustomTab;
  current: Readonly<BikeCustomization>;
  placements: readonly StickerPlacement[];
  selected: StickerPlacement | undefined;
  message: string;
  onTabChange: (next: CustomTab) => void;
  onCommit: (patch: Partial<BikeCustomization>) => void;
  onPickSticker: (opt: StickerOption) => void;
  onRemoveSticker: (uid: string) => void;
  onDeselectSticker: () => void;
}

export function CustomizeTabsPanel({
  activeTab,
  current,
  placements,
  selected,
  message,
  onTabChange,
  onCommit,
  onPickSticker,
  onRemoveSticker,
  onDeselectSticker,
}: CustomizeTabsProps) {
  const activeColorId =
    current.color === null ? 'default' : (CUSTOM_COLORS.find((c) => c.hex === current.color)?.id ?? '__custom__');
  const knownColor = [...CUSTOM_COLORS, ...SEASON_COLORS].some((c) => c.hex === current.color);
  const customHex = knownColor ? null : current.color;
  const pickerValue = customHex !== null ? colorCss(customHex) : '#7a5cff';
  const selectedSticker = selected ? STICKERS.find(({ id }) => id === selected.id) : undefined;
  const selectedName = selectedSticker ? stickerName(selectedSticker) : '';

  return (
    <Card data-morph="customize-panel" className="flex min-h-0 flex-col overflow-hidden p-0">
      <Tabs
        value={activeTab}
        onValueChange={(next) => onTabChange(next as CustomTab)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <TabsList>
          <TabsTrigger value="color">{t('customTabColor')}</TabsTrigger>
          <TabsTrigger value="sticker">{t('customTabSticker')}</TabsTrigger>
          <TabsTrigger value="exhaust">{t('customTabExhaust')}</TabsTrigger>
          <TabsTrigger value="headlight">{t('customTabHeadlight')}</TabsTrigger>
          <TabsTrigger value="tires">{t('customTabTires')}</TabsTrigger>
        </TabsList>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <TabsContent value="color">
            <OptionGrid
              title={t('customBodyColor')}
              items={toTiles(
                CUSTOM_COLORS,
                activeColorId,
                (opt) => (
                  <span
                    className="size-6 rounded-full border border-white/20"
                    style={{
                      background:
                        opt.hex === null ? 'linear-gradient(135deg,#27272a 0 50%,#52525b 50% 100%)' : colorCss(opt.hex),
                    }}
                  />
                ),
                (opt) => onCommit({ color: opt.hex })
              )}
            />

            <Card className="flex flex-col gap-3 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">{t('customOwnPalette')}</span>
                <Badge variant="warn">{t('customSeasonPassTag')}</Badge>
              </div>
              <p className="m-0 text-xs text-muted-foreground">{t('customPaletteHint')}</p>
              <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0" aria-label={t('customPaletteAria')}>
                {SEASON_COLORS.map((opt) => (
                  <ColorSwatch
                    key={opt.hex}
                    color={colorCss(opt.hex)}
                    title={t(opt.name)}
                    active={current.color === opt.hex}
                    onClick={() => onCommit({ color: opt.hex })}
                  />
                ))}
              </fieldset>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-muted/70 px-3 py-2 text-xs text-foreground">
                <input
                  type="color"
                  value={pickerValue}
                  aria-label={t('customPickAnyColor')}
                  className="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
                  onChange={(e) => onCommit({ color: parseHex(e.currentTarget.value) })}
                />
                <span>{customHex !== null ? t('customOwnColor', { hex: pickerValue }) : t('customPickAnyColor')}</span>
              </label>
            </Card>
          </TabsContent>

          <TabsContent value="sticker">
            <Card className="flex flex-col gap-2.5 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  <RichText k="customStickerCount" params={{ count: placements.length, limit: STICKER_LIMIT }} />
                </span>
                <span>
                  {selected ? (
                    <RichText k="customStickerSelected" params={{ name: selectedName }} />
                  ) : (
                    t('customStickerSelectHint')
                  )}
                </span>
              </div>
              <p className="m-0 text-xs text-muted-foreground">{t('customStickerPanelHint')}</p>
              {selected ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="destructive" onClick={() => onRemoveSticker(selected.uid)}>
                    <X />
                    <span>{t('customRemove')}</span>
                  </Button>
                  <Button size="sm" variant="outline" onClick={onDeselectSticker}>
                    {t('customDeselect')}
                  </Button>
                </div>
              ) : null}
              {message ? (
                <p className="m-0 text-xs font-medium text-signal" role="status">
                  {message}
                </p>
              ) : null}
            </Card>

            {stickerGroups().map(([title, grp]) => {
              const visible = STICKERS.filter((s) => s.group === grp && isCustomizationUnlocked(s));
              if (!visible.length) return null;
              return (
                <OptionGrid
                  key={grp}
                  title={title}
                  items={visible.map((opt) => {
                    const owned = isStickerOwned(opt);
                    const count = placements.filter((item) => item.id === opt.id).length;
                    const src = stickerDataUrl(opt.id, 96);
                    return {
                      key: opt.id,
                      active: owned && opt.id === selected?.id,
                      label: stickerName(opt),
                      detail: !owned
                        ? t('customBuySticker', { price: rubles(STICKER_PRICE) })
                        : count
                          ? t('customOnBike', { count })
                          : t('customHave'),
                      art: src ? (
                        <img src={src} alt="" className="size-8 object-contain" />
                      ) : (
                        <X className="size-4 text-muted-foreground" />
                      ),
                      onClick: () => onPickSticker(opt),
                    };
                  })}
                />
              );
            })}
          </TabsContent>

          <TabsContent value="exhaust">
            <OptionGrid
              title={t('customTabExhaust')}
              items={toTiles(
                EXHAUST_OPTIONS,
                current.exhaust,
                () => <Wind className="size-4 text-foreground" />,
                (o) => onCommit({ exhaust: o.id })
              )}
            />
            <OptionGrid
              title={t('customSmokeColor')}
              items={toTiles(
                SMOKE_COLORS,
                current.smokeColor,
                (opt) => (
                  <span
                    className="size-5 rounded-full border border-white/20"
                    style={{ background: colorCss(opt.hex) }}
                  />
                ),
                (opt) => onCommit({ smokeColor: opt.id })
              )}
            />
          </TabsContent>

          <TabsContent value="headlight">
            <OptionGrid
              title={t('customTabHeadlight')}
              items={toTiles(
                HEADLIGHT_OPTIONS,
                current.headlight,
                (o) => <Lightbulb className="size-4" style={{ color: o.id === 'diode' ? '#dff4ff' : '#ffd98a' }} />,
                (o) => onCommit({ headlight: o.id })
              )}
            />
          </TabsContent>

          <TabsContent value="tires">
            <OptionGrid
              title={t('customTabTires')}
              items={toTiles(
                TIRE_OPTIONS,
                current.tires,
                (o) => (
                  <Circle
                    className="size-4"
                    style={{
                      color: o.id === 'offroad' ? '#a9c46c' : o.id === 'sport' ? '#7fc4e8' : undefined,
                    }}
                  />
                ),
                (o) => onCommit({ tires: o.id })
              )}
            />
          </TabsContent>
        </div>
      </Tabs>
    </Card>
  );
}

/* =========================================================================
 * UI: ВСПОМОГАТЕЛЬНЫЕ БЛОКИ ГЛАВНОГО МЕНЮ (SHADCN/UI)
 * -------------------------------------------------------------------------
 * Плитка навигации, поповер языка, единая панель утилит (язык/камера/лог/
 * авторы/фулскрин), чипы прогресса (квесты + сезон), карточка выбранного
 * мотоцикла и выбор ведущей руки.
 * ========================================================================= */
import {
  ArrowLeftRight,
  Bike,
  CalendarCheck,
  Check,
  ChevronRight,
  Clock,
  Flame,
  Gauge,
  Hand,
  Info,
  Maximize2,
  ScrollText,
  Signpost,
  Sparkles,
  Video,
  Wrench,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { cn } from '@/ui/lib/cn.js';
import { renderCameraSettings } from '../camera/settings.js';
import type { Handedness } from '../controls/axis.js';
import { setHandedness } from '../controls/handedness.js';
import { reportDailyQuestAction } from '../dailyQuests.js';
import { runDistance } from '../engine/economy/money.js';
import { SEASON_PASS_LEVELS } from '../engine/economy/seasonPass.js';
import { getLocale, LOCALES, setAppLocale, t } from '../i18n/index.js';
import { renderChangelog } from './changelogScreen.js';
import { renderCredits } from './creditsScreen.js';
import { renderGarage } from './garage.js';
import { renderQuests } from './quests.js';
import { renderSeasonPass } from './seasonPassScreen.js';

function toggleFullscreen(): void {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

export interface NavTileProps {
  id: string;
  icon: ReactNode;
  label: string;
  meta?: string;
  metaTitle?: string;
  onClick: () => void;
}

/** Плитка навигации: на мобильных 2×2 крупные тач-карточки под большой палец, на десктопе — строки. */
export function NavTile({ id, icon, label, meta, metaTitle, onClick }: NavTileProps) {
  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      className="group flex min-h-12 w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border border-border/50 bg-secondary/45 px-3 py-2.5 text-left text-sm font-medium text-foreground transition-all active:scale-[0.98] hover:border-border hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:rounded-lg sm:border-transparent sm:bg-transparent sm:py-2"
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span
          className="text-muted-foreground transition-colors group-hover:text-foreground [&_svg]:size-4"
          aria-hidden="true"
        >
          {icon}
        </span>
        <span className="truncate">{label}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {meta ? (
          <Badge variant="default" title={metaTitle} className="font-mono text-[11px]">
            {meta}
          </Badge>
        ) : null}
        <ChevronRight className="hidden size-4 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground sm:block" />
      </span>
    </button>
  );
}

function LanguagePopover({ id }: { id?: string }) {
  const [open, setOpen] = useState(false);
  const current = LOCALES.find((l) => l.code === getLocale()) ?? LOCALES[0];

  return (
    <div className="relative">
      {open ? (
        <Card
          role="dialog"
          aria-label={t('selectLanguage')}
          className="absolute right-0 top-11 z-30 flex w-48 flex-col gap-0.5 bg-popover/95 p-1.5 shadow-2xl backdrop-blur-xl sm:top-auto sm:bottom-11"
        >
          {LOCALES.map((l) => {
            const active = l.code === current.code;
            return (
              <button
                key={l.code}
                type="button"
                aria-current={active ? 'true' : undefined}
                onClick={() => {
                  setOpen(false);
                  setAppLocale(l.code);
                }}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border-0 bg-transparent px-2.5 py-1.5 text-left text-xs font-medium text-foreground transition-colors hover:bg-accent',
                  active && 'bg-accent'
                )}
              >
                <span className="flex items-center gap-2">
                  <span aria-hidden="true">{l.flag}</span>
                  <span>{l.endonym}</span>
                </span>
                {active ? <Check className="size-3.5 text-foreground" aria-hidden="true" /> : null}
              </button>
            );
          })}
        </Card>
      ) : null}

      <Button
        id={id}
        variant={open ? 'secondary' : 'outline'}
        size="icon"
        title={t('languageTitle')}
        aria-label={t('languageTitle')}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="text-base leading-none" aria-hidden="true">
          {current.flag}
        </span>
      </Button>
    </div>
  );
}

interface HubProgressProps {
  compact?: boolean;
  questsDone: number;
  streak: number;
  shortTimer: string;
  questTitle: string;
  seasonLevel: number;
  seasonClaimable?: number;
  seasonTitle: string;
  onReturn: () => void;
}

/** Кнопки дневных заданий и сезонного пропуска (десктоп — сверху, телефон — над карточкой байка). */
export function HubProgressButtons({
  compact = false,
  questsDone,
  streak,
  shortTimer,
  questTitle,
  seasonLevel,
  seasonClaimable = 0,
  seasonTitle,
  onReturn,
}: HubProgressProps) {
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        data-morph={compact ? undefined : 'hub-quests'}
        title={questTitle}
        aria-label={questTitle}
        className={
          compact
            ? 'h-10 justify-between rounded-xl bg-card/86 px-3 shadow-sm backdrop-blur-xl'
            : 'h-9 gap-2 rounded-lg bg-card/88 px-3 shadow-sm backdrop-blur-xl'
        }
        onClick={() => renderQuests(onReturn)}
      >
        <span className="inline-flex items-center gap-1.5">
          <CalendarCheck
            className={compact ? 'size-4 text-foreground' : 'size-3.5 text-foreground'}
            aria-hidden="true"
          />
          <span className="font-mono text-xs font-semibold tabular-nums">{questsDone}/3</span>
        </span>
        {!compact ? <span className="h-3 w-px bg-border" aria-hidden="true" /> : null}
        <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-muted-foreground">
          <Flame className={cn(compact ? 'size-3.5' : 'size-3', streak > 0 && 'text-signal')} aria-hidden="true" />
          {streak}
        </span>
        {!compact ? (
          <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-muted-foreground">
            <Clock className="size-3" aria-hidden="true" />
            {shortTimer}
          </span>
        ) : null}
      </Button>

      <Button
        variant="outline"
        size="sm"
        data-morph={compact ? undefined : 'hub-season'}
        data-smoke="season-pass"
        title={seasonTitle}
        aria-label={seasonTitle}
        className={
          compact
            ? 'h-10 justify-between rounded-xl border-signal-line/70 bg-card/86 px-3 shadow-sm backdrop-blur-xl hover:border-signal'
            : 'h-9 gap-1.5 rounded-lg border-signal-line/70 bg-card/88 px-3 shadow-sm backdrop-blur-xl hover:border-signal'
        }
        onClick={() => renderSeasonPass(onReturn)}
      >
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className={compact ? 'size-4 text-signal' : 'size-3.5 text-signal'} aria-hidden="true" />
          {compact ? <span className="truncate text-xs font-medium text-foreground">{t('season')}</span> : null}
        </span>
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums text-signal">
          <span>
            {seasonLevel}/{SEASON_PASS_LEVELS}
          </span>
          {seasonClaimable > 0 ? <span className="size-2 rounded-full bg-signal" aria-hidden="true" /> : null}
        </span>
      </Button>
    </>
  );
}

interface HubUtilityBarProps {
  compact?: boolean;
  unread: number;
  onReturn: () => void;
}

/** Панель утилит: язык, камера, журнал обновлений, разработчики (+ фулскрин на десктопе). */
export function HubUtilityBar({ compact = false, unread, onReturn }: HubUtilityBarProps) {
  const btnCls = compact ? 'size-9 bg-card/88 backdrop-blur-xl' : 'bg-card/88 backdrop-blur-xl';
  return (
    <div className="flex items-center gap-1.5">
      <LanguagePopover id={compact ? undefined : 'mm-language'} />
      <Button
        id={compact ? undefined : 'mm-cam-settings'}
        variant="outline"
        size="icon"
        className={btnCls}
        title={t('camSettingsTitle')}
        aria-label={t('camSettingsTitle')}
        onClick={() => renderCameraSettings(onReturn)}
      >
        <Video />
      </Button>
      <div className="relative">
        <Button
          id={compact ? undefined : 'mm-changelog'}
          variant="outline"
          size="icon"
          className={btnCls}
          title={unread > 0 ? `${t('changelog')} (+${unread})` : t('changelog')}
          aria-label={t('changelog')}
          onClick={() => renderChangelog(onReturn)}
        >
          <ScrollText />
        </Button>
        {unread > 0 ? (
          <span
            className="pointer-events-none absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-signal px-1 font-mono text-[10px] font-bold text-primary-foreground"
            aria-hidden="true"
          >
            {unread}
          </span>
        ) : null}
      </div>
      <Button
        id={compact ? undefined : 'mm-credits'}
        variant="outline"
        size="icon"
        className={btnCls}
        title={t('credits')}
        aria-label={t('credits')}
        onClick={() => renderCredits(onReturn)}
      >
        <Info />
      </Button>
      {!compact ? (
        <Button
          variant="outline"
          size="icon"
          className={btnCls}
          title={t('fullscreen')}
          aria-label={t('fullscreen')}
          onClick={toggleFullscreen}
        >
          <Maximize2 />
        </Button>
      ) : null}
    </div>
  );
}

interface HubBikeCardProps {
  name: string;
  maxSpeed: number;
  deltaSign: string;
  installedCount: number;
  tuningTotal: number;
  isWalker?: boolean;
  mileage: number;
  hand: Handedness;
  onReturn: () => void;
}

/** Карточка выбранного байка с быстрой кнопкой смены в магазине. */
export function HubBikeCard({
  name,
  maxSpeed,
  deltaSign,
  installedCount,
  tuningTotal,
  isWalker = false,
  mileage,
  hand,
  onReturn,
}: HubBikeCardProps) {
  const tuningValue = isWalker ? '—' : `${installedCount}/${tuningTotal}`;
  return (
    <Card
      data-morph="hub-bike"
      className="flex w-full flex-col gap-2 bg-card/86 p-2.5 shadow-xl backdrop-blur-xl sm:gap-2.5 sm:bg-card/84 sm:p-3"
    >
      <div className={cn('flex items-center justify-between gap-2', hand === 'left' && 'flex-row-reverse sm:flex-row')}>
        <div className="flex min-w-0 items-center gap-2" title={t('chosenBike')}>
          <span
            className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-foreground"
            aria-hidden="true"
          >
            <Bike className="size-4" />
          </span>
          <h2 className="m-0 truncate text-sm font-semibold tracking-tight text-foreground">{name}</h2>
        </div>
        <Button
          id="mm-change-bike"
          variant="secondary"
          size="sm"
          className="h-9 shrink-0 gap-1.5 rounded-lg px-2.5 sm:size-8 sm:px-0"
          title={t('garage')}
          aria-label={t('garage')}
          onClick={() => {
            reportDailyQuestAction('garageVisit');
            renderGarage(onReturn, 'bikes');
          }}
        >
          <ArrowLeftRight className="size-3.5" />
          <span className="text-xs font-medium sm:hidden">{t('changeBike')}</span>
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <div
          title={`${t('speed')}: ${maxSpeed} ${t('hudSpeedUnit')}${deltaSign}`}
          className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-muted/70 px-2 py-1.5"
        >
          <Gauge className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">{t('speed')}</span>
          <span className="truncate font-mono text-xs font-semibold tabular-nums text-foreground">
            {maxSpeed}
            {deltaSign ? <span className="text-ok">{deltaSign}</span> : null}
          </span>
        </div>
        <div
          title={`${t('tuning')}: ${tuningValue}`}
          className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-muted/70 px-2 py-1.5"
        >
          <Wrench className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">{t('tuning')}</span>
          <span className="truncate font-mono text-xs font-semibold tabular-nums text-foreground">{tuningValue}</span>
        </div>
        <div
          title={`${t('mileage')}: ${mileage > 0 ? runDistance(mileage / 1000) : '—'}`}
          className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-muted/70 px-2 py-1.5"
        >
          <Signpost className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">{t('mileage')}</span>
          <span className="truncate font-mono text-xs font-semibold tabular-nums text-foreground">
            {mileage > 0 ? runDistance(mileage / 1000) : '—'}
          </span>
        </div>
      </div>
    </Card>
  );
}

/** Мобильный баннер первого выбора ведущей руки (левша / правша). */
export function HandednessPrompt({ hand, onPick }: { hand: Handedness; onPick: () => void }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border/80 bg-secondary/70 p-2.5 sm:hidden">
      <div className="flex items-center gap-2 text-xs font-medium text-foreground">
        <Hand className="size-3.5 shrink-0 text-signal" aria-hidden="true" />
        <span>{t('handPrompt')}</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Button
          variant={hand === 'left' ? 'default' : 'outline'}
          size="sm"
          className="h-9 gap-1.5 rounded-lg"
          onClick={() => {
            setHandedness('left');
            onPick();
          }}
        >
          <Hand className="size-3.5 -scale-x-100" aria-hidden="true" />
          <span>{t('handLeft')}</span>
        </Button>
        <Button
          variant={hand === 'right' ? 'default' : 'outline'}
          size="sm"
          className="h-9 gap-1.5 rounded-lg"
          onClick={() => {
            setHandedness('right');
            onPick();
          }}
        >
          <Hand className="size-3.5" aria-hidden="true" />
          <span>{t('handRight')}</span>
        </Button>
      </div>
    </div>
  );
}

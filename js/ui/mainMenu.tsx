/* =========================================================================
 * UI: ГЛАВНОЕ МЕНЮ — REACT + SHADCN/UI (ZINC DARK)
 * -------------------------------------------------------------------------
 * Нативный дизайн shadcn/ui поверх живой 3D-сцены заезда: стеклянная
 * навигационная карточка слева, статус/квесты/сезон сверху справа,
 * карточка выбранного байка и компактная панель инструментов снизу.
 * ========================================================================= */
import {
  ArrowLeftRight,
  Bike,
  CalendarCheck,
  Check,
  ChevronRight,
  Clock,
  Film,
  Flame,
  Gauge,
  Hand,
  Info,
  Maximize2,
  Play,
  RotateCcw,
  ScrollText,
  Shirt,
  Signpost,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Video,
  Wallet,
  Wrench,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { cn } from '@/ui/lib/cn.js';
import { resetAmbulance } from '../ambulance/index.js';
import { biomeRouteText } from '../biome.js';
import { endCrashCamera } from '../camera/crash.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { renderCameraSettings } from '../camera/settings.js';
import { getBikeEffectiveStats, selectedBike } from '../catalog.js';
import { tuningCatalog } from '../catalogData.js';
import { getLatestCommit, getUnreadCommitCount } from '../changelog.js';
import { resetCrash } from '../crash/index.js';
import { getHandedness, hasHandednessChoice, setHandedness } from '../controls/handedness.js';
import { getDailyQuestsState, reportDailyQuestAction } from '../dailyQuests.js';
import { devToolsEnabled } from '../dev-flag.js';
import { restoreStats as restoreEconomy } from '../economy/index.js';
import { rubles, runDistance } from '../engine/economy/money.js';
import { SEASON_PASS_LEVELS } from '../engine/economy/seasonPass.js';
import { ACHIEVEMENTS } from '../engine/progress/achievements.js';
import { formatBuildDate, getLocale, LOCALES, setAppLocale, t } from '../i18n/index.js';
import { bikeName } from '../i18n/world.js';
import { getBikeMileage } from '../mileage.js';
import { openAchievements } from '../playerStats.js';
import { graphicsLabel } from '../render/graphicsLabel.js';
import { hasReplay } from '../replay/record.js';
import { isReplayAutoSaveEnabled } from '../replay/settings.js';
import { listSavedReplays, onReplayStoreChange } from '../replay/store.js';
import { getSeasonPass } from '../seasonPass.js';
import { closeShopPreview } from '../shopPreview.js';
import { G } from '../state.js';
import { resetWeather } from '../weather.js';
import { renderAchievements } from './achievementsScreen.js';
import { renderChangelog } from './changelogScreen.js';
import { renderCredits } from './creditsScreen.js';
import { renderGarage } from './garage.js';
import { disposeOutfitPreview, renderOutfit } from './outfitScreen.js';
import { renderQuests, timeToMidnight } from './quests.js';
import { openReplay } from './replayScreen.js';
import { startGame } from './run.js';
import { leaveRun } from './runEnd.js';
import { registerScreenRedraw, showReactMain } from './screen.js';
import { renderSeasonPass } from './seasonPassScreen.js';
import { renderSettings } from './settings/index.js';
import { renderShop } from './shop.js';
import { showToast } from './toast.js';

declare const __BUILD_TIME__: string | undefined;

let replayStoreBound = false;

function buildStamp(): string {
  const iso = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '';
  const base = iso ? formatBuildDate(iso) : t('buildDev');
  const latest = getLatestCommit();
  return latest ? `${base} · #${latest.hash}` : base;
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

interface NavTileProps {
  id: string;
  icon: ReactNode;
  label: string;
  meta?: string;
  metaTitle?: string;
  onClick: () => void;
}

/** Плитка навигации: на мобильных 2×2 крупные тач-карточки под большой палец, на десктопе — аккуратные строки. */
function NavTile({ id, icon, label, meta, metaTitle, onClick }: NavTileProps) {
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

function MainMenuView() {
  const b = selectedBike();
  const eff = getBikeEffectiveStats(b.id);
  const deltaSign = eff.speedDelta > 0 ? ` (+${eff.speedDelta})` : '';
  const mileage = getBikeMileage(b.id);
  const season = getSeasonPass();
  const quests = getDailyQuestsState();
  const questsDone = quests.quests.filter((q) => q.completed).length;
  const unread = getUnreadCommitCount();
  const savedReplays = listSavedReplays().length;
  const builtAt = buildStamp();
  const hand = getHandedness();
  const showHandPrompt = !hasHandednessChoice();

  const questTitle = `${t('questsToday')}: ${questsDone}/3 · ${t('questsStreak')}: ${quests.streak} · ${timeToMidnight()}`;
  const seasonTitle = `${t('seasonPass')} ${season.level}/${SEASON_PASS_LEVELS} — ${t('seasonTooltip')}`;
  const graphicsTitle = t('graphicsMeta', { label: graphicsLabel() });
  const shortTimer = timeToMidnight().slice(0, 5);

  return (
    <div className="box-border flex h-full w-full flex-col justify-between gap-3 overflow-y-auto bg-gradient-to-t from-background/90 via-background/20 to-background/60 px-3.5 pt-[max(0.85rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-foreground sm:gap-4 sm:bg-gradient-to-r sm:from-background/80 sm:via-background/25 sm:to-transparent sm:p-6">
      {/* Верхняя панель: на мобильных бренд + баланс + редкие утилиты; на десктопе — бренд и прогресс-чипы */}
      <header className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <span className="text-xl font-bold tracking-tight text-foreground sm:text-[26px]">bajaj</span>
            <span className="rounded-md bg-primary px-1.5 py-0.5 text-[11px] font-bold tracking-tight text-primary-foreground sm:text-xs">
              GO
            </span>
          </div>

          <div
            title={t('balance')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card/88 px-2.5 shadow-sm backdrop-blur-xl sm:px-3"
          >
            <Wallet className="size-3.5 text-signal" aria-hidden="true" />
            <span className="sr-only">{t('balance')}</span>
            <strong className="font-mono text-sm font-semibold tabular-nums text-foreground">
              {rubles(G.bankPoints)}
            </strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          {/* Прогресс-чипы: на десктопе сверху справа, на мобильных перенесены ближе к большому пальцу в нижний блок */}
          <div className="hidden items-center gap-2 sm:flex">
            <Button
              variant="outline"
              size="sm"
              title={questTitle}
              aria-label={questTitle}
              className="h-9 gap-2 rounded-lg bg-card/88 px-3 shadow-sm backdrop-blur-xl"
              onClick={() => renderQuests(renderMainMenu)}
            >
              <CalendarCheck className="size-3.5 text-foreground" aria-hidden="true" />
              <span className="font-mono text-xs font-semibold tabular-nums">{questsDone}/3</span>
              <span className="h-3 w-px bg-border" aria-hidden="true" />
              <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-muted-foreground">
                <Flame className={cn('size-3', quests.streak > 0 && 'text-signal')} aria-hidden="true" />
                {quests.streak}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-muted-foreground">
                <Clock className="size-3" aria-hidden="true" />
                {shortTimer}
              </span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              title={seasonTitle}
              aria-label={seasonTitle}
              data-smoke="season-pass"
              className="h-9 gap-1.5 rounded-lg border-signal-line/70 bg-card/88 px-3 shadow-sm backdrop-blur-xl hover:border-signal"
              onClick={() => renderSeasonPass(renderMainMenu)}
            >
              <Sparkles className="size-3.5 text-signal" aria-hidden="true" />
              <span className="font-mono text-xs font-semibold tabular-nums text-signal">
                {season.level}/{SEASON_PASS_LEVELS}
              </span>
            </Button>
          </div>

          {/* Компактные утилиты: на мобильных живут сверху справа, освобождая нижнюю зону большого пальца */}
          <div className="flex items-center gap-1.5 sm:hidden">
            <LanguagePopover />
            <Button
              variant="outline"
              size="icon"
              className="size-9 bg-card/88 backdrop-blur-xl"
              title={t('camSettingsTitle')}
              aria-label={t('camSettingsTitle')}
              onClick={() => renderCameraSettings(renderMainMenu)}
            >
              <Video />
            </Button>
            <div className="relative">
              <Button
                variant="outline"
                size="icon"
                className="size-9 bg-card/88 backdrop-blur-xl"
                title={unread > 0 ? `${t('changelog')} (+${unread})` : t('changelog')}
                aria-label={t('changelog')}
                onClick={() => renderChangelog(renderMainMenu)}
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
              variant="outline"
              size="icon"
              className="size-9 bg-card/88 backdrop-blur-xl"
              title={t('credits')}
              aria-label={t('credits')}
              onClick={() => renderCredits(renderMainMenu)}
            >
              <Info />
            </Button>
          </div>

          {devToolsEnabled() ? (
            <Button
              id="debug-dock"
              variant="outline"
              size="icon"
              title={`${t('debugTitle')}: ${t('restoreStats')}`}
              aria-label={t('restoreStats')}
              className="bg-card/88 backdrop-blur-xl"
              onClick={() => restoreEconomy()}
            >
              <RotateCcw className="size-4" />
            </Button>
          ) : null}
        </div>
      </header>

      {/* Низ экрана: на мобильной лопате — зона большого пальца (байк + прогресс → 2×2 тайлы → крупный «СТАРТ» в самом низу); на десктопе — 2 колонки по краям */}
      <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
        {/* Главный блок действий: на мобильных в самом низу, кнопка СТАРТ — нижний акцент под ведущий палец */}
        <Card className="flex w-full flex-col-reverse gap-2 bg-card/88 p-2.5 shadow-2xl backdrop-blur-xl sm:max-w-[320px] sm:flex-col sm:gap-1.5 sm:bg-card/84">
          <Button
            id="mm-start"
            variant="default"
            size="lg"
            className="h-14 w-full justify-between rounded-xl px-4 py-3 text-left shadow-lg active:scale-[0.98] sm:h-auto"
            onClick={startGame}
          >
            <span className="flex min-w-0 items-center gap-3">
              <Play className="size-5 shrink-0 fill-current" />
              <span className="flex min-w-0 flex-col">
                <span className="text-base font-bold leading-tight">{t('startRun')}</span>
                <span className="truncate text-[11px] font-normal text-primary-foreground/75">{biomeRouteText()}</span>
              </span>
            </span>
            <ChevronRight className="size-5 shrink-0 opacity-80 sm:size-4" />
          </Button>

          <nav className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-col sm:gap-0.5 sm:pt-0.5" aria-label={t('menu')}>
            <NavTile
              id="mm-garage"
              icon={<Wrench />}
              label={t('garage')}
              onClick={() => {
                reportDailyQuestAction('garageVisit');
                renderGarage(renderMainMenu);
              }}
            />
            <NavTile id="mm-outfit" icon={<Shirt />} label={t('outfit')} onClick={() => renderOutfit(renderMainMenu)} />
            <NavTile
              id="mm-replay"
              icon={<Film />}
              label={t('replay')}
              meta={
                savedReplays > 0 ? String(savedReplays) : !isReplayAutoSaveEnabled() ? t('gReflectionsOff') : undefined
              }
              onClick={() => {
                if (!hasReplay() && savedReplays === 0) {
                  showToast({
                    kicker: t('replay'),
                    title: t(isReplayAutoSaveEnabled() ? 'replayNoRecord' : 'replayAutoSaveOff'),
                  });
                  return;
                }
                openReplay(renderMainMenu);
              }}
            />
            <NavTile
              id="mm-achievements"
              icon={<Trophy />}
              label={t('achievements')}
              meta={`${openAchievements()}/${ACHIEVEMENTS.length}`}
              onClick={() => renderAchievements(renderMainMenu)}
            />
            <div className="col-span-2 sm:col-span-1">
              <NavTile
                id="mm-settings"
                icon={<SlidersHorizontal />}
                label={t('settings')}
                meta={graphicsLabel()}
                metaTitle={graphicsTitle}
                onClick={() => renderSettings({ crumb: t('menu'), back: renderMainMenu })}
              />
            </div>
          </nav>

          {showHandPrompt ? (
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
                    renderMainMenu();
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
                    renderMainMenu();
                  }}
                >
                  <Hand className="size-3.5" aria-hidden="true" />
                  <span>{t('handRight')}</span>
                </Button>
              </div>
            </div>
          ) : null}
        </Card>

        {/* Правая колонка (на мобильных — над главным блоком действий): квесты/сезон + карточка текущего байка + десктопный тулбар */}
        <div className="flex w-full flex-col items-stretch gap-2 sm:max-w-[320px] sm:items-end sm:gap-2.5">
          {/* Мобильная строка прогресса (квесты + сезон) в удобной зоне досягаемости */}
          <div className="grid grid-cols-2 gap-2 sm:hidden">
            <Button
              variant="outline"
              size="sm"
              title={questTitle}
              aria-label={questTitle}
              className="h-10 justify-between rounded-xl bg-card/86 px-3 shadow-sm backdrop-blur-xl"
              onClick={() => renderQuests(renderMainMenu)}
            >
              <span className="inline-flex items-center gap-1.5">
                <CalendarCheck className="size-4 text-foreground" aria-hidden="true" />
                <span className="font-mono text-xs font-semibold tabular-nums">{questsDone}/3</span>
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-muted-foreground">
                <Flame className={cn('size-3.5', quests.streak > 0 && 'text-signal')} aria-hidden="true" />
                {quests.streak}
              </span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              title={seasonTitle}
              aria-label={seasonTitle}
              data-smoke="season-pass"
              className="h-10 justify-between rounded-xl border-signal-line/70 bg-card/86 px-3 shadow-sm backdrop-blur-xl hover:border-signal"
              onClick={() => renderSeasonPass(renderMainMenu)}
            >
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="size-4 text-signal" aria-hidden="true" />
                <span className="truncate text-xs font-medium text-foreground">{t('season')}</span>
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-signal">
                {season.level}/{SEASON_PASS_LEVELS}
              </span>
            </Button>
          </div>

          <Card className="flex w-full flex-col gap-2 bg-card/86 p-2.5 shadow-xl backdrop-blur-xl sm:gap-2.5 sm:bg-card/84 sm:p-3">
            <div
              className={cn(
                'flex items-center justify-between gap-2',
                hand === 'left' && 'flex-row-reverse sm:flex-row'
              )}
            >
              <div className="flex min-w-0 items-center gap-2" title={t('chosenBike')}>
                <span
                  className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-foreground"
                  aria-hidden="true"
                >
                  <Bike className="size-4" />
                </span>
                <h2 className="m-0 truncate text-sm font-semibold tracking-tight text-foreground">{bikeName(b)}</h2>
              </div>
              <Button
                id="mm-change-bike"
                variant="secondary"
                size="sm"
                className="h-9 shrink-0 gap-1.5 rounded-lg px-2.5 sm:size-8 sm:px-0"
                title={t('changeBike')}
                aria-label={t('changeBike')}
                onClick={() => renderShop(renderMainMenu)}
              >
                <ArrowLeftRight className="size-3.5" />
                <span className="text-xs font-medium sm:hidden">{t('changeBike')}</span>
              </Button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <div
                title={`${t('speed')}: ${eff.maxSpeed} ${t('hudSpeedUnit')}${deltaSign}`}
                className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-muted/70 px-2 py-1.5"
              >
                <Gauge className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="sr-only">{t('speed')}</span>
                <span className="truncate font-mono text-xs font-semibold tabular-nums text-foreground">
                  {eff.maxSpeed}
                  {deltaSign ? <span className="text-ok">{deltaSign}</span> : null}
                </span>
              </div>
              <div
                title={`${t('tuning')}: ${eff.installedCount}/${tuningCatalog.length}`}
                className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-muted/70 px-2 py-1.5"
              >
                <Wrench className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="sr-only">{t('tuning')}</span>
                <span className="truncate font-mono text-xs font-semibold tabular-nums text-foreground">
                  {eff.installedCount}/{tuningCatalog.length}
                </span>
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

          {/* Десктопный тулбар внизу справа (на мобильных утилиты уже в шапке) */}
          <footer className="hidden w-full flex-wrap items-center justify-between gap-2 sm:flex">
            <span className="font-mono text-[11px] text-muted-foreground/80">{builtAt}</span>
            <div className="flex items-center gap-1.5">
              <LanguagePopover id="mm-language" />
              <Button
                id="mm-cam-settings"
                variant="outline"
                size="icon"
                className="bg-card/88 backdrop-blur-xl"
                title={t('camSettingsTitle')}
                aria-label={t('camSettingsTitle')}
                onClick={() => renderCameraSettings(renderMainMenu)}
              >
                <Video />
              </Button>
              <div className="relative">
                <Button
                  id="mm-changelog"
                  variant="outline"
                  size="icon"
                  className="bg-card/88 backdrop-blur-xl"
                  title={unread > 0 ? `${t('changelog')} (+${unread})` : t('changelog')}
                  aria-label={t('changelog')}
                  onClick={() => renderChangelog(renderMainMenu)}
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
                id="mm-credits"
                variant="outline"
                size="icon"
                className="bg-card/88 backdrop-blur-xl"
                title={t('credits')}
                aria-label={t('credits')}
                onClick={() => renderCredits(renderMainMenu)}
              >
                <Info />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="bg-card/88 backdrop-blur-xl"
                title={t('fullscreen')}
                aria-label={t('fullscreen')}
                onClick={toggleFullscreen}
              >
                <Maximize2 />
              </Button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}

export function renderMainMenu(): void {
  if (!replayStoreBound) {
    replayStoreBound = true;
    onReplayStoreChange(() => {
      if (G.currentScreen === 'main') renderMainMenu();
    });
  }
  registerScreenRedraw(renderMainMenu);
  leaveRun();
  resetWeather();
  resetAmbulance();
  closeShopPreview();
  resetCrash();
  endCrashCamera();
  disposeOutfitPreview();
  G.started = false;
  G.ended = false;

  showReactMain('main', <MainMenuView />);
  syncVehicleAndCameraVisibility(true);
}

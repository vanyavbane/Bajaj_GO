/* =========================================================================
 * UI: ГЛАВНОЕ МЕНЮ — REACT + SHADCN/UI (ZINC DARK)
 * -------------------------------------------------------------------------
 * Нативный дизайн shadcn/ui поверх живой 3D-сцены заезда. Повторяемые блоки
 * (плитки навигации, панель утилит, прогресс-чипы, карточка байка, выбор
 * руки) вынесены в js/ui/mainMenuParts.tsx.
 * ========================================================================= */
import {
  ChevronRight,
  Film,
  Play,
  RotateCcw,
  Shirt,
  SlidersHorizontal,
  Snowflake,
  Trophy,
  Wallet,
  Wrench,
} from 'lucide-react';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { resetAmbulance } from '../ambulance/index.js';
import { biomeRouteText } from '../biome.js';
import { endCrashCamera } from '../camera/crash.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { getBikeEffectiveStats, selectedBike } from '../catalog.js';
import { tuningCatalog } from '../catalogData.js';
import { getLatestCommit, getUnreadCommitCount } from '../changelog.js';
import { getHandedness, hasHandednessChoice } from '../controls/handedness.js';
import { resetCrash } from '../crash/index.js';
import { getDailyQuestsState, reportDailyQuestAction } from '../dailyQuests.js';
import { devToolsEnabled } from '../dev-flag.js';
import { restoreStats as restoreEconomy } from '../economy/index.js';
import { rubles } from '../engine/economy/money.js';
import { SEASON_PASS_LEVELS } from '../engine/economy/seasonPass.js';
import { ACHIEVEMENTS } from '../engine/progress/achievements.js';
import { canClaimNewYearBonus, countUniqueNewYear, NEW_YEAR_TREATS } from '../engine/world/newYear.js';
import { formatBuildDate, t } from '../i18n/index.js';
import { bikeName } from '../i18n/world.js';
import { getBikeMileage } from '../mileage.js';
import { getNewYearBag } from '../newYear/store.js';
import { openAchievements } from '../playerStats.js';
import { graphicsLabel } from '../render/graphicsLabel.js';
import { hasReplay } from '../replay/record.js';
import { isReplayAutoSaveEnabled } from '../replay/settings.js';
import { listSavedReplays, onReplayStoreChange } from '../replay/store.js';
import { flushSeasonMonthNotice, getSeasonPass, syncSeasonMonth } from '../seasonPass.js';
import { closeShopPreview } from '../shopPreview.js';
import { G } from '../state.js';
import { resetWeather } from '../environment/weather.js';
import { renderAchievements } from './achievementsScreen.js';
import { renderGarage } from './garage.js';
import { HandednessPrompt, HubBikeCard, HubProgressButtons, HubUtilityBar, NavTile } from './mainMenuParts.js';
import { disposeOutfitPreview, renderOutfit } from './outfitScreen.js';
import { renderNewYearScreen } from './newYearScreen.js';
import { timeToMidnight } from './quests.js';
import { openReplay } from './replayScreen.js';
import { startGame } from './run.js';
import { leaveRun } from './runEnd.js';
import { registerScreenRedraw, showReactMain } from './screen.js';
import { renderSettings } from './settings/index.js';
import { showToast } from './toast.js';

declare const __BUILD_TIME__: string | undefined;

let replayStoreBound = false;

function buildStamp(): string {
  const iso = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '';
  const base = iso ? formatBuildDate(iso) : t('buildDev');
  const latest = getLatestCommit();
  return latest ? `${base} · #${latest.hash}` : base;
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
  const nyBag = getNewYearBag();
  const nyUnique = countUniqueNewYear(nyBag);
  const nyCanClaim = canClaimNewYearBonus(nyBag);

  const questTitle = `${t('questsToday')}: ${questsDone}/3 · ${t('questsStreak')}: ${quests.streak} · ${timeToMidnight()}`;
  const seasonTitle = `${t('seasonPass')} ${season.level}/${SEASON_PASS_LEVELS} — ${t('seasonTooltip')}`;
  const graphicsTitle = t('graphicsMeta', { label: graphicsLabel() });
  const shortTimer = timeToMidnight().slice(0, 5);

  return (
    <div className="box-border relative flex h-full w-full flex-col justify-between gap-3 overflow-y-auto bg-gradient-to-t from-background/90 via-background/20 to-background/60 px-3.5 pt-[max(0.85rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-foreground sm:gap-4 sm:bg-gradient-to-r sm:from-background/80 sm:via-background/25 sm:to-transparent sm:p-6">
      {nyBag.enabled ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 flex justify-around px-4 pt-1 opacity-85"
        >
          {(
            [
              ['g1', 'bg-amber-300', 0.95],
              ['g2', 'bg-rose-400', 0.72],
              ['g3', 'bg-sky-300', 0.95],
              ['g4', 'bg-emerald-400', 0.72],
              ['g5', 'bg-amber-200', 0.95],
              ['g6', 'bg-rose-300', 0.72],
              ['g7', 'bg-sky-300', 0.95],
              ['g8', 'bg-amber-300', 0.72],
              ['g9', 'bg-emerald-300', 0.95],
              ['g10', 'bg-rose-400', 0.72],
            ] as const
          ).map(([id, cls, op]) => (
            <span key={id} className={`size-2 rounded-full shadow-sm ${cls}`} style={{ opacity: op }} />
          ))}
        </div>
      ) : null}
      <header className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <span className="text-xl font-bold tracking-tight text-foreground sm:text-[26px]">bajaj</span>
            <span className="rounded-md bg-primary px-1.5 py-0.5 text-[11px] font-bold tracking-tight text-primary-foreground sm:text-xs">
              GO
            </span>
          </div>

          <div
            data-morph="hub-status"
            title={t('balance')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card/88 px-2.5 shadow-sm backdrop-blur-xl sm:px-3"
          >
            <Wallet className="size-3.5 text-signal" aria-hidden="true" />
            <span className="sr-only">{t('balance')}</span>
            <strong className="font-mono text-sm font-semibold tabular-nums text-foreground">
              {rubles(G.bankPoints)}
            </strong>
          </div>

          <Button
            id="mm-newyear"
            variant="outline"
            size="sm"
            title={t('nyEventTitle')}
            onClick={() => renderNewYearScreen(renderMainMenu)}
            className="h-9 gap-1.5 border-amber-400/40 bg-card/88 px-2.5 text-xs backdrop-blur-xl hover:border-amber-300/70"
          >
            <Snowflake className="size-3.5 text-sky-300" aria-hidden="true" />
            <span className="hidden sm:inline">{t('nyMenuBtn')}</span>
            <span className="font-mono font-semibold tabular-nums text-amber-300">
              {nyUnique}/{NEW_YEAR_TREATS.length}
            </span>
            {nyCanClaim ? <span className="size-2 rounded-full bg-amber-300" aria-hidden="true" /> : null}
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          <div className="hidden items-center gap-2 sm:flex">
            <HubProgressButtons
              questsDone={questsDone}
              streak={quests.streak}
              shortTimer={shortTimer}
              questTitle={questTitle}
              seasonLevel={season.level}
              seasonClaimable={season.claimableCount}
              seasonTitle={seasonTitle}
              onReturn={renderMainMenu}
            />
          </div>

          <div className="sm:hidden">
            <HubUtilityBar compact unread={unread} onReturn={renderMainMenu} />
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

      <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
        <Card
          data-morph="hub-nav"
          className="flex w-full flex-col-reverse gap-2 bg-card/88 p-2.5 shadow-2xl backdrop-blur-xl sm:max-w-[320px] sm:flex-col sm:gap-1.5 sm:bg-card/84"
        >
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

          {showHandPrompt ? <HandednessPrompt hand={hand} onPick={renderMainMenu} /> : null}
        </Card>

        <div className="flex w-full flex-col items-stretch gap-2 sm:max-w-[320px] sm:items-end sm:gap-2.5">
          <div className="grid grid-cols-2 gap-2 sm:hidden">
            <HubProgressButtons
              compact
              questsDone={questsDone}
              streak={quests.streak}
              shortTimer={shortTimer}
              questTitle={questTitle}
              seasonLevel={season.level}
              seasonClaimable={season.claimableCount}
              seasonTitle={seasonTitle}
              onReturn={renderMainMenu}
            />
          </div>

          <HubBikeCard
            name={bikeName(b)}
            maxSpeed={eff.maxSpeed}
            deltaSign={deltaSign}
            installedCount={eff.installedCount}
            tuningTotal={tuningCatalog.length}
            mileage={mileage}
            hand={hand}
            onReturn={renderMainMenu}
          />

          <footer className="hidden w-full flex-wrap items-center justify-between gap-2 sm:flex">
            <span className="font-mono text-[11px] text-muted-foreground/80">{builtAt}</span>
            <HubUtilityBar unread={unread} onReturn={renderMainMenu} />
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

  syncSeasonMonth();
  flushSeasonMonthNotice();
  showReactMain('main', <MainMenuView />);
  syncVehicleAndCameraVisibility(true);
}

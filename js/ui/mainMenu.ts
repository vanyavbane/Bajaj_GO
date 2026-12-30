/* =========================================================================
 * UI: ГЛАВНОЕ МЕНЮ
 * -------------------------------------------------------------------------
 * Центр всех экранов: отсюда заезд, магазин, экипировка, реплей, достижения
 * и настройки. Внизу справа — кнопка с флагом текущего языка (быстрый выбор),
 * камера, разработчики и полноэкранный режим. Остальные экраны о меню не знают.
 * ========================================================================= */

import { button, chip, type Html, html, hubBike, hubItem, hubScreen, hubStart, iconButton } from '@bajajgo/design';
import { resetAmbulance } from '../ambulance/index.js';
import { biomeRouteText } from '../biome.js';
import { endCrashCamera } from '../camera/crash.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { renderCameraSettings } from '../camera/settings.js';
import { getBikeEffectiveStats, selectedBike } from '../catalog.js';
import { tuningCatalog } from '../catalogData.js';
import { getLatestCommit, getUnreadCommitCount } from '../changelog.js';
import { resetCrash } from '../crash/index.js';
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
import { registerScreenRedraw, showScreen } from './screen.js';
import { renderSeasonPass } from './seasonPassScreen.js';
import { renderSettings } from './settings/index.js';
import { renderShop } from './shop.js';
import { showToast } from './toast.js';

declare const __BUILD_TIME__: string | undefined;

function buildStamp(): string {
  const iso = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '';
  const base = iso ? formatBuildDate(iso) : t('buildDev');
  const latest = getLatestCommit();
  return latest ? `${base} · #${latest.hash}` : base;
}

function changelogTool(): Html {
  const unread = getUnreadCommitCount();
  const label = unread > 0 ? `${t('changelog')} (+${unread})` : t('changelog');
  return html`<div class="mm-changelog-wrap">
    ${iconButton({
      id: 'mm-changelog',
      icon: 'journal-text',
      title: label,
      onClick: () => renderChangelog(renderMainMenu),
    })}
    ${unread > 0 ? html`<span class="mm-changelog-badge" aria-hidden="true">${unread}</span>` : ''}
  </div>`;
}

let langPickerOpen = false;
let replayStoreBound = false;

function languageTools(): Html {
  const current = LOCALES.find((l) => l.code === getLocale()) ?? LOCALES[0];
  const picker = langPickerOpen
    ? html`<div class="mm-lang-pop" role="dialog" aria-label=${t('selectLanguage')}>
        <div class="mm-lang-list">
          ${LOCALES.map(
            (l) => html`<button
              type="button"
              class="mm-lang-opt ${l.code === current.code ? 'on' : ''}"
              aria-current=${l.code === current.code ? 'true' : undefined}
              @click=${() => {
                langPickerOpen = false;
                setAppLocale(l.code);
              }}
            >
              <span class="mm-lang-flag" aria-hidden="true">${l.flag}</span>
              <span class="mm-lang-name">${l.endonym}</span>
              <span class="mm-lang-check" aria-hidden="true">${l.code === current.code ? '✓' : ''}</span>
            </button>`
          )}
        </div>
      </div>`
    : '';
  return html`<div class="mm-lang-wrap">
    ${picker}
    <wa-button
      variant="neutral"
      appearance="filled-outlined"
      size="m"
      class="ds-icon-button mm-lang-trigger ${langPickerOpen ? 'on' : ''}"
      id="mm-language"
      title=${t('languageTitle')}
      aria-label=${t('languageTitle')}
      aria-expanded=${langPickerOpen ? 'true' : 'false'}
      @click=${() => {
        langPickerOpen = !langPickerOpen;
        renderMainMenu();
      }}
      ><span class="mm-lang-flag mm-lang-flag-current" aria-hidden="true">${current.flag}</span></wa-button
    >
  </div>`;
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

  const b = selectedBike();
  const eff = getBikeEffectiveStats(b.id);
  const deltaSign = eff.speedDelta > 0 ? ` (+${eff.speedDelta})` : '';
  const mileage = getBikeMileage(b.id);
  const season = getSeasonPass();
  const builtAt = buildStamp();

  showScreen(
    'main',
    'main',
    hubScreen({
      start: hubStart({ id: 'mm-start', label: t('startRun'), sub: biomeRouteText(), onClick: startGame }),
      items: [
        hubItem({
          id: 'mm-garage',
          index: 1,
          label: t('garage'),
          onClick: () => {
            reportDailyQuestAction('garageVisit');
            renderGarage(renderMainMenu);
          },
        }),
        hubItem({ id: 'mm-outfit', index: 2, label: t('outfit'), onClick: () => renderOutfit(renderMainMenu) }),
        hubItem({
          id: 'mm-replay',
          index: 3,
          label: t('replay'),
          meta:
            listSavedReplays().length > 0
              ? String(listSavedReplays().length)
              : !isReplayAutoSaveEnabled()
                ? t('gReflectionsOff')
                : undefined,
          onClick: () => {
            if (!hasReplay() && listSavedReplays().length === 0) {
              showToast({
                kicker: t('replay'),
                title: t(isReplayAutoSaveEnabled() ? 'replayNoRecord' : 'replayAutoSaveOff'),
              });
              return;
            }
            openReplay(renderMainMenu);
          },
        }),
        hubItem({
          id: 'mm-quests',
          index: 4,
          label: t('questsTitle'),
          meta: (() => {
            const s = getDailyQuestsState();
            const claimable = s.quests.filter((q) => q.completed && !q.claimed).length;
            return claimable > 0 ? `+${claimable}` : `${s.quests.filter((q) => q.completed).length}/3`;
          })(),
          onClick: () => renderQuests(renderMainMenu),
        }),
        hubItem({
          id: 'mm-achievements',
          index: 5,
          label: t('achievements'),
          meta: `${openAchievements()} / ${ACHIEVEMENTS.length}`,
          onClick: () => renderAchievements(renderMainMenu),
        }),
        hubItem({
          id: 'mm-settings',
          index: 6,
          label: t('settings'),
          meta: t('graphicsMeta', { label: graphicsLabel() }),
          onClick: () => renderSettings({ crumb: t('menu'), back: renderMainMenu }),
        }),
      ],
      status: [
        chip({ label: t('balance'), value: rubles(G.bankPoints) }),
        (() => {
          const s = getDailyQuestsState();
          const done = s.quests.filter((q) => q.completed).length;
          return button({
            variant: 'compact',
            icon: 'journal-text',
            label: `${t('questsToday')} · ${t('questsStreak')} ${s.streak} · ${done}/3 · ${timeToMidnight()}`,
            onClick: () => renderQuests(renderMainMenu),
          });
        })(),
        html`<div class="mm-side">
          <button type="button" class="mm-season" title=${t('seasonTooltip')} @click=${() => renderSeasonPass(renderMainMenu)}>
            <span class="mm-season-tag">${t('season')}</span>
            <span class="mm-season-label">${t('seasonPass')}</span>
            <b class="mm-season-level">${season.level}/${SEASON_PASS_LEVELS}</b>
          </button>
          ${
            devToolsEnabled()
              ? html`<div class="mm-debug" id="debug-dock">
                  <div class="debug-dock-title">${t('debugTitle')}</div>
                  ${button({ variant: 'compact', label: t('restoreStats'), onClick: () => restoreEconomy() })}
                </div>`
              : ''
          }
        </div>`,
      ],
      bike: hubBike({
        title: t('chosenBike'),
        change: t('changeBike'),
        name: bikeName(b),
        linkId: 'mm-change-bike',
        onChange: () => renderShop(renderMainMenu),
        facts: [
          [t('speed'), `${eff.maxSpeed} ${t('hudSpeedUnit')}${deltaSign}`],
          [t('tuning'), `${eff.installedCount} / ${tuningCatalog.length}`],
          [t('mileage'), mileage > 0 ? runDistance(mileage / 1000) : '—'],
        ],
      }),
      footer: builtAt,
      tools: [
        languageTools(),
        iconButton({
          id: 'mm-cam-settings',
          icon: 'camera-video',
          title: t('camSettingsTitle'),
          onClick: () => renderCameraSettings(renderMainMenu),
        }),
        changelogTool(),
        iconButton({
          id: 'mm-credits',
          icon: 'info-circle',
          title: t('credits'),
          onClick: () => renderCredits(renderMainMenu),
        }),
        iconButton({ icon: 'arrows-fullscreen', title: t('fullscreen'), onClick: toggleFullscreen }),
      ],
    })
  );

  syncVehicleAndCameraVisibility(true);
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

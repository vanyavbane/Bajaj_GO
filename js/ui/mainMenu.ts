/* =========================================================================
 * UI: ГЛАВНОЕ МЕНЮ
 * -------------------------------------------------------------------------
 * Центр всех экранов: отсюда заезд, магазин, экипировка, достижения
 * и настройки. Остальные экраны возвращаются сюда через renderMainMenu.
 * ========================================================================= */
import { chip, hubBike, hubItem, hubScreen, hubStart, iconButton } from '@bajajgo/design';
import { debugRestorePanel } from '../debug.js';
import { rubles, runDistance } from '../engine/economy/money.js';
import { endCrashCamera } from '../camera/crash.js';
import { resetCrash } from '../crash/index.js';
import { G } from '../state.js';
import { renderAchievements } from './achievementsScreen.js';
import { disposeOutfitPreview, renderOutfit } from './outfitScreen.js';
import { startGame } from './run.js';
import { renderSeasonPass } from './seasonPassScreen.js';
import { renderSettings } from './settings/index.js';
import { showScreen } from './screen.js';
import { renderShop } from './shop.js';
import { creditSeasonPassDistance, getSeasonPass } from '../seasonPass.js';
import { biomeRouteText, hideBiomeBanner } from '../biome.js';
import { resetAmbulance } from '../ambulance/index.js';
import { creditRunBiomeDistance, getPlayerStats, savePlayerStats } from '../playerStats.js';
import { creditRunMileage, getBikeMileage } from '../mileage.js';
import { clearFeed, resetSlowMo } from '../effects.js';
import { getBikeEffectiveStats, selectedBike, tuningCatalog } from '../catalog.js';
import { stopTilt } from '../controls/tilt.js';
import { resetWeather } from '../weather.js';
import { devToolsEnabled } from '../dev-flag.js';
import { restoreStats as restoreEconomy } from '../economy/index.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { renderCameraSettings } from '../camera/settings.js';
import { closeShopPreview } from '../shopPreview.js';
import { graphicsLabel } from '../graphics.js';

declare const __BUILD_TIME__: string | undefined;

const $ = G.$;

/** Подпись сборки: время сборки Vite или «сборка dev». */
const builtAt = buildStamp();

function buildStamp(): string {
  const iso = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '';
  if (!iso) return 'сборка dev';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'сборка dev';
  const text = date.toLocaleString('ru', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `сборка ${text}`;
}

export function renderMainMenu(): void {
  // Пробег заезда дописывается в счётчик выбранного мотоцикла и на выходе
  // в меню, и в аварии: оба пути ведут сюда.
  creditRunMileage();
  creditRunBiomeDistance();
  creditSeasonPassDistance();
  savePlayerStats(true);
  closeShopPreview();
  resetCrash();
  endCrashCamera();
  disposeOutfitPreview();
  G.currentScreen = 'main';
  G.started = false;
  G.ended = false;
  stopTilt();
  $('hud').hidden = true;
  $('tp-hud').hidden = true;
  $('controls').hidden = true;
  $('jump-live').hidden = true;
  $('badge-beam').hidden = true;
  $('badge-oncoming').hidden = true;
  hideBiomeBanner();
  clearFeed();
  resetSlowMo();
  resetWeather();
  resetAmbulance();
  G.audio.stopRun();

  const b = selectedBike();
  const eff = getBikeEffectiveStats(b.id);
  const deltaSign = eff.speedDelta > 0 ? ` (+${eff.speedDelta})` : '';
  const mileage = getBikeMileage(b.id);
  const pStats = getPlayerStats();
  const achList: Array<{ level?: number }> = Array.isArray(pStats.achievements) ? pStats.achievements : [];
  const achOpen = achList.filter((a) => (Number(a.level) || 0) > 0).length;
  const season = getSeasonPass();

  showScreen(
    'main',
    hubScreen({
      start: hubStart({ id: 'mm-start', label: 'Начать заезд', sub: biomeRouteText() }),
      items: [
        hubItem({ id: 'mm-outfit', index: 1, label: 'Экипировка' }),
        hubItem({
          id: 'mm-achievements',
          index: 2,
          label: 'Достижения',
          meta: achList.length ? `${achOpen} / ${achList.length}` : '',
        }),
        hubItem({
          id: 'mm-settings',
          index: 3,
          label: 'Настройки',
          meta: `графика: ${String(graphicsLabel || '').toLowerCase()}`,
        }),
      ].join(''),
      status:
        chip({ id: 'bank', label: 'Баланс', value: rubles(G.bankPoints) }) +
        `<div class="mm-side">
          <button type="button" class="mm-season" id="mm-season" title="Сезонный пропуск: 21 уровень за пробег">
            <span class="mm-season-tag">Сезон</span>
            <span class="mm-season-label">Сезонный пропуск</span>
            <b class="mm-season-level">${season ? `${season.level}/${21}` : '21'}</b>
          </button>
          ${debugRestorePanel()}
        </div>`,
      bike: hubBike({
        name: b.name,
        linkId: 'mm-change-bike',
        facts: [
          ['Скорость', `${eff.maxSpeed} км/ч${deltaSign}`],
          ['Тюнинг', `${eff.installedCount} / ${tuningCatalog.length}`],
          ['Пробег', mileage > 0 ? runDistance(mileage / 1000) : '—'],
        ],
      }),
      footer: builtAt,
      tools: [
        iconButton({
          id: 'mm-cam-settings',
          icon: 'camera-video',
          title: 'Настройки камеры от первого лица (FOV, высота)',
        }),
        iconButton({ id: 'mm-fs-btn', icon: 'arrows-fullscreen', title: 'Полный экран' }),
      ].join(''),
    })
  );

  syncVehicleAndCameraVisibility(true);

  $('mm-start').addEventListener('click', startGame);
  $('mm-change-bike').addEventListener('click', renderShop);
  $('mm-outfit').addEventListener('click', renderOutfit);
  $('mm-achievements').addEventListener('click', renderAchievements);
  $('mm-season').addEventListener('click', renderSeasonPass);
  const restoreStats = document.getElementById('debug-restore-stats');
  if (restoreStats) {
    restoreStats.addEventListener('click', () => {
      if (devToolsEnabled()) restoreEconomy();
    });
  }
  $('mm-settings').addEventListener('click', () => renderSettings('graphics', 'menu'));
  $('mm-cam-settings').addEventListener('click', () => {
    renderCameraSettings(renderMainMenu);
  });
  $('mm-fs-btn').addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });
}

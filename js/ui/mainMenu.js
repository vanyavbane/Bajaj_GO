/* =========================================================================
 * UI: ГЛАВНОЕ МЕНЮ
 * -------------------------------------------------------------------------
 * Центр всех экранов: отсюда заезд, магазин, экипировка, достижения
 * и настройки. Остальные экраны возвращаются сюда через G.renderMainMenu.
 * ========================================================================= */
import { chip, hubBike, hubItem, hubScreen, hubStart, iconButton } from '@bajajgo/design';
import { debugRestorePanel } from '../debug.js';
import { rubles, runDistance } from '../engine/economy/money.js';
import { G } from '../state.js';
import { renderAchievements } from './achievementsScreen.js';
import { disposeOutfitPreview, renderOutfit } from './outfitScreen.js';
import { startGame } from './run.js';
import { renderSeasonPass } from './seasonPassScreen.js';
import { renderSettings } from './settings/index.js';
import { showScreen } from './screen.js';
import { renderShop } from './shop.js';
import { creditSeasonPassDistance } from '../seasonPass.js';
import { hideBiomeBanner } from '../biome.js';
import { resetAmbulance } from '../ambulance/index.js';

const $ = G.$;

/** Подпись сборки: время сборки Vite или «сборка dev». */
export const builtAt = buildStamp();

function buildStamp() {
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

export function renderMainMenu() {
  // Пробег заезда дописывается в счётчик выбранного мотоцикла и на выходе
  // в меню, и в аварии: оба пути ведут сюда.
  if (G.creditRunMileage) G.creditRunMileage();
  if (G.creditRunBiomeDistance) G.creditRunBiomeDistance();
  creditSeasonPassDistance();
  if (G.savePlayerStats) G.savePlayerStats(true);
  if (G.closeShopPreview) G.closeShopPreview();
  disposeOutfitPreview();
  G.currentScreen = 'main';
  G.started = false;
  G.ended = false;
  if (G.stopTilt) G.stopTilt();
  $('hud').hidden = true;
  $('tp-hud').hidden = true;
  $('controls').hidden = true;
  $('jump-live').hidden = true;
  $('badge-beam').hidden = true;
  $('badge-oncoming').hidden = true;
  hideBiomeBanner();
  if (G.clearFeed) G.clearFeed();
  G.resetSlowMo();
  if (G.resetWeather) G.resetWeather();
  resetAmbulance();
  if (G.audio) G.audio.stopRun();

  const b = G.selectedBike();
  const eff = G.getBikeEffectiveStats(b.id);
  const deltaSign = eff.speedDelta > 0 ? ` (+${eff.speedDelta})` : '';
  const mileage = G.getBikeMileage ? G.getBikeMileage(b.id) : 0;
  const pStats = G.getPlayerStats ? G.getPlayerStats() : {};
  const achList = Array.isArray(pStats.achievements) ? pStats.achievements : [];
  const achOpen = achList.filter((a) => (Number(a.level) || 0) > 0).length;
  const season = G.getSeasonPass ? G.getSeasonPass() : null;

  showScreen('main', hubScreen({
    start: hubStart({ id: 'mm-start', label: 'Начать заезд', sub: G.biomeRouteText ? G.biomeRouteText() : '' }),
    items: [
      hubItem({ id: 'mm-outfit', index: 1, label: 'Экипировка' }),
      hubItem({ id: 'mm-achievements', index: 2, label: 'Достижения', meta: achList.length ? `${achOpen} / ${achList.length}` : '' }),
      hubItem({ id: 'mm-settings', index: 3, label: 'Настройки', meta: `графика: ${String(G.graphicsLabel || '').toLowerCase()}`, metaOn: G.graphics.preset === 'sharp' })
    ].join(''),
    status: chip({ id: 'bank', label: 'Баланс', value: rubles(G.bankPoints) })
      + `<div class="mm-side">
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
        ['Тюнинг', `${eff.installedCount} / ${G.tuningCatalog.length}`],
        ['Пробег', mileage > 0 ? runDistance(mileage / 1000) : '—']
      ]
    }),
    footer: builtAt,
    tools: [
      iconButton({ id: 'mm-cam-settings', icon: 'camera-video', title: 'Настройки камеры от первого лица (FOV, высота)' }),
      iconButton({ id: 'mm-fs-btn', icon: 'arrows-fullscreen', title: 'Полный экран' })
    ].join('')
  }));

  G.syncVehicleAndCameraVisibility(true);

  $('mm-start').addEventListener('click', startGame);
  $('mm-change-bike').addEventListener('click', renderShop);
  $('mm-outfit').addEventListener('click', renderOutfit);
  $('mm-achievements').addEventListener('click', renderAchievements);
  $('mm-season').addEventListener('click', renderSeasonPass);
  const restoreStats = document.getElementById('debug-restore-stats');
  if (restoreStats) {
    restoreStats.addEventListener('click', () => {
      if (G.debugRestoreStats) G.debugRestoreStats();
    });
  }
  $('mm-settings').addEventListener('click', () => renderSettings('graphics', 'menu'));
  $('mm-cam-settings').addEventListener('click', () => {
    G.renderCameraSettings(renderMainMenu);
  });
  $('mm-fs-btn').addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });
}

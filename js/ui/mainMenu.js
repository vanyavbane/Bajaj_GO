/* =========================================================================
 * UI: ГЛАВНОЕ МЕНЮ
 * -------------------------------------------------------------------------
 * Центр всех экранов: отсюда заезд, магазин, экипировка, достижения
 * и настройки. Остальные экраны возвращаются сюда через G.renderMainMenu.
 * ========================================================================= */
import { button, currency, iconButton, menuScreen } from '@bajajgo/design';
import { rubles } from '../engine/economy/money.js';
import { G } from '../state.js';
import { renderAchievements } from './achievementsScreen.js';
import { disposeOutfitPreview, renderOutfit } from './outfitScreen.js';
import { startGame } from './run.js';
import { renderSettings } from './settings/index.js';
import { renderShop } from './shop.js';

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
  if (G.hideBiomeBanner) G.hideBiomeBanner();
  if (G.clearFeed) G.clearFeed();
  G.resetSlowMo();
  if (G.resetWeather) G.resetWeather();
  if (G.audio) G.audio.stopRun();

  const overlay = $('overlay');
  overlay.style.display = 'block';
  overlay.className = 'mode-main';

  const b = G.selectedBike();
  const eff = G.getBikeEffectiveStats(b.id);
  const deltaSign = eff.speedDelta > 0 ? `+${eff.speedDelta}` : (eff.speedDelta < 0 ? `${eff.speedDelta}` : '');

  const badge = `Выбран: <b>${b.name}</b> · <b>${eff.maxSpeed} км/ч</b>${deltaSign ? ` (${deltaSign})` : ''} (${b.typeLabel})`;
  overlay.innerHTML = menuScreen({
    badge,
    biome: G.biomeMenuMarkup ? G.biomeMenuMarkup() : '',
    actions: [
      button({ id: 'mm-start', variant: 'primary', icon: 'play-fill', label: 'Начать заезд' }),
      button({ id: 'mm-shop', icon: 'cart3', label: 'Магазин мотоциклов', trail: `${G.bikeCatalog.length} ед.` }),
      button({ id: 'mm-outfit', icon: 'backpack', label: 'Экипировка' }),
      button({ id: 'mm-achievements', icon: 'trophy', label: 'Достижения' }),
      button({
        id: 'mm-settings',
        icon: 'gear',
        label: 'Настройки',
        trail: G.graphicsLabel,
        trailOn: G.graphics.preset === 'sharp'
      })
    ].join(''),
    balance: currency({ id: 'bank', label: 'Баланс', value: rubles(G.bankPoints) }),
    footer: `bajaj GO · Voxel Traffic & Jump Simulator · Game by a fan · ${builtAt}`,
    tools: [
      iconButton({ id: 'mm-cam-settings', icon: 'camera-video', title: 'Настройки камеры от первого лица (FOV, высота)' }),
      iconButton({ id: 'mm-fs-btn', icon: 'arrows-fullscreen', title: 'Полный экран' })
    ].join('')
  });

  G.syncVehicleAndCameraVisibility(true);

  $('mm-start').addEventListener('click', startGame);
  $('mm-shop').addEventListener('click', renderShop);
  $('mm-outfit').addEventListener('click', renderOutfit);
  $('mm-achievements').addEventListener('click', renderAchievements);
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

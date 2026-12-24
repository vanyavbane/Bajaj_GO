/* =========================================================================
 * UI: ГЛАВНОЕ МЕНЮ
 * -------------------------------------------------------------------------
 * Центр всех экранов: отсюда заезд, магазин, экипировка, достижения
 * и настройки. Остальные экраны о меню не знают: «назад» им передают.
 * ========================================================================= */
import { button, chip, html, hubBike, hubItem, hubScreen, hubStart, iconButton } from '@bajajgo/design';
import { resetAmbulance } from '../ambulance/index.js';
import { biomeRouteText } from '../biome.js';
import { endCrashCamera } from '../camera/crash.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { renderCameraSettings } from '../camera/settings.js';
import { getBikeEffectiveStats, selectedBike } from '../catalog.js';
import { tuningCatalog } from '../catalogData.js';
import { resetCrash } from '../crash/index.js';
import { devToolsEnabled } from '../dev-flag.js';
import { restoreStats as restoreEconomy } from '../economy/index.js';
import { rubles, runDistance } from '../engine/economy/money.js';
import { SEASON_PASS_LEVELS } from '../engine/economy/seasonPass.js';
import { ACHIEVEMENTS } from '../engine/progress/achievements.js';
import { getBikeMileage } from '../mileage.js';
import { openAchievements } from '../playerStats.js';
import { graphicsLabel } from '../render/graphicsState.js';
import { getSeasonPass } from '../seasonPass.js';
import { closeShopPreview } from '../shopPreview.js';
import { G } from '../state.js';
import { setAppLocale, getLocale, localeInfo } from '../i18n/index.js';
import { resetWeather } from '../weather.js';
import { renderAchievements } from './achievementsScreen.js';
import { disposeOutfitPreview, renderOutfit } from './outfitScreen.js';
import { startGame } from './run.js';
import { leaveRun } from './runEnd.js';
import { showScreen } from './screen.js';
import { renderSeasonPass } from './seasonPassScreen.js';
import { renderSettings } from './settings/index.js';
import { renderShop } from './shop.js';

declare const __BUILD_TIME__: string | undefined;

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

  showScreen(
    'main',
    'main',
    hubScreen({
      start: hubStart({ id: 'mm-start', label: 'Начать заезд', sub: biomeRouteText(), onClick: startGame }),
      items: [
        hubItem({ id: 'mm-outfit', index: 1, label: 'Экипировка', onClick: () => renderOutfit(renderMainMenu) }),
        hubItem({
          id: 'mm-achievements',
          index: 2,
          label: 'Достижения',
          meta: `${openAchievements()} / ${ACHIEVEMENTS.length}`,
          onClick: () => renderAchievements(renderMainMenu),
        }),
        hubItem({
          id: 'mm-settings',
          index: 3,
          label: 'Настройки',
          meta: `графика: ${String(graphicsLabel || '').toLowerCase()}`,
          onClick: () => renderSettings({ crumb: 'Меню', back: renderMainMenu }),
        }),
      ],
      status: [
        chip({ label: 'Баланс', value: rubles(G.bankPoints) }),
        html`<div class="mm-side">
          <button type="button" class="mm-season" title="Сезонный пропуск: 21 уровень за пробег" @click=${() => renderSeasonPass(renderMainMenu)}>
            <span class="mm-season-tag">Сезон</span>
            <span class="mm-season-label">Сезонный пропуск</span>
            <b class="mm-season-level">${season.level}/${SEASON_PASS_LEVELS}</b>
          </button>
          ${
            devToolsEnabled()
              ? html`<div class="mm-debug" id="debug-dock">
                  <div class="debug-dock-title">ОТЛАДКА</div>
                  ${button({ variant: 'compact', label: 'Восстановить статы', onClick: () => restoreEconomy() })}
                </div>`
              : ''
          }
        </div>`,
      ],
      bike: hubBike({
        name: b.name,
        linkId: 'mm-change-bike',
        onChange: () => renderShop(renderMainMenu),
        facts: [
          ['Скорость', `${eff.maxSpeed} км/ч${deltaSign}`],
          ['Тюнинг', `${eff.installedCount} / ${tuningCatalog.length}`],
          ['Пробег', mileage > 0 ? runDistance(mileage / 1000) : '—'],
        ],
      }),
      footer: builtAt,
      tools: [
        iconButton({
          id: 'mm-language',
          icon: 'globe-alt',
          title: t('language'),
          onClick: () => renderLanguage(),
        }),
        iconButton({
          icon: 'camera-video',
          title: 'Настройки камеры от первого лица (FOV, высота)',
          onClick: () => renderCameraSettings(renderMainMenu),
        }),
        iconButton({ icon: 'arrows-fullscreen', title: 'Полный экран', onClick: toggleFullscreen }),
      ],
    })
  );

  syncVehicleAndCameraVisibility(true);
}

/** Отрисовка попапа выбора языка */
function renderLanguage(): void {
  const locale = getLocale();
  showScreen(
    'language-picker',
    'pause',
    hubScreen({
      start: hubStart({
        id: 'lang-start',
        label: t('selectLanguage'),
        onClick: () => {},
      }),
      items: [
        ...LOCALES.map((info) => {
          const active = info.code === locale;
          return hubItem({
            id: `lang-${info.code}`,
            index: LOCALES.indexOf(info),
            label: `${info.flag} ${info.endonym}`,
            meta: active ? t('selected') : '',
            onClick: () => setAppLocale(info.code as any),
          });
        }),
      ],
      status: [],
    })
  );
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

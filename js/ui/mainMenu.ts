/* =========================================================================
 * UI: ГЛАВНОЕ МЕНЮ
 * -------------------------------------------------------------------------
 * Центр всех экранов: отсюда заезд, магазин, экипировка, достижения
 * и настройки. Внизу справа — кнопка с флагом текущего языка (быстрый выбор),
 * камера и полноэкранный режим. Остальные экраны о меню не знают.
 * ========================================================================= */

import {
  button,
  chip,
  field,
  type Html,
  html,
  hubBike,
  hubItem,
  hubScreen,
  hubStart,
  iconButton,
  nothing,
  pair,
  sheet,
  slider,
} from '@bajajgo/design';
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
import { formatBuildDate, getLocale, LOCALES, setAppLocale, t } from '../i18n/index.js';
import { bikeName } from '../i18n/world.js';
import { getBikeMileage } from '../mileage.js';
import { openAchievements } from '../playerStats.js';
import { graphicsLabel } from '../render/graphicsLabel.js';
import type { ReplayCameraMode } from '../replay/cameras.js';
import {
  getReplayCameraDistance,
  getReplayCameraMode,
  resetReplayCameras,
  setFpvStickInputs,
  setReplayCameraDistance,
  setReplayCameraMode,
  setReplayFov,
} from '../replay/cameras.js';
import {
  getPlaybackSpeed,
  getReplayDuration,
  getReplayTime,
  isPaused,
  seekReplay,
  setReplaySpeed,
  startReplay,
  stopReplay,
  togglePause,
} from '../replay/playback.js';
import { hasReplay } from '../replay/record.js';
import { getSeasonPass } from '../seasonPass.js';
import { closeShopPreview } from '../shopPreview.js';
import { G } from '../state.js';
import { resetWeather } from '../weather.js';
import { renderAchievements } from './achievementsScreen.js';
import { renderCredits } from './creditsScreen.js';
import { disposeOutfitPreview, renderOutfit } from './outfitScreen.js';
import { startGame } from './run.js';
import { leaveRun } from './runEnd.js';
import { hideScreen, registerScreenRedraw, showScreen } from './screen.js';
import { renderSeasonPass } from './seasonPassScreen.js';
import { renderSettings } from './settings/index.js';
import { renderShop } from './shop.js';
import { showToast } from './toast.js';

declare const __BUILD_TIME__: string | undefined;

function buildStamp(): string {
  const iso = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '';
  return iso ? formatBuildDate(iso) : t('buildDev');
}

let langPickerOpen = false;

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
        hubItem({ id: 'mm-outfit', index: 1, label: t('outfit'), onClick: () => renderOutfit(renderMainMenu) }),
        hubItem({
          id: 'mm-replay',
          index: 2,
          label: t('replay'),
          onClick: () => {
            if (!hasReplay()) {
              showToast({ kicker: t('replay'), title: t('replayNoRecord') });
              return;
            }
            openReplay();
          },
        }),
        hubItem({
          id: 'mm-achievements',
          index: 3,
          label: t('achievements'),
          meta: `${openAchievements()} / ${ACHIEVEMENTS.length}`,
          onClick: () => renderAchievements(renderMainMenu),
        }),
        hubItem({
          id: 'mm-settings',
          index: 4,
          label: t('settings'),
          meta: t('graphicsMeta', { label: graphicsLabel() }),
          onClick: () => renderSettings({ crumb: t('menu'), back: renderMainMenu }),
        }),
      ],
      status: [
        chip({ label: t('balance'), value: rubles(G.bankPoints) }),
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

/* =========================================================================
 * Реплей: оверлей воспроизведения записанного заезда.
 * -------------------------------------------------------------------------
 * Само воспроизведение идёт в игровом цикле (js/loop/index.ts), а здесь —
 * только интерфейс: шесть камер, включая FPV-дрон на двух стиках, угол
 * обзора, дистанция, таймлайн, пауза и скорость. При выходе всё сбрасывается.
 * ========================================================================= */

let replayUiHidden = false;
let replayTimelineTimer: ReturnType<typeof setInterval> | null = null;
let timelineDragging = false;
let replayFov = 100;
let restoreBtn: HTMLButtonElement | null = null;
const fpvState = { moveX: 0, moveZ: 0, lift: 0, turnX: 0, lookY: 0 };

/** Секунды → «м:сс». */
function formatReplayTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function resetFpvState(): void {
  Object.assign(fpvState, { moveX: 0, moveZ: 0, lift: 0, turnX: 0, lookY: 0 });
}

function endTimelineDrag(): void {
  timelineDragging = false;
  window.removeEventListener('pointerup', endTimelineDrag);
  window.removeEventListener('pointercancel', endTimelineDrag);
}

function startTimelineDrag(): void {
  timelineDragging = true;
  window.addEventListener('pointerup', endTimelineDrag);
  window.addEventListener('pointercancel', endTimelineDrag);
}

/** Вход в реплей из меню: сброс камер и запуск воспроизведения. */
function openReplay(): void {
  resetReplayCameras();
  replayFov = 100;
  resetFpvState();
  replayUiHidden = false;
  if (!startReplay()) {
    showToast({ kicker: t('replay'), title: t('replayNoRecord') });
    return;
  }
  renderReplayOverlay();
}

/** Переместить ручку таймлайна и подпись времени на текущий момент. */
function syncReplayTimeline(): void {
  const range = document.getElementById('replay-timeline') as { value: number } | null;
  if (range) range.value = getReplayTime();
  const label = document.getElementById('replay-tl-time');
  if (label) label.textContent = formatReplayTime(getReplayTime());
}

/** Ручная перемотка: переместить воспроизведение на позицию ручки. */
function onTimelineInput(event: Event): void {
  const range = event.currentTarget as unknown as { value: number };
  seekReplay(range.value);
  const label = document.getElementById('replay-tl-time');
  if (label) label.textContent = formatReplayTime(range.value);
}

/** Виртуальный стик: ручка двигается указателем, значения нормализуются в −1..1. */
function stickPad(kind: 'move' | 'turn'): Html {
  return html`<div
    class="replay-fpv-pad"
    data-stick=${kind}
    @pointerdown=${onStickDown}
    @pointermove=${onStickMove}
    @pointerup=${onStickUp}
    @pointercancel=${onStickUp}
  >
    <div class="replay-fpv-knob"></div>
  </div>`;
}

function onStickDown(event: PointerEvent): void {
  const pad = event.currentTarget as HTMLElement;
  pad.setPointerCapture(event.pointerId);
  updateStick(pad, event);
}

function onStickMove(event: PointerEvent): void {
  const pad = event.currentTarget as HTMLElement;
  if (!pad.hasPointerCapture(event.pointerId)) return;
  updateStick(pad, event);
}

function onStickUp(event: PointerEvent): void {
  const pad = event.currentTarget as HTMLElement;
  if (pad.hasPointerCapture(event.pointerId)) pad.releasePointerCapture(event.pointerId);
  if (pad.dataset.stick === 'move') {
    fpvState.moveX = 0;
    fpvState.moveZ = 0;
  } else {
    fpvState.turnX = 0;
    fpvState.lookY = 0;
  }
  const knob = pad.querySelector('.replay-fpv-knob');
  if (knob instanceof HTMLElement) knob.style.transform = '';
  setFpvStickInputs({ ...fpvState });
}

function updateStick(pad: HTMLElement, event: PointerEvent): void {
  const rect = pad.getBoundingClientRect();
  const maxR = Math.max(rect.width / 2 - 10, 1);
  let dx = event.clientX - (rect.left + rect.width / 2);
  let dy = event.clientY - (rect.top + rect.height / 2);
  const len = Math.hypot(dx, dy);
  if (len > maxR) {
    dx = (dx / len) * maxR;
    dy = (dy / len) * maxR;
  }
  if (pad.dataset.stick === 'move') {
    fpvState.moveX = dx / maxR;
    fpvState.moveZ = -dy / maxR; // ось y экрана направлена вниз
  } else {
    fpvState.turnX = dx / maxR;
    fpvState.lookY = -dy / maxR; // вверх по экрану — взгляд вверх
  }
  const knob = pad.querySelector('.replay-fpv-knob');
  if (knob instanceof HTMLElement) knob.style.transform = `translate(${dx}px, ${dy}px)`;
  setFpvStickInputs({ ...fpvState });
}

function setLift(v: number): void {
  fpvState.lift = v;
  setFpvStickInputs({ ...fpvState });
}

/** Управление FPV-дроном: левый стик (полёт), правый (обзор) и пружинящие кнопки высоты. */
function fpvControls(): Html {
  return html`
    <div class="replay-fpv-row">
      ${stickPad('move')}
      <div class="replay-fpv-lift">
        <button
          type="button"
          class="replay-lift-btn"
          aria-label="↑"
          @pointerdown=${(e: PointerEvent) => {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            setLift(1);
          }}
          @pointerup=${() => setLift(0)}
          @pointercancel=${() => setLift(0)}
        >▲</button>
        <button
          type="button"
          class="replay-lift-btn"
          aria-label="↓"
          @pointerdown=${(e: PointerEvent) => {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            setLift(-1);
          }}
          @pointerup=${() => setLift(0)}
          @pointercancel=${() => setLift(0)}
        >▼</button>
      </div>
      ${stickPad('turn')}
    </div>`;
}

/** Перерисовка оверлея реплея (вызывается и при смене языка). */
function renderReplayOverlay(): void {
  registerScreenRedraw(renderReplayOverlay);
  const mode = getReplayCameraMode();
  const duration = Math.max(getReplayDuration(), 0.1);
  const speed = getPlaybackSpeed();
  const paused = isPaused();
  const usesDistance = mode === 'third' || mode === 'rearSide' || mode === 'orbit';

  const cameraButtons: [ReplayCameraMode, string][] = [
    ['cockpit', t('camCockpit')],
    ['third', t('camThird')],
    ['rearSide', t('camRearSide')],
    ['front', t('camFront')],
    ['fpv', t('camFpv')],
    ['orbit', t('camOrbit')],
  ];

  showScreen(
    'replay',
    'sheet',
    sheet({
      title: t('replay'),
      kicker: t('menu'),
      icon: 'camera-video',
      body: html`
        ${field(
          t('replayCamera'),
          html`<div class="replay-cam-grid">
            ${cameraButtons.map(([cam, label]) =>
              button({
                variant: 'choice',
                label,
                pressed: mode === cam,
                onClick: () => {
                  setReplayCameraMode(cam);
                  renderReplayOverlay();
                },
              })
            )}
          </div>`
        )}
        ${slider({
          label: t('replayFov'),
          min: 40,
          max: 160,
          step: 1,
          value: replayFov,
          suffix: '°',
          reset: 100,
          onInput: (v) => {
            replayFov = v;
            setReplayFov(v);
          },
        })}
        ${
          usesDistance
            ? slider({
                label: t('replayDistance'),
                min: 2,
                max: 20,
                step: 0.5,
                value: getReplayCameraDistance(),
                suffix: ` ${t('unitM')}`,
                onInput: setReplayCameraDistance,
              })
            : nothing
        }
        <div class="ds-slider">
          <div class="ds-slider-head">
            <span>${t('replayTimeline')}</span>
            <b
              ><span class="ds-slider-value" id="replay-tl-time">${formatReplayTime(getReplayTime())}</span> /
              ${formatReplayTime(duration)}</b
            >
          </div>
          <wa-slider
            class="ds-range"
            id="replay-timeline"
            min="0"
            max=${duration}
            step="0.05"
            @input=${onTimelineInput}
            @pointerdown=${startTimelineDrag}
            @pointerup=${endTimelineDrag}
            @pointercancel=${endTimelineDrag}
            @change=${endTimelineDrag}
          ></wa-slider>
        </div>
        ${field(
          t('replaySpeed'),
          html`<div class="replay-speed-row">
            ${[0.5, 1, 2].map((s) =>
              button({
                variant: 'choice',
                label: `${s}×`,
                pressed: speed === s,
                onClick: () => {
                  setReplaySpeed(s);
                  renderReplayOverlay();
                },
              })
            )}
          </div>`
        )}
        ${mode === 'fpv' ? fpvControls() : nothing}`,
      actions: html`
        ${button({
          variant: 'primary',
          icon: paused ? 'play-fill' : 'pause-fill',
          label: paused ? t('replayPlay') : t('replayPause'),
          onClick: () => {
            togglePause();
            renderReplayOverlay();
          },
        })}
        ${pair(
          button({ variant: 'ghost', icon: 'stop-circle', label: t('replayHideUi'), onClick: hideReplayUi }),
          button({ variant: 'ghost', icon: 'x-lg', label: t('replayExit'), onClick: exitReplay })
        )}`,
    }),
    { onBack: exitReplay, live: true }
  );

  if (replayUiHidden) G.$('overlay').style.display = 'none';
  if (restoreBtn) restoreBtn.textContent = t('replayShowUi');
  syncReplayTimeline();
  if (!replayTimelineTimer) {
    replayTimelineTimer = setInterval(() => {
      if (timelineDragging) return;
      syncReplayTimeline();
    }, 150);
  }
}

/** Скрыть оверлей и оставить плавающую кнопку возврата. */
function hideReplayUi(): void {
  replayUiHidden = true;
  G.$('overlay').style.display = 'none';
  if (!restoreBtn) {
    restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'replay-restore-btn';
    restoreBtn.addEventListener('click', showReplayUi);
    document.body.appendChild(restoreBtn);
  }
  restoreBtn.textContent = t('replayShowUi');
}

/** Вернуть оверлей после скрытия. */
function showReplayUi(): void {
  replayUiHidden = false;
  restoreBtn?.remove();
  restoreBtn = null;
  renderReplayOverlay();
}

/** Выход из реплея: остановить, сбросить камеры и FOV, вернуться в меню. */
function exitReplay(): void {
  if (replayTimelineTimer) {
    clearInterval(replayTimelineTimer);
    replayTimelineTimer = null;
  }
  endTimelineDrag();
  restoreBtn?.remove();
  restoreBtn = null;
  replayUiHidden = false;
  stopReplay();
  resetReplayCameras();
  setReplayFov(100);
  replayFov = 100;
  resetFpvState();
  hideScreen();
  renderMainMenu();
}

/* =========================================================================
 * UI: ЭКРАН ПРОСМОТРА РЕПЛЕЯ
 * -------------------------------------------------------------------------
 * Само воспроизведение идёт в игровом цикле (js/loop/index.ts), а здесь —
 * интерфейс управления: 6 камер, включая FPV-дрон на двух стиках и кнопках
 * высоты, угол обзора, дистанция, таймлайн, явная строка статуса фокуса и
 * предупреждений, пауза, скорость и скрытие оверлея.
 * ========================================================================= */
import { button, field, type Html, html, icon, more, nothing, pair, sheet, slider } from '@bajajgo/design';
import { bikeCatalog } from '../catalogData.js';
import { getLocale, localeInfo, t } from '../i18n/index.js';
import { bikeName } from '../i18n/world.js';
import {
  getReplayCameraDistance,
  getReplayCameraMode,
  type ReplayCameraMode,
  resetReplayCameras,
  setReplayCameraDistance,
  setReplayCameraMode,
  setReplayFov,
} from '../replay/cameras.js';
import {
  getPlaybackSpeed,
  getReplayDiagnostics,
  getReplayDuration,
  getReplayTime,
  isPaused,
  isReplayActive,
  seekReplay,
  setReplaySpeed,
  startReplay,
  stopReplay,
  togglePause,
} from '../replay/playback.js';
import { hasReplay } from '../replay/record.js';
import { isReplayAutoSaveEnabled } from '../replay/settings.js';
import {
  deleteSavedReplay,
  listSavedReplays,
  loadSavedReplay,
  onReplayStoreChange,
  type SavedReplayMeta,
} from '../replay/store.js';
import { G } from '../state.js';
import { fpvControls, resetFpvPad } from './replayFpvPad.js';
import { hideScreen, registerScreenRedraw, showScreen } from './screen.js';
import { showToast } from './toast.js';

let replayUiHidden = false;
let replayTimelineTimer: ReturnType<typeof setInterval> | null = null;
let timelineDragging = false;
let replayFov = 100;
let restoreBtn: HTMLButtonElement | null = null;
let returnToMenu: () => void = () => {};
let activeSavedId: string | null = null;
let unsubStore: (() => void) | null = null;

/** Секунды → «м:сс». */
function formatReplayTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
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

/** Обновляет явную строку статуса фокуса и предупреждений реплея (без скрытых деградаций). */
function syncReplayStatus(): void {
  const host = document.getElementById('replay-status');
  if (!host) return;
  const diag = getReplayDiagnostics();
  const focusText = diag.focus.isRiderDetached
    ? t('replayFocusRider', { dist: Math.round(diag.focus.riderToBikeM) })
    : t('replayFocusBike');
  const focusEl = host.querySelector<HTMLElement>('.replay-status-focus');
  if (focusEl) {
    focusEl.textContent = focusText;
    focusEl.classList.toggle('is-rider', diag.focus.isRiderDetached);
  }
  const warnEl = host.querySelector<HTMLElement>('.replay-status-warn');
  if (warnEl) {
    const notes: string[] = [];
    if (diag.bikeMismatch) notes.push(t('replayWarnBike', { recorded: diag.recordedBikeId }));
    if (diag.traffic.offNetworkFallback > 0) {
      notes.push(t('replayWarnOffNet', { count: diag.traffic.offNetworkFallback }));
    }
    warnEl.textContent = notes.join(' · ');
    warnEl.hidden = notes.length === 0;
  }
}

/** Переместить ручку таймлайна, подпись времени и строку статуса на текущий момент. */
function syncReplayTimeline(): void {
  const range = document.getElementById('replay-timeline') as { value: number } | null;
  if (range) range.value = getReplayTime();
  const label = document.getElementById('replay-tl-time');
  if (label) label.textContent = formatReplayTime(getReplayTime());
  syncReplayStatus();
}

/** Ручная перемотка: переместить воспроизведение на позицию ручки. */
function onTimelineInput(event: Event): void {
  const target = event.currentTarget;
  if (!target || !('value' in target) || typeof target.value !== 'number') return;
  seekReplay(target.value);
  const label = document.getElementById('replay-tl-time');
  if (label) label.textContent = formatReplayTime(target.value);
  syncReplayStatus();
}

/** Форматирует дату/время сохранённого реплея для списка. */
function formatSavedAt(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString(localeInfo(getLocale()).intl, { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function savedBikeLabel(bikeId: string): string {
  const found = bikeCatalog.find((b) => b.id === bikeId);
  return found ? bikeName(found) : bikeId || '—';
}

async function selectSavedReplay(id: string): Promise<void> {
  const run = await loadSavedReplay(id);
  if (!run) {
    showToast({ kicker: t('replay'), title: t('replayNoRecord') });
    return;
  }
  activeSavedId = id;
  resetReplayCameras();
  replayFov = 100;
  resetFpvPad();
  if (!startReplay(run)) {
    showToast({ kicker: t('replay'), title: t('replayNoRecord') });
    return;
  }
  renderReplayOverlay();
}

async function removeSavedReplay(id: string): Promise<void> {
  await deleteSavedReplay(id);
  if (activeSavedId === id) activeSavedId = null;
  if (isReplayActive()) renderReplayOverlay();
}

function savedReplaysSection(list: readonly SavedReplayMeta[]): Html {
  if (list.length === 0) return nothing;
  return more(
    t('replaySavedList', { count: list.length }),
    html`<div class="replay-saved-list">
      ${list.map(
        (item) => html`<div class="replay-saved-row ${activeSavedId === item.id ? 'is-active' : ''}">
          <button type="button" class="replay-saved-pick" @click=${() => void selectSavedReplay(item.id)}>
            <span class="replay-saved-bike">${savedBikeLabel(item.bikeId)}</span>
            <span class="replay-saved-meta">
              ${formatReplayTime(item.durationS)} · ${formatSavedAt(item.savedAt)}
              ${item.endedInCrash ? html`<span class="replay-saved-crash">${t('replayCrashTag')}</span>` : nothing}
            </span>
          </button>
          <button
            type="button"
            class="replay-saved-del"
            title=${t('replayDelete')}
            aria-label=${t('replayDelete')}
            @click=${() => void removeSavedReplay(item.id)}
          >
            ${icon('x-lg')}
          </button>
        </div>`
      )}
    </div>`
  );
}

/** Перерисовка оверлея реплея (вызывается и при смене языка). */
function renderReplayOverlay(): void {
  registerScreenRedraw(renderReplayOverlay);
  const mode = getReplayCameraMode();
  const duration = Math.max(getReplayDuration(), 0.1);
  const speed = getPlaybackSpeed();
  const paused = isPaused();
  const saved = listSavedReplays();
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
        <div class="replay-status" id="replay-status">
          <span class="replay-status-focus">${t('replayFocusBike')}</span>
          <span class="replay-status-warn" hidden></span>
        </div>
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
        ${mode === 'fpv' ? fpvControls() : nothing}
        ${savedReplaysSection(saved)}`,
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

/** Выход из реплея: остановить, сбросить камеры и вернуть предыдущий экран. */
function exitReplay(): void {
  if (replayTimelineTimer) {
    clearInterval(replayTimelineTimer);
    replayTimelineTimer = null;
  }
  if (unsubStore) {
    unsubStore();
    unsubStore = null;
  }
  activeSavedId = null;
  endTimelineDrag();
  restoreBtn?.remove();
  restoreBtn = null;
  replayUiHidden = false;
  stopReplay();
  resetReplayCameras();
  replayFov = 100;
  resetFpvPad();
  hideScreen();
  returnToMenu();
}

/** Вход в реплей из главного меню: играет последний RAM-заезд или последний сохранённый в IndexedDB. */
export function openReplay(onBack: () => void): void {
  returnToMenu = onBack;
  resetReplayCameras();
  replayFov = 100;
  resetFpvPad();
  replayUiHidden = false;
  if (!unsubStore) {
    unsubStore = onReplayStoreChange(() => {
      if (isReplayActive() && G.currentScreen === 'replay') renderReplayOverlay();
    });
  }

  if (hasReplay()) {
    const newest = listSavedReplays()[0];
    activeSavedId = newest?.id ?? null;
    if (startReplay()) {
      renderReplayOverlay();
      return;
    }
  }

  const saved = listSavedReplays();
  if (saved.length > 0) {
    void selectSavedReplay(saved[0].id);
    return;
  }

  if (unsubStore) {
    unsubStore();
    unsubStore = null;
  }
  showToast({
    kicker: t('replay'),
    title: t(isReplayAutoSaveEnabled() ? 'replayNoRecord' : 'replayAutoSaveOff'),
  });
}

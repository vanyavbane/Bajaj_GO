/* =========================================================================
 * UI: ЭКРАН ПРОСМОТРА РЕПЛЕЯ — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * 6 камер (включая FPV-дрон), FOV, дистанция, живой таймлайн, статус фокуса,
 * пауза, скорость, скрытие оверлея и список сохранённых заездов.
 * ========================================================================= */
import * as SliderPrimitive from '@radix-ui/react-slider';
import { EyeOff, Pause, Play, Trash2, Video, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { SettingSlider } from '@/ui/components/ui/slider.js';
import { cn } from '@/ui/lib/cn.js';
import { ExpandableSection } from '@/ui/settings/shared.js';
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
import { FpvControls, resetFpvPad } from './replayFpvPad.js';
import { hideScreen, registerScreenRedraw, showReactSheet } from './screen.js';
import { showToast } from './toast.js';

let replayUiHidden = false;
let replayFov = 100;
let restoreBtn: HTMLButtonElement | null = null;
let returnToMenu: () => void = () => {};
let activeSavedId: string | null = null;
let unsubStore: (() => void) | null = null;

function formatReplayTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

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

function ReplayBody({ saved }: { saved: readonly SavedReplayMeta[] }) {
  const mode = getReplayCameraMode();
  const duration = Math.max(getReplayDuration(), 0.1);
  const speed = getPlaybackSpeed();
  const usesDistance = mode === 'third' || mode === 'rearSide' || mode === 'orbit';
  const draggingRef = useRef(false);
  const [curTime, setCurTime] = useState(() => getReplayTime());
  const [diag, setDiag] = useState(() => getReplayDiagnostics());

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!draggingRef.current) setCurTime(getReplayTime());
      setDiag(getReplayDiagnostics());
    }, 150);
    return () => window.clearInterval(id);
  }, []);

  const cameraButtons: [ReplayCameraMode, string][] = [
    ['cockpit', t('camCockpit')],
    ['third', t('camThird')],
    ['rearSide', t('camRearSide')],
    ['front', t('camFront')],
    ['fpv', t('camFpv')],
    ['orbit', t('camOrbit')],
  ];

  const focusText = diag.focus.isRiderDetached
    ? t('replayFocusRider', { dist: Math.round(diag.focus.riderToBikeM) })
    : t('replayFocusBike');

  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-muted-foreground">{t('replayCamera')}</span>
        <div className="grid grid-cols-3 gap-1.5">
          {cameraButtons.map(([cam, label]) => (
            <Button
              key={cam}
              size="sm"
              variant={mode === cam ? 'default' : 'outline'}
              aria-pressed={mode === cam}
              onClick={() => {
                setReplayCameraMode(cam);
                renderReplayOverlay();
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      <SettingSlider
        label={t('replayFov')}
        min={40}
        max={160}
        step={1}
        value={replayFov}
        suffix="°"
        reset={100}
        onInput={(v) => {
          replayFov = v;
          setReplayFov(v);
        }}
      />

      {usesDistance ? (
        <SettingSlider
          label={t('replayDistance')}
          min={2}
          max={20}
          step={0.5}
          value={getReplayCameraDistance()}
          suffix={` ${t('unitM')}`}
          format={(v) => v.toFixed(1)}
          onInput={setReplayCameraDistance}
        />
      ) : null}

      <div id="replay-status" className="flex flex-wrap items-center gap-2">
        <Badge variant={diag.focus.isRiderDetached ? 'warn' : 'default'}>{focusText}</Badge>
        {diag.bikeMismatch ? (
          <Badge variant="warn">{t('replayWarnBike', { recorded: diag.recordedBikeId })}</Badge>
        ) : null}
      </div>

      <Card className="flex flex-col gap-2.5 p-3.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-foreground">{t('replayTimeline')}</span>
          <span className="font-mono tabular-nums text-muted-foreground">
            <b className="text-foreground">{formatReplayTime(curTime)}</b> / {formatReplayTime(duration)}
          </span>
        </div>
        <SliderPrimitive.Root
          id="replay-timeline"
          min={0}
          max={duration}
          step={0.05}
          value={[Math.min(duration, curTime)]}
          onPointerDown={() => {
            draggingRef.current = true;
          }}
          onPointerUp={() => {
            draggingRef.current = false;
          }}
          onValueChange={([v]) => {
            if (v === undefined) return;
            setCurTime(v);
            seekReplay(v);
            setDiag(getReplayDiagnostics());
          }}
          onValueCommit={() => {
            draggingRef.current = false;
          }}
          className="relative flex h-5 w-full touch-none select-none items-center"
        >
          <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-secondary">
            <SliderPrimitive.Range className="absolute h-full bg-primary" />
          </SliderPrimitive.Track>
          <SliderPrimitive.Thumb className="block size-4 cursor-pointer rounded-full bg-primary shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        </SliderPrimitive.Root>
      </Card>

      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-muted-foreground">{t('replaySpeed')}</span>
        <div className="flex items-center gap-1.5">
          {[0.5, 1, 2].map((s) => (
            <Button
              key={s}
              size="sm"
              variant={speed === s ? 'default' : 'outline'}
              aria-pressed={speed === s}
              onClick={() => {
                setReplaySpeed(s);
                renderReplayOverlay();
              }}
            >
              {s}×
            </Button>
          ))}
        </div>
      </div>

      {mode === 'fpv' ? <FpvControls /> : null}

      {saved.length > 0 ? (
        <ExpandableSection label={t('replaySavedList', { count: saved.length })}>
          <div className="flex flex-col gap-1.5">
            {saved.map((item) => (
              <div
                key={item.id}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2',
                  activeSavedId === item.id ? 'border-primary bg-accent' : 'border-border bg-card/70'
                )}
              >
                <button
                  type="button"
                  onClick={() => void selectSavedReplay(item.id)}
                  className="flex min-w-0 flex-1 cursor-pointer flex-col border-0 bg-transparent p-0 text-left"
                >
                  <span className="truncate text-xs font-semibold text-foreground">{savedBikeLabel(item.bikeId)}</span>
                  <span className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                    <span>
                      {formatReplayTime(item.durationS)} · {formatSavedAt(item.savedAt)}
                    </span>
                    {item.endedInCrash ? <Badge variant="warn">{t('replayCrashTag')}</Badge> : null}
                  </span>
                </button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-7 text-muted-foreground hover:text-destructive"
                  title={t('replayDelete')}
                  aria-label={t('replayDelete')}
                  onClick={() => void removeSavedReplay(item.id)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>
        </ExpandableSection>
      ) : null}
    </>
  );
}

function renderReplayOverlay(): void {
  registerScreenRedraw(renderReplayOverlay);
  const paused = isPaused();
  const saved = listSavedReplays();

  showReactSheet(
    'replay',
    {
      title: t('replay'),
      kicker: t('menu'),
      icon: <Video className="size-5" />,
      body: <ReplayBody saved={saved} />,
      actions: (
        <>
          <Button
            variant="default"
            size="lg"
            className="w-full"
            onClick={() => {
              togglePause();
              renderReplayOverlay();
            }}
          >
            {paused ? <Play className="fill-current" /> : <Pause />}
            <span>{paused ? t('replayPlay') : t('replayPause')}</span>
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={hideReplayUi}>
              <EyeOff />
              <span>{t('replayHideUi')}</span>
            </Button>
            <Button id="replay-exit" variant="secondary" onClick={exitReplay}>
              <X />
              <span>{t('replayExit')}</span>
            </Button>
          </div>
        </>
      ),
    },
    { onBack: exitReplay, live: true }
  );

  if (replayUiHidden) G.$('overlay').style.display = 'none';
  if (restoreBtn) restoreBtn.textContent = t('replayShowUi');
}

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

function showReplayUi(): void {
  replayUiHidden = false;
  restoreBtn?.remove();
  restoreBtn = null;
  renderReplayOverlay();
}

function exitReplay(): void {
  if (unsubStore) {
    unsubStore();
    unsubStore = null;
  }
  activeSavedId = null;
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

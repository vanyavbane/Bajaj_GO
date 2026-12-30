/* =========================================================================
 * UI: КОНЕЦ ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Общее для аварии и выхода в меню: пробег и статистика дописываются,
 * HUD и эффекты заезда гаснут. Окно аварии — crashScreen.ts: заезд кончают
 * столкновения, и об экранах они не знают.
 * ========================================================================= */

import { stopRunSound } from '../audio/index.js';
import { playSfx } from '../audio/sfx.js';
import { beginCrashCamera } from '../camera/crash.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { stopTilt } from '../controls/tilt.js';
import { startCrash } from '../crash/index.js';
import { reportDailyQuestAction } from '../dailyQuests.js';
import { clearFeed } from '../effects/feed.js';
import { resetSlowMo } from '../effects/slowMo.js';
import { initialGearboxState } from '../engine/ride/gearbox.js';
import { buzz } from '../haptics.js';
import { saveProgress } from '../progress.js';
import { stopRecording } from '../replay/record.js';
import { cancelResume } from '../resume.js';
import { G } from '../state.js';
import { letSleep } from '../wakeLock.js';
import { bankRun } from '../wallet.js';

const RUN_HUD = ['hud', 'tp-hud', 'controls'];
const RUN_BADGES = ['jump-live', 'stunt-live', 'overdrive-live', 'badge-beam', 'badge-oncoming'];

/** Замедление и плашки прошлого заезда. Погода и скорая остаются: после удара сцена ещё живёт. */
export function clearRunEffects(): void {
  resetSlowMo();
  cancelResume();
  for (const id of RUN_BADGES) G.$(id).hidden = true;
  clearFeed();
}

export function leaveRun(keepRecording = false): void {
  saveProgress();
  // При выходе в меню запись закрывается сразу; при ДТП дописываем фазу полёта рэгдолла.
  if (!keepRecording) stopRecording();
  stopRunSound();
  stopTilt();
  letSleep();
  clearRunEffects();
  for (const id of RUN_HUD) G.$(id).hidden = true;
}

interface CrashScreen {
  /** Сразу после удара: Enter и Escape уже работают, окна ещё нет. */
  enter: () => void;
  /** Падение уже видно: окно с итогами. */
  show: (earned: number) => void;
}

let crashScreen: CrashScreen;

/** Кто показывает итоги аварии (initUi). */
export function onRunCrash(screen: CrashScreen): void {
  crashScreen = screen;
}

/** Конец заезда: деньги и статистика зачисляются сразу, окно открывается, когда падение уже видно. */
export function crashGame(impactSpeedKmh: number): void {
  if (G.ended) return;
  reportDailyQuestAction('crash');
  G.ended = true;
  G.started = false;
  G.gearbox = initialGearboxState();
  crashScreen.enter();
  playSfx('crash');
  leaveRun(true);
  buzz(40);
  const earned = bankRun();

  beginCrashCamera();
  startCrash(impactSpeedKmh, () => crashScreen.show(earned));
  syncVehicleAndCameraVisibility(true);
}

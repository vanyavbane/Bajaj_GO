/* =========================================================================
 * UI: КОНЕЦ ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Общее для аварии и выхода в меню: пробег и статистика дописываются,
 * HUD и эффекты заезда гаснут. Окно аварии — crashScreen.ts: заезд кончают
 * столкновения, и об экранах они не знают.
 * ========================================================================= */
import { resetAmbulance } from '../ambulance/index.js';
import { beginCrashCamera } from '../camera/crash.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { stopTilt } from '../controls/tilt.js';
import { startCrash } from '../crash/index.js';
import { clearFeed, resetSlowMo } from '../effects.js';
import { initialGearboxState } from '../engine/ride/gearbox.js';
import { creditRunMileage } from '../mileage.js';
import { creditRunBiomeDistance, savePlayerStats } from '../playerStats.js';
import { creditSeasonPassDistance } from '../seasonPass.js';
import { G } from '../state.js';
import { bankRun } from '../wallet.js';
import { resetWeather } from '../weather.js';

const RUN_HUD = ['hud', 'tp-hud', 'controls'];
const RUN_BADGES = ['jump-live', 'badge-beam', 'badge-oncoming'];

/** Метры заезда, ещё не дописанные в счётчики. Повторный вызов ничего не добавляет. */
export function creditRunDistance(): void {
  creditRunMileage();
  creditRunBiomeDistance();
  creditSeasonPassDistance();
}

/** Замедление, погода, скорая и плашки прошлого заезда. */
export function clearRunEffects(): void {
  resetSlowMo();
  resetWeather();
  resetAmbulance();
  for (const id of RUN_BADGES) G.$(id).hidden = true;
  clearFeed();
}

export function leaveRun(): void {
  creditRunDistance();
  savePlayerStats(true);
  G.audio.stopRun();
  stopTilt();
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
  G.ended = true;
  G.started = false;
  G.gearbox = initialGearboxState();
  G.runIntro = 0;
  crashScreen.enter();
  G.audio.playSfx('crash');
  leaveRun();
  if (navigator.vibrate) navigator.vibrate(40);
  const earned = bankRun();
  G.roads.persist();

  beginCrashCamera();
  startCrash(impactSpeedKmh, () => crashScreen.show(earned));
  syncVehicleAndCameraVisibility(true);
}

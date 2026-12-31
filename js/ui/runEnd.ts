/* =========================================================================
 * UI: ЖИЗНЕННЫЙ ЦИКЛ ЗАЕЗДА, АВАРИЯ И СКОРАЯ
 * -------------------------------------------------------------------------
 * Единая точка для конца заезда, любого падения (ragdoll + 3-секундная оценка
 * каличности) и продолжения пути после вызова скорой (если каличность < 100%).
 * ========================================================================= */

import { todCycleTime } from '../environment/atmosphere.js';
import { startRunSound, stopRunSound } from '../audio/index.js';
import { playSfx } from '../audio/sfx.js';
import { beginCrashCamera, endCrashCamera } from '../camera/crash.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { selectedBike } from '../catalog.js';
import { releaseAll } from '../controls/held.js';
import { startTiltSession } from '../controls/mode.js';
import { stopTilt } from '../controls/tilt.js';
import { syncControlUi } from '../controls/ui.js';
import { resetCrash, startCrash } from '../crash/index.js';
import { crash } from '../crash/state.js';
import { reportDailyQuestAction } from '../dailyQuests.js';
import { MEDKIT_PRICE } from '../economy/catalog.js';
import { showEcoToast } from '../economy/overlay.js';
import { saveEco } from '../economy/store.js';
import { clearFeed } from '../effects/feed.js';
import { endSlowMo, resetSlowMo } from '../effects/slowMo.js';
import { rubles } from '../engine/economy/money.js';
import { runStream } from '../engine/random.js';
import { initialGearboxState } from '../engine/ride/gearbox.js';
import { canCallAmbulance } from '../engine/ride/injury.js';
import { isNightish } from '../engine/sound/audio.js';
import type { TrafficCar } from '../game-state.d.ts';
import { buzz } from '../haptics.js';
import { t } from '../i18n/index.js';
import { resetDriftSmoke } from '../loop/driftSmoke.js';
import { saveProgress } from '../progress.js';
import { stopRecording } from '../replay/record.js';
import { cancelResume } from '../resume.js';
import { G } from '../state.js';
import { resetTrafficVehicle } from '../traffic/spawn.js';
import { keepAwake, letSleep } from '../wakeLock.js';
import { bankRun, pay } from '../wallet.js';
import { hideScreen } from './screen.js';

const RUN_HUD = ['hud', 'tp-hud', 'controls'];
const RUN_BADGES = ['jump-live', 'stunt-live', 'overdrive-live', 'badge-beam', 'badge-oncoming'];

const accidentRandom = runStream('accident');
let pendingAccidentCar: TrafficCar | null = null;

function clearAroundBike(): void {
  if (pendingAccidentCar) resetTrafficVehicle(pendingAccidentCar, G.playerS + 120);
  for (const c of G.trafficPool) {
    if (!c.active || c.s == null || c === pendingAccidentCar) continue;
    const carLat = G.roads.carry(c.lateralOffset, G.playerS, c.s);
    if (Math.abs(c.s - G.playerS) < 32 && Math.abs(carLat - G.laneOffset) < 6) {
      resetTrafficVehicle(c, G.playerS + 130 + accidentRandom() * 40);
    }
  }
}

/** Включает HUD, звук заезда, наклон, wakeLock и игровую камеру (старт и продолжение после скорой). */
export function activateRunSystems(): void {
  hideScreen();
  G.$('hud').hidden = false;
  startRunSound(selectedBike(), isNightish(todCycleTime));
  startTiltSession();
  void keepAwake();
  syncControlUi();
  syncVehicleAndCameraVisibility(false);
}

/** Замедление и плашки прошлого заезда. Погода и скорая остаются: после удара сцена ещё живёт. */
export function clearRunEffects(): void {
  pendingAccidentCar = null;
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
  /** Сразу после удара: полётная панель со шкалой каличности и кнопками. */
  enter: () => void;
  /** Через 3 секунды полёта: окно итогов (и кнопка скорой, если каличность < 100%). */
  show: (earned: number) => void;
}

let crashScreen: CrashScreen;

/** Кто показывает итоги аварии (initCrashScreen). */
export function onRunCrash(screen: CrashScreen): void {
  crashScreen = screen;
}

/** Конец заезда: единая точка для любого падения/ДТП с 3-секундным полётом рэгдолла. */
export function crashGame(impactSpeedKmh: number, car?: TrafficCar | null): void {
  if (G.ended || G.uiModal) return;
  endSlowMo();
  reportDailyQuestAction('crash');
  G.ended = true;
  G.started = false;
  G.gearbox = initialGearboxState();
  playSfx('crash');
  leaveRun(true);
  pendingAccidentCar = car || null;
  buzz(40);
  const earned = bankRun();

  beginCrashCamera();
  startCrash(impactSpeedKmh, () => crashScreen.show(earned));
  crashScreen.enter();
  syncVehicleAndCameraVisibility(true);
}

/** Столкновение с трафиком или препятствием: всегда ведёт в единый поток падения. */
export function handleAccident(car?: TrafficCar | null): void {
  crashGame(G.speed, car);
}

/** Вызов скорой после падения (если каличность < 100%): возвращает на байк и продолжает заезд. */
export function resumeAfterAmbulance(): boolean {
  if (!canCallAmbulance(crash.injury)) return false;
  if (!pay(MEDKIT_PRICE)) return false;

  resetCrash();
  endCrashCamera();
  clearAroundBike();
  pendingAccidentCar = null;
  resetDriftSmoke();
  releaseAll();

  G.ended = false;
  G.started = true;
  G.speed = 0;
  G.lateralVelocity = 0;
  G.slipDriftVel = 0;
  G.accidentCooldown = 2.5;
  G.gearbox = initialGearboxState();
  saveEco();

  activateRunSystems();
  showEcoToast(`−${rubles(MEDKIT_PRICE)}`, false, t('accPaid'));
  return true;
}

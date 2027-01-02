/* =========================================================================
 * УПРАВЛЕНИЕ: КЛАВИАТУРА
 * -------------------------------------------------------------------------
 * Газ, тормоз и руль — только в заезде: в меню стрелки и пробел остаются
 * кнопкам и ползункам. Сочетания с Cmd, Ctrl и Alt принадлежат браузеру.
 * ========================================================================= */
import { setHorn } from '../audio/sfx.js';
import { toggleCameraMode } from '../camera/follow.js';
import { setLookBack } from '../camera/index.js';
import { selectedBike } from '../catalog.js';
import { togglePause } from '../economy/pause.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { triggerHighBeam } from '../highbeam.js';
import {
  DRIVE_KEYS,
  isCameraKey,
  isHighBeamKey,
  isHornKey,
  isLookBackKey,
  isPauseKey,
  isPumpKey,
} from '../shortcuts.js';
import { G } from '../state.js';
import { reactToHorn } from '../traffic/speech.js';
import { startGame } from '../ui/run.js';
import { goBack } from '../ui/screen.js';
import { hold, release, releaseKind } from './held.js';
import { pump } from './state.js';

const sourceOf = (e: KeyboardEvent): string => `key:${e.code || e.key}`;

/** Нажатие, которое не про езду: назад, пауза, рестарт, дальний, гудок, взгляд назад, камера. */
function runCommand(e: KeyboardEvent, driving: boolean): boolean {
  // В настройках из паузы Escape возвращает на шаг назад, а не в заезд.
  const closes = e.key === 'Escape' || (G.uiModal && isPauseKey(e));
  if (closes && goBack()) return true;
  if (isPauseKey(e) && G.started && !G.ended && !G.uiModal) {
    togglePause();
    return true;
  }
  if (e.key === 'Enter' && G.currentScreen === 'crash') {
    startGame();
    return true;
  }
  if (driving && isHighBeamKey(e)) {
    triggerHighBeam();
    return true;
  }
  if (driving && isHornKey(e)) {
    if (isWalkerBike(selectedBike())) return true;
    setHorn(true);
    if (!e.repeat) reactToHorn();
    return true;
  }
  if (driving && isLookBackKey(e)) {
    setLookBack(true);
    return true;
  }
  if (driving && isPumpKey(e)) {
    pump.held = true;
    return true;
  }
  if ((G.currentScreen === 'playing' || G.currentScreen === 'main') && isCameraKey(e)) {
    toggleCameraMode();
    return true;
  }
  return false;
}

function keyDown(e: KeyboardEvent): void {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const driving = G.started && !G.ended && !G.paused && !G.uiModal;
  if (runCommand(e, driving)) {
    e.preventDefault();
    return;
  }
  const action = DRIVE_KEYS[e.key.toLowerCase()];
  if (!action) return;
  if (driving) {
    hold(sourceOf(e), action);
    e.preventDefault();
  } else if (e.key === ' ' && e.repeat) {
    // Газ пробелом держали в момент аварии: он не должен нажать кнопку на экране итогов.
    e.preventDefault();
  }
}

function keyUp(e: KeyboardEvent): void {
  if (isHornKey(e)) setHorn(false);
  if (isLookBackKey(e)) setLookBack(false);
  if (isPumpKey(e)) pump.held = false;
  // macOS не присылает keyup клавиш, отпущенных под Cmd: иначе газ залипал.
  if (e.key === 'Meta') {
    releaseKind('key:');
    setHorn(false);
    setLookBack(false);
    pump.held = false;
  } else if (release(sourceOf(e))) e.preventDefault();
}

export function bindKeyboard(): void {
  addEventListener('keydown', keyDown);
  addEventListener('keyup', keyUp);
}

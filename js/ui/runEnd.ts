/* =========================================================================
 * UI: КОНЕЦ ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Общее для аварии и выхода в меню: пробег и статистика дописываются,
 * HUD и эффекты заезда гаснут.
 * ========================================================================= */
import { resetAmbulance } from '../ambulance/index.js';
import { stopTilt } from '../controls/tilt.js';
import { clearFeed, resetSlowMo } from '../effects.js';
import { creditRunMileage } from '../mileage.js';
import { creditRunBiomeDistance, savePlayerStats } from '../playerStats.js';
import { creditSeasonPassDistance } from '../seasonPass.js';
import { G } from '../state.js';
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

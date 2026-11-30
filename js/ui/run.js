/* =========================================================================
 * UI: СТАРТ ЗАЕЗДА И ОКНО АВАРИИ
 * -------------------------------------------------------------------------
 * startGame сбрасывает заезд и показывает HUD; crashGame зачисляет
 * заработанное и показывает итог.
 * ========================================================================= */
import { button, heading, panel, stats } from '@bajajgo/design';
import { isNightish } from '../engine/sound/audio.ts';
import { initialGearboxState } from '../engine/ride/gearbox.ts';
import { initialWalkerState, isWalkerBike } from '../engine/ride/walker.ts';
import { creditRun, rubles, runDistance } from '../engine/economy/money.js';
import { resetRun } from '../engine/ride/rules.js';
import { G } from '../state.js';

const $ = G.$;

export function startGame() {
  if (G.closeShopPreview) G.closeShopPreview();
  G.currentScreen = 'playing';
  G.started = true;
  G.ended = false;
  G.gearbox = initialGearboxState();
  if (isWalkerBike(G.selectedBike())) {
    G.walkerStep = initialWalkerState();
    if (G.bikeThirdPersonRig) G.bikeThirdPersonRig.applyWalk(0);
  }
  if (G.audio) G.audio.startRun(G.selectedBikeId, isNightish(G.todCycleTime));
  G.resetSlowMo();
  if (G.resetWeather) G.resetWeather();
  // Биом продолжается с сохранённого пробега: конфиг полос и профиль
  // дороги пересобираются до старта, чтобы полоса старта и трафик попали
  // на полосы текущего биома (у горного их две, у МКАД — восемь).
  if (G.resetBiomeRun) G.resetBiomeRun();
  // Кусок, не дописанный до аварии/выхода, зачисляем до обнуления заезда.
  if (G.creditRunMileage) G.creditRunMileage();
  if (G.resetRunMileage) G.resetRunMileage();
  if (G.creditRunBiomeDistance) G.creditRunBiomeDistance();
  if (G.resetRunPlayerStats) G.resetRunPlayerStats();
  if (G.resetDriftSmoke) G.resetDriftSmoke();
  resetRun(G, G.START_LANE);
  G.laneAssistTarget = null;
  if (G.updateBiome) G.updateBiome(0);
  if (G.biomeState && G.showBiomeBanner) G.showBiomeBanner(G.biomeState.dominant);
  $('jump-live').hidden = true;
  $('badge-beam').hidden = true;
  $('badge-oncoming').hidden = true;
  if (G.clearFeed) G.clearFeed();

  for (let i = 0; i < G.NUM_ROADSIDE_SLOTS; i++) {
    G.roadsideSlots[i].s = i * G.SLOT_STEP - 20;
  }
  for (let i = 0; i < G.megaStructures.length; i++) {
    G.megaStructures[i].userData.s = 220 + i * 320;
  }
  for (let i = 0; i < G.rampsPool.length; i++) {
    const r = G.rampsPool[i];
    // Попутная полоса берётся в точке рампы, а не у байка.
    r.s = G.findSafeRampS(150 + i * 280);
    r.lateralOffset = G.roads.randomWithLane(r.s);
    r.triggeredThisPass = false;
  }
  for (let i = 0; i < G.pedestrians.length; i++) {
    G.pedestrians[i].s = i * 16;
  }
  for (let i = 0; i < G.trafficPool.length; i++) {
    // Полосу выбирает пул под текущий биом; жёсткий i % 4 оставлял
    // машины вне массива полос на горной дороге и на МКАД.
    G.resetTrafficVehicle(G.trafficPool[i], 38 + i * 24);
  }

  G.prepareRunEconomy();
  if (G.resetRepair) G.resetRepair();

  // Меню гаснет под вуалью, экспозиция и камера догоняют уже в заезде.
  G.runIntro = 1;
  const veil = $('run-veil');
  if (veil) {
    veil.style.transition = 'none';
    veil.style.opacity = '1';
    void veil.offsetWidth;
    veil.style.transition = '';
    veil.style.opacity = '0';
  }
  $('overlay').style.display = 'none';
  $('hud').hidden = false;
  $('controls').hidden = G.controlMode === 'tilt';
  if (G.startTiltSession) G.startTiltSession();
  if (G.syncControlUi) G.syncControlUi();
  G.syncVehicleAndCameraVisibility(false);

  const hint = $('hint');
  const bottom = $('bottom');
  hint.style.opacity = '1';
  bottom.style.opacity = '1';
  setTimeout(() => {
    if (!G.started) return;
    hint.style.opacity = '0';
    bottom.style.opacity = '0';
  }, 5500);
}

export function crashGame() {
  if (G.ended) return;
  G.ended = true;
  G.started = false;
  G.gearbox = initialGearboxState();
  G.runIntro = 0;
  G.currentScreen = 'crash';
  if (G.audio) {
    G.audio.playSfx('crash');
    G.audio.stopRun();
  }
  G.resetSlowMo();
  if (G.resetWeather) G.resetWeather();
  if (G.stopTilt) G.stopTilt();
  if (navigator.vibrate) navigator.vibrate(40);

  if (G.creditRunMileage) G.creditRunMileage();
  if (G.creditRunBiomeDistance) G.creditRunBiomeDistance();
  if (G.savePlayerStats) G.savePlayerStats(true);
  const earned = creditRun(G.score, G.bankedOrderRun);
  G.bankPoints += earned;
  G.bankedOrderRun = 0;
  G.saveGarage();
  if (G.persistBiome) G.persistBiome();

  $('hud').hidden = true;
  $('tp-hud').hidden = true;
  $('controls').hidden = true;
  $('jump-live').hidden = true;
  $('badge-beam').hidden = true;
  $('badge-oncoming').hidden = true;
  if (G.clearFeed) G.clearFeed();

  const overlay = $('overlay');
  overlay.style.display = 'flex';
  overlay.className = 'mode-crash';

  overlay.innerHTML = panel(`
      ${heading('АВАРИЯ', 'ЗАЕЗД ОКОНЧЕН · МОМЕНТ СТОЛКНОВЕНИЯ', 'exclamation-triangle-fill')}
      ${stats([
        { label: 'Пройденная дистанция', value: runDistance(G.distance) },
        { label: 'Перелетено машин', value: `${G.totalCarsJumpedRun} шт. (+${rubles(G.totalJumpBonusRun)})`, tone: 'signal' },
        { label: 'Заработано за заезд', value: `+${rubles(earned)}`, tone: 'gold' },
        { label: 'Баланс в банке', value: rubles(G.bankPoints) }
      ])}
      ${button({ id: 'crash-restart', variant: 'primary', icon: 'play-fill', label: 'ИГРАТЬ СНОВА' })}
      ${button({ id: 'crash-menu', label: 'В ГЛАВНОЕ МЕНЮ' })}
  `, { tone: 'danger' });

  $('crash-restart').addEventListener('click', startGame);
  $('crash-menu').addEventListener('click', G.renderMainMenu);
}

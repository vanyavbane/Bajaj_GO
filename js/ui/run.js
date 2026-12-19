/* =========================================================================
 * UI: СТАРТ ЗАЕЗДА И ОКНО АВАРИИ
 * -------------------------------------------------------------------------
 * startGame сбрасывает заезд и показывает HUD; crashGame зачисляет
 * заработанное и показывает итог.
 * ========================================================================= */
import { button, sheet, stats } from '@bajajgo/design';
import { isNightish } from '../engine/sound/audio.js';
import { initialGearboxState } from '../engine/ride/gearbox.js';
import { initialWalkerState, isWalkerBike } from '../engine/ride/walker.js';
import { creditRun, rubles, runDistance } from '../engine/economy/money.js';
import { resetRun } from '../engine/ride/rules.js';
import { readStorage, writeStorage } from '../storage.js';
import { G } from '../state.js';
import { showScreen } from './screen.js';
import { currentRunSeed, freshSeed, seedRun } from '../engine/random.js';
import { resetAmbulance } from '../ambulance/index.js';
import { resetBiomeRun, updateBiome } from '../biome.js';
import { creditSeasonPassDistance, resetRunSeasonPass } from '../seasonPass.js';

/** Сколько первых заездов показывать подсказки управления. */
const HINT_RUNS = 3;
const HINT_KEY = 'bajajGO_hintRuns';
function readHintRuns() {
  const raw = readStorage(HINT_KEY);
  return raw === null ? 0 : (Number(raw) || 0);
}
function writeHintRuns(n) {
  writeStorage(HINT_KEY, String(n));
}

const $ = G.$;

/** Зерно заезда: `?seed=123` повторяет заезд, иначе новое. */
function nextRunSeed() {
  const fromUrl = Number(new URLSearchParams(location.search).get('seed'));
  return Number.isFinite(fromUrl) && fromUrl > 0 ? fromUrl : freshSeed();
}

export function startGame() {
  seedRun(nextRunSeed());
  G.runSeed = currentRunSeed();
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
  resetAmbulance();
  // Биом продолжается с сохранённого пробега: конфиг полос и профиль
  // дороги пересобираются до старта, чтобы полоса старта и трафик попали
  // на полосы текущего биома (у горного их две, у МКАД — восемь).
  resetBiomeRun();
  // Кусок, не дописанный до аварии/выхода, зачисляем до обнуления заезда.
  if (G.creditRunMileage) G.creditRunMileage();
  if (G.resetRunMileage) G.resetRunMileage();
  if (G.creditRunBiomeDistance) G.creditRunBiomeDistance();
  creditSeasonPassDistance();
  if (G.resetRunPlayerStats) G.resetRunPlayerStats();
  if (G.resetDriftSmoke) G.resetDriftSmoke();
  resetRun(G, G.START_LANE);
  resetRunSeasonPass();
  G.laneAssistTarget = null;
  updateBiome(0);
  if (G.biomeState && G.showBiomeBanner) G.showBiomeBanner(G.biomeState.dominant);
  $('jump-live').hidden = true;
  $('badge-beam').hidden = true;
  $('badge-oncoming').hidden = true;
  if (G.clearFeed) G.clearFeed();

  for (let i = 0; i < G.NUM_ROADSIDE_SLOTS; i++) {
    G.roadsideSlots[i].s = i * G.SLOT_STEP - 20;
  }
  // Трамплины и конструкции встают на дороги нового заезда (якоря).
  if (G.resetMegaStructures) G.resetMegaStructures();
  if (G.resetRamps) G.resetRamps();
  for (let i = 0; i < G.pedestrians.length; i++) {
    G.pedestrians[i].roadId = null;
  }
  // Сначала все машины с дороги: иначе проверка «место занято» при расстановке
  // видит машины, ещё стоящие там, где их оставило меню (реальное время), и
  // заезд с тем же seed начинался бы с другим трафиком.
  for (const car of G.trafficPool) car.active = false;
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

  // Подсказки управления — только первые заезды: дальше игрок их знает.
  const hint = $('hint');
  const bottom = $('bottom');
  const shownRuns = readHintRuns();
  const teach = shownRuns < HINT_RUNS;
  if (teach) writeHintRuns(shownRuns + 1);
  hint.style.opacity = teach ? '1' : '0';
  bottom.style.opacity = teach ? '1' : '0';
  if (teach) setTimeout(() => {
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
  resetAmbulance();
  if (G.stopTilt) G.stopTilt();
  if (navigator.vibrate) navigator.vibrate(40);

  if (G.creditRunMileage) G.creditRunMileage();
  if (G.creditRunBiomeDistance) G.creditRunBiomeDistance();
  creditSeasonPassDistance();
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

  showScreen('sheet', sheet({
    title: 'Авария',
    kicker: 'Заезд окончен',
    icon: 'exclamation-triangle-fill',
    tone: 'danger',
    body: stats([
        { label: 'Пробег', value: runDistance(G.distance) },
        { label: 'Заработано', value: `+${rubles(earned)}`, tone: 'gold' },
        ...(G.totalCarsJumpedRun > 0 ? [{ label: 'Перелёты', value: `×${G.totalCarsJumpedRun}`, tone: 'signal' }] : []),
        { label: 'Баланс', value: rubles(G.bankPoints) }
      ]),
    actions: button({ id: 'crash-restart', variant: 'primary', icon: 'play-fill', label: 'Играть снова' })
      + button({ id: 'crash-menu', label: 'В главное меню' })
  }), { tone: 'danger' });

  $('crash-restart').addEventListener('click', startGame);
  $('crash-menu').addEventListener('click', G.renderMainMenu);
}

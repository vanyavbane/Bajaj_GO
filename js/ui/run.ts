/* =========================================================================
 * UI: СТАРТ ЗАЕЗДА
 * -------------------------------------------------------------------------
 * startGame сбрасывает заезд и показывает HUD. Конец заезда — runEnd.ts.
 * ========================================================================= */
import { isNightish } from '../engine/sound/audio.js';
import { initialGearboxState } from '../engine/ride/gearbox.js';
import { initialWalkerState, isWalkerBike } from '../engine/ride/walker.js';
import { resetRun } from '../engine/ride/rules.js';
import { endCrashCamera } from '../camera/crash.js';
import { resetCrash } from '../crash/index.js';
import { resetRunStats } from '../runStats.js';
import { readStorage, writeStorage } from '../storage.js';
import { G } from '../state.js';
import { clearRunEffects, creditRunDistance } from './runEnd.js';
import { hideScreen } from './screen.js';
import { currentRunSeed, freshSeed, seedRun } from '../engine/random.js';
import { resetBiomeRun, updateBiome } from '../biome.js';
import { resetRunSeasonPass } from '../seasonPass.js';
import { resetRunPlayerStats } from '../playerStats.js';
import { resetRunMileage } from '../mileage.js';
import { clearFeed } from '../effects.js';
import { selectedBike } from '../catalog.js';
import { startTiltSession } from '../controls/mode.js';
import { resetDriftSmoke } from '../loop/driftSmoke.js';
import { syncControlUi } from '../controls/ui.js';
import { resetTrafficVehicle } from '../traffic/spawn.js';
import { resetRepair } from '../repair/index.js';
import { prepareRunEconomy } from '../economy/index.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { resetMegaStructures, resetRamps } from '../structures.js';
import { closeShopPreview } from '../shopPreview.js';
import { START_LANE } from '../roads/drive.js';
import { bikeThirdPersonRig } from '../models/motorcycle/index.js';
import { NUM_ROADSIDE_SLOTS, SLOT_STEP } from '../roadside/slots.js';

/** Сколько первых заездов показывать подсказки управления. */
const HINT_RUNS = 3;
const HINT_KEY = 'bajajGO_hintRuns';

function readHintRuns(): number {
  const raw = readStorage(HINT_KEY);
  return raw === null ? 0 : Number(raw) || 0;
}

function writeHintRuns(n: number): void {
  writeStorage(HINT_KEY, String(n));
}

const $ = G.$;

/** Зерно заезда: `?seed=123` повторяет заезд, иначе новое. */
function nextRunSeed(): number {
  const fromUrl = Number(new URLSearchParams(location.search).get('seed'));
  return Number.isFinite(fromUrl) && fromUrl > 0 ? fromUrl : freshSeed();
}

export function startGame(): void {
  seedRun(nextRunSeed());
  G.runSeed = currentRunSeed();
  closeShopPreview();
  resetCrash();
  endCrashCamera();
  resetRunStats();
  G.started = true;
  G.ended = false;
  G.gearbox = initialGearboxState();
  if (isWalkerBike(selectedBike())) {
    G.walkerStep = initialWalkerState();
    bikeThirdPersonRig.applyWalk(0);
  }
  G.audio.startRun(G.selectedBikeId, isNightish(G.todCycleTime));
  clearRunEffects();
  // Биом продолжается с сохранённого пробега: конфиг полос и профиль
  // дороги пересобираются до старта, чтобы полоса старта и трафик попали
  // на полосы текущего биома (у горного их две, у МКАД — восемь).
  resetBiomeRun();
  // Кусок, не дописанный до аварии/выхода, зачисляем до обнуления заезда.
  creditRunDistance();
  resetRunMileage();
  resetRunPlayerStats();
  resetDriftSmoke();
  resetRun(G, START_LANE);
  resetRunSeasonPass();
  G.laneAssistTarget = null;
  updateBiome(0);
  // Дорога уже объявила въезд в биом: на старте эта плашка не нужна.
  clearFeed();

  for (let i = 0; i < NUM_ROADSIDE_SLOTS; i++) {
    G.roadsideSlots[i].s = i * SLOT_STEP - 20;
  }
  // Трамплины и конструкции встают на дороги нового заезда (якоря).
  resetMegaStructures();
  resetRamps();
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
    resetTrafficVehicle(G.trafficPool[i], 38 + i * 24);
  }

  prepareRunEconomy();
  resetRepair();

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
  hideScreen();
  $('hud').hidden = false;
  $('controls').hidden = G.controlMode === 'tilt';
  startTiltSession();
  syncControlUi();
  syncVehicleAndCameraVisibility(false);

  // Подсказки управления — только первые заезды: дальше игрок их знает.
  const hint = $('hint');
  const bottom = $('bottom');
  const shownRuns = readHintRuns();
  const teach = shownRuns < HINT_RUNS;
  if (teach) writeHintRuns(shownRuns + 1);
  hint.style.opacity = teach ? '1' : '0';
  bottom.style.opacity = teach ? '1' : '0';
  if (teach) {
    setTimeout(() => {
      if (!G.started) return;
      hint.style.opacity = '0';
      bottom.style.opacity = '0';
    }, 5500);
  }
}

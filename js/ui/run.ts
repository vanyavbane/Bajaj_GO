/* =========================================================================
 * UI: СТАРТ ЗАЕЗДА
 * -------------------------------------------------------------------------
 * startGame сбрасывает заезд и показывает HUD. Конец заезда — runEnd.ts.
 * ========================================================================= */
import { isNightish } from '../engine/sound/audio.js';
import { initialGearboxState } from '../engine/ride/gearbox.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { resetRun } from '../engine/ride/rules.js';
import { endCrashCamera } from '../camera/crash.js';
import { resetCrash } from '../crash/index.js';
import { resetRunStats } from '../runStats.js';
import { readStorage, writeStorage } from '../storage.js';
import { G } from '../state.js';
import { clearRunEffects } from './runEnd.js';
import { hideScreen } from './screen.js';
import { freshSeed, seedRun } from '../engine/random.js';
import { resetBiomeRun, updateBiome } from '../biome.js';
import { resetProgress, saveProgress } from '../progress.js';
import { clearFeed } from '../effects/feed.js';
import { selectedBike } from '../catalog.js';
import { startTiltSession } from '../controls/mode.js';
import { assist } from '../controls/state.js';
import { resetDriftSmoke } from '../loop/driftSmoke.js';
import { syncControlUi } from '../controls/ui.js';
import { resetDriverEvents } from '../traffic/driverEvents.js';
import { resetSpeech } from '../traffic/speech.js';
import { resetTrafficVehicle } from '../traffic/spawn.js';
import { resetAmbulance } from '../ambulance/index.js';
import { resetWeather } from '../weather.js';
import { resetRepair } from '../repair/index.js';
import { prepareRunEconomy } from '../economy/index.js';
import { syncVehicleAndCameraVisibility, startRunIntro } from '../camera/follow.js';
import { resetMegaStructures, resetRamps } from '../structures.js';
import { closeShopPreview } from '../shopPreview.js';
import { START_LANE } from '../roads/drive.js';
import { resetRoadsideSlots } from '../roadside/slots.js';
import { todCycleTime } from '../atmosphere.js';
import { resetPedestrians } from '../pedestrians.js';
import { releaseAll } from '../controls/held.js';
import { resetRide } from '../loop/ride.js';
import { resetHighBeam } from '../highbeam.js';
import { startRunSound } from '../audio/index.js';

/** Сколько первых заездов показывать подсказки управления. */
const HINT_RUNS = 3;
const HINT_KEY = 'bajajGO_hintRuns';
let hintTimer = 0;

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
  closeShopPreview();
  resetCrash();
  endCrashCamera();
  resetRunStats();
  G.started = true;
  G.ended = false;
  G.gearbox = initialGearboxState();
  resetRide(isWalkerBike(selectedBike()));
  startRunSound(selectedBike(), isNightish(todCycleTime));
  clearRunEffects();
  resetWeather();
  resetAmbulance();
  // Рестарт посреди заезда: метры прошлого — в счётчики, пока сеть дорог и G.distance ещё его.
  saveProgress();
  // Биом продолжается с сохранённого пробега: конфиг полос и профиль
  // дороги пересобираются до старта, чтобы полоса старта и трафик попали
  // на полосы текущего биома (у горного их две, у МКАД — восемь).
  resetBiomeRun();
  resetDriftSmoke();
  releaseAll();
  resetRun(G, START_LANE);
  resetProgress();
  resetHighBeam();
  G.laneAssistTarget = null;
  updateBiome(0);
  // Дорога уже объявила въезд в биом: на старте эта плашка не нужна.
  clearFeed();

  resetRoadsideSlots();
  // Трамплины и конструкции встают на дороги нового заезда (якоря).
  resetMegaStructures();
  resetRamps();
  resetPedestrians();
  resetDriverEvents();
  resetSpeech();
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
  startRunIntro();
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
  const hintSub = $('hint-sub');
  const bottom = $('bottom');
  if (hintSub) {
    if (G.controlMode === 'stick') {
      hintSub.textContent = assist.autoGas
        ? 'Автогаз вкл · веди палец для руля · вниз — тормоз'
        : 'Вверх — газ · вниз — тормоз · влево/вправо — руль';
    } else if (G.controlMode === 'tilt') {
      hintSub.textContent = assist.autoGas
        ? 'Автогаз вкл · наклон — руль · левая сторона — тормоз'
        : 'Наклон — руль · справа газ · слева тормоз';
    } else {
      hintSub.textContent = assist.autoGas ? 'Автогаз вкл · слева руль · справа тормоз' : 'T — сменить вид';
    }
  }
  const shownRuns = readHintRuns();
  const teach = shownRuns < HINT_RUNS;
  if (teach) writeHintRuns(shownRuns + 1);
  hint.style.opacity = teach ? '1' : '0';
  bottom.style.opacity = teach ? '1' : '0';
  clearTimeout(hintTimer);
  if (teach) {
    hintTimer = window.setTimeout(() => {
      hint.style.opacity = '0';
      bottom.style.opacity = '0';
    }, 4500);
  }
}

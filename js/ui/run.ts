/* =========================================================================
 * UI: СТАРТ ЗАЕЗДА И ОКНО АВАРИИ
 * -------------------------------------------------------------------------
 * startGame сбрасывает заезд и показывает HUD; crashGame зачисляет
 * заработанное и показывает итог.
 * ========================================================================= */
import { button, sheet, stats, trends } from '@bajajgo/design';
import { isNightish } from '../engine/sound/audio.js';
import { initialGearboxState } from '../engine/ride/gearbox.js';
import { initialWalkerState, isWalkerBike } from '../engine/ride/walker.js';
import { creditRun, rubles, runDistance } from '../engine/economy/money.js';
import { resetRun } from '../engine/ride/rules.js';
import type { RunCounters } from '../engine/ride/runHistory.js';
import { beginCrashCamera, endCrashCamera } from '../camera/crash.js';
import { resetCrash, startCrash } from '../crash/index.js';
import { resetRunStats, runTimeline } from '../runStats.js';
import { readStorage, writeStorage } from '../storage.js';
import { G } from '../state.js';
import { showScreen } from './screen.js';
import { currentRunSeed, freshSeed, seedRun } from '../engine/random.js';
import { resetAmbulance } from '../ambulance/index.js';
import { biomeState, resetBiomeRun, showBiomeBanner, updateBiome } from '../biome.js';
import { creditSeasonPassDistance, resetRunSeasonPass } from '../seasonPass.js';
import { creditRunBiomeDistance, resetRunPlayerStats, savePlayerStats } from '../playerStats.js';
import { creditRunMileage, resetRunMileage } from '../mileage.js';
import { clearFeed, resetSlowMo } from '../effects.js';
import { saveGarage, selectedBike } from '../catalog.js';
import { stopTilt } from '../controls/tilt.js';
import { startTiltSession } from '../controls/mode.js';
import { resetDriftSmoke } from '../loop/driftSmoke.js';
import { resetWeather } from '../weather.js';
import { syncControlUi } from '../controls/ui.js';
import { resetTrafficVehicle } from '../traffic/spawn.js';
import { renderMainMenu } from './mainMenu.js';
import { resetRepair } from '../repair/index.js';
import { prepareRunEconomy } from '../economy/index.js';
import { syncVehicleAndCameraVisibility } from '../camera/follow.js';
import { resetMegaStructures, resetRamps } from '../structures.js';
import { closeShopPreview } from '../shopPreview.js';
import { START_LANE } from '../roads/drive.js';
import { bikeThirdPersonRig } from '../models/motorcycle/index.js';
import { NUM_ROADSIDE_SLOTS, SLOT_STEP } from '../roadside/index.js';
import { BIOMES } from '../engine/world/biomes.js';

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
  G.currentScreen = 'playing';
  G.started = true;
  G.ended = false;
  G.gearbox = initialGearboxState();
  if (isWalkerBike(selectedBike())) {
    G.walkerStep = initialWalkerState();
    bikeThirdPersonRig.applyWalk(0);
  }
  G.audio.startRun(G.selectedBikeId, isNightish(G.todCycleTime));
  resetSlowMo();
  resetWeather();
  resetAmbulance();
  // Биом продолжается с сохранённого пробега: конфиг полос и профиль
  // дороги пересобираются до старта, чтобы полоса старта и трафик попали
  // на полосы текущего биома (у горного их две, у МКАД — восемь).
  resetBiomeRun();
  // Кусок, не дописанный до аварии/выхода, зачисляем до обнуления заезда.
  creditRunMileage();
  resetRunMileage();
  creditRunBiomeDistance();
  creditSeasonPassDistance();
  resetRunPlayerStats();
  resetDriftSmoke();
  resetRun(G, START_LANE);
  resetRunSeasonPass();
  G.laneAssistTarget = null;
  updateBiome(0);
  if (biomeState) showBiomeBanner(BIOMES[biomeState.dominant] ?? BIOMES[0]);
  $('jump-live').hidden = true;
  $('badge-beam').hidden = true;
  $('badge-oncoming').hidden = true;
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
  $('overlay').style.display = 'none';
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

/** Конец заезда: деньги и статистика зачисляются сразу, окно открывается, когда падение уже видно. */
export function crashGame(impactSpeedKmh: number): void {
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
  resetSlowMo();
  resetWeather();
  resetAmbulance();
  stopTilt();
  if (navigator.vibrate) navigator.vibrate(40);

  creditRunMileage();
  creditRunBiomeDistance();
  creditSeasonPassDistance();
  savePlayerStats(true);
  const earned = creditRun(G.score, G.bankedOrderRun);
  G.bankPoints += earned;
  G.bankedOrderRun = 0;
  saveGarage();
  G.roads.persist();

  $('hud').hidden = true;
  $('tp-hud').hidden = true;
  $('controls').hidden = true;
  $('jump-live').hidden = true;
  $('badge-beam').hidden = true;
  $('badge-oncoming').hidden = true;
  clearFeed();

  beginCrashCamera();
  startCrash(impactSpeedKmh, () => showResults(earned));
  syncVehicleAndCameraVisibility(true);
}

function clock(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const TRENDS: { id: keyof RunCounters; icon: string; label: string; text: (value: number) => string }[] = [
  { id: 'distanceKm', icon: 'signpost-2', label: 'Дистанция', text: runDistance },
  { id: 'jumps', icon: 'rocket-takeoff', label: 'Прыжки', text: String },
  { id: 'combos', icon: 'lightning-charge', label: 'Комбо', text: String },
  { id: 'chirks', icon: 'arrow-left-right', label: 'Чирки', text: String },
];

/** Палец или мышь на графике: все четыре показывают одно и то же мгновение заезда. */
function bindScrub(root: HTMLElement, points: RunCounters[], seconds: number): void {
  const axis = root.querySelector<HTMLElement>('.ds-trends-axis span:last-child');
  const show = (index: number, scrubbing: boolean) => {
    const at = index / Math.max(1, points.length - 1);
    root.classList.toggle('scrub', scrubbing);
    root.style.setProperty('--at', `${at * 100}%`);
    if (axis) axis.textContent = clock(at * seconds);
    for (const t of TRENDS) {
      const value = root.querySelector(`[data-trend="${t.id}"] b`);
      if (value) value.textContent = t.text(points[index][t.id]);
    }
  };
  const scrub = (event: PointerEvent) => {
    const plot = event.target instanceof Element ? event.target.closest('.ds-trend-plot') : null;
    if (!plot) return;
    const box = plot.getBoundingClientRect();
    const at = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
    show(Math.round(at * (points.length - 1)), true);
  };
  root.addEventListener('pointerdown', scrub);
  root.addEventListener('pointermove', scrub);
  root.addEventListener('pointerleave', () => show(points.length - 1, false));
}

function showResults(earned: number): void {
  const { seconds, points } = runTimeline();
  const total = points[points.length - 1];
  const overlay = showScreen(
    'sheet',
    sheet({
      title: 'Авария',
      kicker: 'Заезд окончен',
      icon: 'exclamation-triangle-fill',
      tone: 'danger',
      body:
        trends(
          TRENDS.map((t) => ({
            id: t.id,
            icon: t.icon,
            label: t.label,
            value: t.text(total[t.id]),
            points: points.map((p) => p[t.id]),
          })),
          '0:00',
          clock(seconds)
        ) +
        stats([
          { label: 'Заработано', value: `+${rubles(earned)}`, tone: 'gold' as const },
          { label: 'Баланс', value: rubles(G.bankPoints) },
        ]),
      actions:
        button({ id: 'crash-restart', variant: 'primary', icon: 'play-fill', label: 'Играть снова' }) +
        button({ id: 'crash-menu', label: 'В главное меню' }),
    }),
    { tone: 'danger', live: true }
  );
  const chart = overlay.querySelector<HTMLElement>('.ds-trends');
  if (chart) bindScrub(chart, points, seconds);
  $('crash-restart').addEventListener('click', startGame);
  $('crash-menu').addEventListener('click', renderMainMenu);
}

/* =========================================================================
 * 17. ГЛАВНЫЙ ЦИКЛ СИМУЛЯЦИИ, ФИЗИКА ТЮНИНГА, ТРАМПЛИНОВ И РЕНДЕРИНГ
 * -------------------------------------------------------------------------
 * Кадр: slow-mo, пауза и окна, коробка и звук, шаг заезда или демо в меню,
 * затем мир (биом, камера, дорога, трафик, декор), HUD и рендер.
 *   ride.js       — шаг заезда: скорость, трюки, руль, медиана, очки
 *   jumps.js      — трамплины, полёт и посадка
 *   menuDemo.js   — демо-заезд за главным меню
 *   pose.js       — посадка байка на дорогу и вращение колёс
 *   driftSmoke.js — дым дрифта
 * ========================================================================= */
import { initialGearboxState, stepGearbox } from '../engine/ride/gearbox.js';
import { oncomingMultiplier } from '../engine/ride/rules.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { blankStuntState } from '../engine/ride/stunts.js';
import { G } from '../state.js';
import { resetDriftSmoke } from './driftSmoke.js';
import { advanceMenuDemo } from './menuDemo.js';
import { placePlayer } from './pose.js';
import { riderDirection, simulateRun } from './ride.js';
import { updateAmbulance } from '../ambulance/index.js';
import { updateBiome } from '../biome.js';
import { updateTrafficExhaust } from '../traffic/exhaust.js';

const $ = G.$;

function tickTransientTimers(dt) {
  if (G.highBeamTimer > 0) {
    G.highBeamTimer -= dt;
    if (G.highBeamTimer <= 0) $('badge-beam').hidden = true;
  }
  if (G.highBeamCooldown > 0) G.highBeamCooldown -= dt;
}

function updateHud(now) {
  const activeMult = oncomingMultiplier(riderDirection());
  G.updateCockpitDashboard(now, G.speed, G.distance, G.score, activeMult, G.highBeamTimer > 0);
  G.updateEcoHud(now);
}

/**
 * Часы игры: время браузера плюс всё, что перемотано fastForward. Таймеры игры
 * (ремонт, пешеходы, приборка) получают `now` отсюда и не видят разрыва.
 */
let clockOffset = 0;
let fastForwarding = false;

function animate(browserNow) {
  requestAnimationFrame(animate);
  if (fastForwarding) return;
  const now = browserNow + clockOffset;
  const realDt = Math.min(0.04, (now - G.lastTime) / 1000);
  G.lastTime = now;
  frame(now, realDt, true);
}

/**
 * Перемотка для проверок: `seconds` игрового времени шагами обычного кадра,
 * без рисования и без ожидания браузера. Симуляция та же, что в кадре: байк,
 * сеть, трафик, полотно, декор. Минуты езды проходят за секунды.
 */
export function fastForward(seconds, step = 1 / 60) {
  fastForwarding = true;
  // Часы перемотки идут строго по шагам симуляции: без performance.now(),
  // иначе время в кадре зависело бы от скорости машины и заезд с тем же
  // seed не повторялся бы. После перемотки обычное время продолжается отсюда.
  const base = gameClock();
  const steps = Math.max(1, Math.round(seconds / step));
  let now = base;
  try {
    for (let i = 0; i < steps; i++) {
      now = base + (i + 1) * step * 1000;
      G.lastTime = now;
      frame(now, step, false);
    }
  } finally {
    clockOffset = now - performance.now();
    fastForwarding = false;
  }
}

/** Игровое время, мс: то же, что получает кадр. */
export function gameClock() {
  return performance.now() + clockOffset;
}

/** Один кадр игры. `draw` — рисовать ли (перемотка не рисует и не трогает HUD). */
function frame(now, realDt, draw) {
  // Slow-Mo замедляет весь игровой мир (трафик, частицы, анимации),
  // но не влияет на паузу. Модальные окна не останавливают плавный
  // возврат времени, чтобы эффект завершился до продолжения заезда.
  if (!G.paused) {
    G.updateSlowMo(realDt);
  }
  const dt = realDt * G.slowMoFactor;

  // Живой предпросмотр камеры в настройках (лёгкий рендер ~30 fps)
  if (draw && G.camPreviewActive) G.renderCameraPreview(now);
  if (draw && G.shopPreviewActive) G.renderShopPreview(now);

  if (G.tickFeed) G.tickFeed(dt);

  // Наклон устройства и видимость tilt-оверлея обновляются даже в паузе,
  // чтобы оверлей успевал скрыться вместе с открытием меню.
  if (G.updateTilt) G.updateTilt(now);

  // Редактор локаций: отдельный интерфейс, своя камера, симуляция не тикает.
  if (G.locationEditorActive) {
    if (G.audio) G.audio.setGameplayActive(false);
    if (G.setRainSound) G.setRainSound(0);
    if (G.updateLocationEditor) G.updateLocationEditor(realDt, now);
    if (G.applyLocationEditorOverrides) G.applyLocationEditorOverrides();
    const ecam = G.editorCamera || G.camera;
    if (draw) G.renderer.render(G.scene, ecam);
    return;
  }

  // Пауза и открытые модальные окна останавливают симуляцию целиком.
  if (G.paused || G.uiModal) {
    if (G.audio) G.audio.setGameplayActive(false);
    if (G.setRainSound) G.setRainSound(0);
    // Скорая замирает вместе с заездом: мигалки и сирена гаснут, таймеры стоят.
    updateAmbulance(0, now);
    if (!draw) return;
    if (G.renderFrame) G.renderFrame(realDt);
    else G.renderer.render(G.scene, G.camera);
    return;
  }

  tickTransientTimers(dt);

  const bike = G.selectedBike();
  const isWalker = isWalkerBike(bike);
  const effStats = G.getBikeEffectiveStats(bike.id);
  // У пешего варианта нет двигателя: износ не должен поднимать его 최대лку до 45 км/ч.
  if (!isWalker) G.applyWearToStats(effStats);
  G.frameStats = effStats;
  const isQute = effStats.isQute;

  // Коробка крутит тахометр и двигатель: обороты растут внутри передачи
  // и падают при переключении. Пеший вариант её вообще не использует.
  G.gearbox = isWalker
    ? initialGearboxState()
    : stepGearbox(G.gearbox, G.speed, effStats.maxSpeed, realDt);

  if (G.audio) {
    G.audio.setGameplayActive(G.started && !G.ended);
    G.audio.update(realDt, {
      speed: G.speed,
      maxSpeed: effStats.maxSpeed,
      gas: !!(G.keys.gas || (G.controlMode === 'stick' && G.stickGas)),
      night: !!G.todIsNight,
      rpmFrac: G.gearbox.rpmFrac,
      gear: G.gearbox.gear,
    });
  }

  if (!G.started && !G.ended) advanceMenuDemo(dt, now);
  if (G.started && !G.ended) {
    simulateRun(dt, now, bike, effStats);
  }

  // Биом читает уже сдвинутый playerS: профиль, трафик, декорации и небо
  // в одном кадре видят одну и ту же точку маршрута.
  updateBiome(dt);
  placePlayer(isQute, dt);
  if (G.updateWeather) G.updateWeather(dt);
  G.updateFollowCamera(dt, isQute);
  G.updateRoadSurface(G.playerS);
  G.updateAtmosphereAndTimeOfDay(dt, G.playerS);
  if (G.updateFrameLighting) G.updateFrameLighting();
  G.recycleRamps();
  if (G.updateRepair) G.updateRepair(dt, now);
  G.tickJumpParticles(dt);
  G.updateRoadside();
  if (G.updateAdManager) G.updateAdManager(dt);
  G.updateMegaStructures(dt);
  G.updateExitWorld(dt);
  G.updateDeliveryMarker();
  G.updatePedestrians(dt, now);
  updateAmbulance(dt, now);
  G.updateTraffic(dt, now, isQute);
  updateTrafficExhaust(dt, now);
  if (G.applyLocationEditorOverrides) G.applyLocationEditorOverrides();
  if (!draw) return;
  updateHud(now);
  if (G.renderFrame) G.renderFrame(realDt);
  else G.renderer.render(G.scene, G.camera);
}

export function initLoop() {
  G.stunt = G.stunt || blankStuntState();
  G.fastForward = fastForward;
  G.gameClock = gameClock;
  G.driftSmoke = G.driftSmoke || [];
  G.resetDriftSmoke = resetDriftSmoke;

  G.renderMainMenu();

  addEventListener('resize', () => {
    G.camera.aspect = innerWidth / innerHeight;
    G.camera.updateProjectionMatrix();
    if (G.editorCamera && G.editorCamera.isPerspectiveCamera) {
      G.editorCamera.aspect = innerWidth / innerHeight;
      G.editorCamera.updateProjectionMatrix();
    }
    if (G.onEditorResize) G.onEditorResize(innerWidth, innerHeight);
    G.renderer.setSize(innerWidth, innerHeight);
    if (G.applyPostFxSize) G.applyPostFxSize();
  });

  requestAnimationFrame(animate);
}

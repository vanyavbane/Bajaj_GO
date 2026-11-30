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
import { initialGearboxState, stepGearbox } from '../engine/ride/gearbox.ts';
import { oncomingMultiplier } from '../engine/ride/rules.js';
import { isWalkerBike } from '../engine/ride/walker.ts';
import { blankStuntState } from '../engine/ride/stunts.ts';
import { G } from '../state.js';
import { resetDriftSmoke } from './driftSmoke.js';
import { advanceMenuDemo } from './menuDemo.js';
import { placePlayer } from './pose.js';
import { riderDirection, simulateRun } from './ride.js';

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

function animate(now) {
  requestAnimationFrame(animate);
  const realDt = Math.min(0.04, (now - G.lastTime) / 1000);
  G.lastTime = now;

  // Slow-Mo замедляет весь игровой мир (трафик, частицы, анимации),
  // но не влияет на паузу. Модальные окна не останавливают плавный
  // возврат времени, чтобы эффект завершился до продолжения заезда.
  if (!G.paused) {
    G.updateSlowMo(realDt);
  }
  const dt = realDt * G.slowMoFactor;

  // Живой предпросмотр камеры в настройках (лёгкий рендер ~30 fps)
  if (G.camPreviewActive) G.renderCameraPreview(now);
  if (G.shopPreviewActive) G.renderShopPreview(now);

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
    G.renderer.render(G.scene, ecam);
    return;
  }

  // Пауза и открытые модальные окна останавливают симуляцию целиком.
  if (G.paused || G.uiModal) {
    if (G.audio) G.audio.setGameplayActive(false);
    if (G.setRainSound) G.setRainSound(0);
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
  if (G.updateBiome) G.updateBiome(dt);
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
  G.updateTraffic(dt, now, isQute);
  if (G.applyLocationEditorOverrides) G.applyLocationEditorOverrides();
  updateHud(now);
  if (G.renderFrame) G.renderFrame(realDt);
  else G.renderer.render(G.scene, G.camera);
}

export function initLoop() {
  G.stunt = G.stunt || blankStuntState();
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

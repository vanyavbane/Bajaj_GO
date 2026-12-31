/* =========================================================================
 * 17. ГЛАВНЫЙ ЦИКЛ СИМУЛЯЦИИ, ФИЗИКА ТЮНИНГА, ТРАМПЛИНОВ И РЕНДЕРИНГ
 * -------------------------------------------------------------------------
 * Кадр: slow-mo, пауза и окна, коробка и звук, шаг заезда или демо в меню,
 * затем мир (биом, камера, дорога, трафик, декор), HUD и рендер.
 *   ride.ts       — шаг заезда: скорость, трюки, руль, медиана, очки
 *   jumps.ts      — трамплины, полёт и посадка
 *   ../crash/     — падение гонщика и байка после аварии
 *   menuDemo.ts   — демо-заезд за главным меню
 *   pose.ts       — посадка байка на дорогу и вращение колёс
 *   driftSmoke.ts — дым дрифта
 * ========================================================================= */

import { AdManager } from '../ads/index.js';
import { pauseAmbulance, updateAmbulance } from '../ambulance/index.js';
import { todIsNight, updateAtmosphereAndTimeOfDay } from '../atmosphere.js';
import { setRideSound, updateRunSound } from '../audio/index.js';
import { setRain } from '../audio/weather.js';
import { syncBiomeVisuals } from '../biome.js';
import { updateCockpitDashboard } from '../camera/dashboard.js';
import { updateFollowCamera } from '../camera/follow.js';
import { camPreviewActive, renderCameraPreview } from '../camera/settings.js';
import { getBikeEffectiveStats, selectedBike } from '../catalog.js';
import { updateTilt } from '../controls/frame.js';
import { driveWish } from '../controls/wish.js';
import { stepCrash } from '../crash/index.js';
import { crash } from '../crash/state.js';
import { updateEcoHud } from '../economy/index.js';
import { updateDeliveryMarker } from '../economy/orders.js';
import { updateStops } from '../economy/stops/index.js';
import { applyWearToStats } from '../economy/store.js';
import { tickFeed } from '../effects/feed.js';
import { tickJumpParticles } from '../effects/particles.js';
import { slowMoFactor, updateSlowMo } from '../effects/slowMo.js';
import { initialGearboxState, stepGearbox } from '../engine/ride/gearbox.js';
import { oncomingMultiplier } from '../engine/ride/rules.js';
import { blankStuntState } from '../engine/ride/stunts.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { highBeamOn, tickHighBeam } from '../highbeam.js';
import { updateFrameLighting } from '../lighting.js';
import { updatePedestrians } from '../pedestrians.js';
import { reportFrame } from '../perf/meter.js';
import { postFx } from '../postfx/index.js';
import { getRenderFocus } from '../render/focus.js';
import { renderFrame } from '../render/frame.js';
import { effectiveDraw } from '../render/graphicsState.js';
import { updateRepair } from '../repair/index.js';
import { updateSparePart } from '../spareParts/index.js';
import { updateReplayCamera } from '../replay/cameras.js';
import { isPaused, isReplayActive, refreshReplayTrafficLod, stepReplay } from '../replay/playback.js';
import { sampleReplayFrame } from '../replay/record.js';
import { holdForResume } from '../resume.js';
import { updateRoadSurface } from '../roadSurface/index.js';
import { updateRoadside } from '../roadside/index.js';
import { renderShopPreview, shopPreviewActive } from '../shopPreview.js';
import { G } from '../state.js';
import { recycleRamps, updateMegaStructures } from '../structures.js';
import { checkAirborneStructureContact, updateStructureDebris } from '../structure-destruction.js';
import { updateDriverEvents } from '../traffic/driverEvents.js';
import { updateTrafficExhaust } from '../traffic/exhaust.js';
import { updateTrafficWaterSpray } from '../traffic/waterSpray.js';
import { updateTraffic } from '../traffic/index.js';
import { updateSpeech } from '../traffic/speech.js';
import { crashGame } from '../ui/runEnd.js';
import { syncWeatherVisuals, updateWeather } from '../weather.js';
import { advanceMenuDemo } from './menuDemo.js';
import { placePlayer } from './pose.js';
import { simulateRun } from './ride.js';
import { motion, riderDirection, setFrameStats } from './state.js';

function updateHud(now: number): void {
  const activeMult = oncomingMultiplier(riderDirection());
  updateCockpitDashboard(now, G.speed, G.distance, G.score, activeMult, highBeamOn());
  updateEcoHud(now);
}

/**
 * Часы игры: время браузера плюс всё, что перемотано fastForward. Таймеры игры
 * (ремонт, пешеходы, приборка) получают `now` отсюда и не видят разрыва.
 */
let clockOffset = 0;
/** Игровое время прошлого кадра. */
let lastTime = 0;
let fastForwarding = false;

function animate(browserNow: number): void {
  requestAnimationFrame(animate);
  if (fastForwarding) return;
  const started = performance.now();
  // Браузер даёт время начала кадра: после перемотки оно может быть раньше
  // игровых часов. Время назад не идёт, иначе байк на кадр сдавал бы назад.
  const now = Math.max(lastTime, browserNow + clockOffset);
  const realDt = Math.min(0.04, (now - lastTime) / 1000);
  lastTime = now;
  frame(now, realDt, true);
  reportFrame(browserNow, started);
}

/**
 * Перемотка для проверок: `seconds` игрового времени шагами обычного кадра,
 * без рисования и без ожидания браузера. Симуляция та же, что в кадре: байк,
 * сеть, трафик, полотно, декор. Минуты езды проходят за секунды.
 */
export function fastForward(seconds: number, step = 1 / 60): void {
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
      lastTime = now;
      frame(now, step, false);
    }
  } finally {
    clockOffset = now - performance.now();
    fastForwarding = false;
  }
}

/** Игровое время, мс: то же, что получает кадр. */
export function gameClock(): number {
  return performance.now() + clockOffset;
}

/** Один кадр игры. `draw` — рисовать ли (перемотка не рисует и не трогает HUD). */
function frame(now: number, realDt: number, draw: boolean): void {
  // Slow-Mo замедляет весь игровой мир (трафик, частицы, анимации),
  // но не влияет на паузу. Модальные окна не останавливают плавный
  // возврат времени, чтобы эффект завершился до продолжения заезда.
  const dt = realDt * (G.paused ? slowMoFactor() : updateSlowMo(realDt));

  if (draw && camPreviewActive) renderCameraPreview();
  if (draw && shopPreviewActive) renderShopPreview(now);

  tickFeed(dt);

  // Наклон устройства и видимость tilt-оверлея обновляются даже в паузе,
  // чтобы оверлей успевал скрыться вместе с открытием меню.
  updateTilt(now);

  // Пауза, отсчёт после неё и открытые окна останавливают симуляцию целиком.
  if (G.paused || G.uiModal || holdForResume(realDt)) {
    setRideSound(false);
    setRain(0);
    pauseAmbulance();
    if (!draw) return;
    renderFrame(realDt);
    return;
  }

  tickHighBeam(dt);

  const bike = selectedBike();
  const isWalker = isWalkerBike(bike);
  const effStats = getBikeEffectiveStats(bike.id);
  // У пешего варианта нет двигателя: износ не должен поднимать его максималку до 45 км/ч.
  if (!isWalker) applyWearToStats(effStats);
  setFrameStats(effStats);
  const { profile } = effStats;

  // Активный реплей: мир стримится под единый фокус райдера строго read-only
  // (без шага сети, без пересадки остановок/эстакад, без RNG и без записи в localStorage).
  // LOD трафика пересчитывается ПОСЛЕ камеры на каждом кадре, включая паузу и полёт FPV-дрона.
  if (isReplayActive()) {
    stepReplay(realDt);
    const focus = getRenderFocus();
    syncBiomeVisuals(focus.s, 0, false);
    updateRoadSurface(focus.s, now);
    syncWeatherVisuals(isPaused() ? 0 : realDt);
    updateAtmosphereAndTimeOfDay(0, focus.s);
    updateFrameLighting();
    updateRoadside();
    updateReplayCamera(realDt, { height: profile.kind === 'four_wheel' ? 1.05 : 1.25 });
    refreshReplayTrafficLod();
    if (draw) renderFrame(realDt);
    return;
  }

  // Коробка крутит тахометр и двигатель: обороты растут внутри передачи
  // и падают при переключении. Пеший вариант её вообще не использует.
  const freeRev = G.jumpState.airborne ? (driveWish().gas ? 'gas' : 'idle') : undefined;
  G.gearbox = isWalker ? initialGearboxState() : stepGearbox(G.gearbox, G.speed, effStats.maxSpeed, realDt, freeRev);

  const riding = G.started && !G.ended;
  setRideSound(riding);
  updateRunSound({
    airKmh: G.speed + (motion.worldContact?.headwindMs ?? 0) * 3.6,
    gas: riding && driveWish().gas,
    night: !!todIsNight,
    rpmFrac: G.gearbox.rpmFrac,
    gear: G.gearbox.gear,
  });

  if (!G.started && !G.ended) advanceMenuDemo(dt, now);
  if (G.started && !G.ended) {
    simulateRun(dt, bike, effStats);
  }

  // Дорожная сеть уже обновлена сразу после сдвига playerS (в simulateRun / advanceMenuDemo);
  // здесь синхронизируем визуал биомов, баннер развилки и декор.
  syncBiomeVisuals(G.playerS, dt, true);
  if (crash.phase === 'ride') placePlayer(profile, dt);
  else stepCrash(dt);
  updateWeather(dt);
  updateFollowCamera(dt, profile);
  const focus = getRenderFocus();
  // При ДТП визуал биома (мост, набережная, мельницы, трава) следует за летящим райдером.
  if (focus.isRiderDetached) syncBiomeVisuals(focus.s, 0, false);
  updateRoadSurface(focus.s, now);
  updateAtmosphereAndTimeOfDay(dt, focus.s);
  updateFrameLighting();
  recycleRamps();
  updateRepair(dt, now);
  updateSparePart(dt, now);
  tickJumpParticles(dt);
  updateRoadside();
  AdManager.update(dt);
  updateMegaStructures(dt);
  checkAirborneStructureContact();
  updateStructureDebris(dt);
  updateStops(dt);
  updateDeliveryMarker();
  updatePedestrians(dt, now);
  if (updateAmbulance(dt)) crashGame(G.speed);
  updateTraffic(dt, now, profile.hitHalfWidthM);
  updateTrafficWaterSpray(dt);
  updateDriverEvents(dt, profile.hitHalfWidthM);
  updateSpeech(dt);
  updateTrafficExhaust(dt, now);
  // Реплей пишет кадр, когда в нём уже всё встало на места: байк, машины, трамплины, пешеходы.
  sampleReplayFrame(dt);
  if (!draw) return;
  updateHud(now);
  renderFrame(realDt);
}

export function initLoop(): void {
  G.stunt = blankStuntState();

  addEventListener('resize', () => {
    G.camera.aspect = innerWidth / innerHeight;
    G.camera.updateProjectionMatrix();
    const maxPr = effectiveDraw?.pixelRatio ?? G.graphics.pixelRatio;
    G.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPr));
    G.renderer.setSize(innerWidth, innerHeight);
    postFx.applySize();
  });

  lastTime = performance.now();
  requestAnimationFrame(animate);
}
